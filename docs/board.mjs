import {money,request} from './core.mjs'
import {exchangeBook,exchangeQuote} from './exchange.mjs'
import {analyze,plan,formatQueryBody} from './analysis.mjs'

const coins=['divine','chaos','exalted','chance']
export const shortCoin=c=>({divine:'D',chaos:'C',exalted:'Ex',chance:'Ch'})[c]||c
export const measureCoins=coins.map(k=>[k,labelCoin(k)+' '+shortCoin(k)])
export const baseCoin='exalted'
export const maxAge=120000
export const rateAge=30000
const good=n=>Number.isFinite(n)&&n>0
export function labelCoin(c,db){return c==='chance'?'機會石':money[c]||db?.currencies?.get(c)||c}
export const spotName=(col,row)=>String.fromCharCode(65+col)+(row+1)
export function validateQuantity(q){
  const n=Number(q)
  if(!Number.isSafeInteger(n)||n<1||n>99999)throw Error('數量請填 1 至 99999 的整數。')
  return n
}
function taskFor(job,title){
  const {game,league,op}=job
  const body=JSON.stringify(formatQueryBody(job))
  if(game!==2||body.length>30000)throw Error('這個項目暫時無法整頁查價。')
  return {title,job,op,body,key:JSON.stringify([game,league,op,body])}
}
export function priceItem(text,market,league){
  if(market.game!==2)throw Error('整頁掃價適用於 PoE 2。')
  const s=analyze(text,market,{league})
  if(!s||!s.known||s.gem&&!s.level)throw Error('請選擇可交易的物品或貼上遊戲內完整文字。')
  const name=s.unique?s.name:s.bulk?s.base:s.name||s.base
  const type=s.bulk?'通貨':s.unique&&!s.unid?'傳奇':s.simple||s.unid||s.limited?'底材':'含詞綴'
  let job
  if(s.simple&&s.unique){
    // 同名傳奇有多個底材，單靠圖示不能擅自指定其中一件。
    const base=s.limited&&market.db.names.get(s.base)?.[0]==='底材'?s.base:undefined
    job=request({name,unique:true,base},2,league)
  }else if(s.simple&&!s.bulk){
    job=request({base:s.base,rare:true},2,league)
  }else job=plan(s,league,s.bulk?{currency:'multi',status:'online',board:true}:{currency:'all',status:'available'})
  return {name,type,quantity:validateQuantity(s.stack||1),coin:s.bulk&&coins.includes(s.tag)?s.tag:null,task:taskFor(job,name)}
}

// 報價一律為買一單位 want 需要付多少 have。只使用所選台服聯盟的掛價。
export function ratesFor(league){
  return coins.filter(c=>c!==baseCoin).map(c=>({
    ...taskFor(request({bulk:true,tag:c},2,league,{currency:baseCoin,status:'online'}),labelCoin(c)+'匯率'),rate:c
  }))
}
export function lineFor(hit,market,league){
  const line={...hit,quantity:1,type:'待核對',task:null}
  if(hit.certain&&hit.name){
    try{Object.assign(line,priceItem(hit.name,market,league))}
    catch{line.suggestions=[hit.name];line.name=''}
  }
  return line
}
// 只保留匿名編號與單價。上下限涵蓋本批全部有效掛單，中位數才按賣家去重。
function median(values){
  const ordered=values.slice().sort((a,b)=>a-b),n=ordered.length
  return ordered[(n-1)>>1]+(ordered[n>>1]-ordered[(n-1)>>1])/2
}
export function readPrices(rows){
  const groups=new Map(),sellers=new Map()
  for(const r of Array.isArray(rows)?rows:[]){
    if(!r||!good(Number(r.amount))||!good(Number(r.units))||
      (r.stock!=null&&!good(Number(r.stock)))||typeof r.currency!=='string'||!r.currency.trim()||r.currency.length>100)continue
    const coin=r.currency,price=r.amount/r.units
    if(!good(price))continue
    const seller=r.seller??Symbol()
    if(!sellers.has(seller))sellers.set(seller,sellers.size)
    const id=sellers.get(seller)
    if(!groups.has(coin))groups.set(coin,{min:price,max:price,listings:0,best:new Map()})
    const group=groups.get(coin)
    group.min=Math.min(group.min,price);group.max=Math.max(group.max,price)
    group.listings++
    group.best.set(id,Math.min(group.best.get(id)??Infinity,price))
  }
  return [...groups].map(([coin,{best,min,max,listings}])=>({
    coin,min,max,listings,price:median([...best.values()]),count:best.size,samples:[...best]
  })).sort((a,b)=>b.count-a.count)
}

const hour=3600000
const validRate=n=>good(n)&&n>=.000001&&n<=1e9
export const hourlyTask=league=>({op:'boardRates',job:{league},key:JSON.stringify([2,league,'boardRates']),
  title:'台服分時兌價',rate:'hourly'})
// D、C 沿用掛單中位數。機會石在大宗常無掛單，優先用同聯盟完整分時成交。
export function rateBook(cache,league,manual={},now=Date.now(),preferExchange=false){
  const rates=new Map([[baseCoin,1]]),sources=new Map()
  const market=cache.get(hourlyTask(league).key)
  const history=market?.hourly||[]
  for(const task of ratesFor(league)){
    const k=task.rate,entry=cache.get(task.key)
    const q=entry?.prices?.find(p=>p.coin===baseCoin)
    const last=history.find(p=>p?.coin===k&&validRate(p.price)&&good(p.volume)&&
      Number.isSafeInteger(p.time)&&p.time%hour===0&&now-p.time>=hour&&now-p.time<3*hour)
    // 只有機會石另採已核對的台服 24h 成交交易對，不把它當作掛單或分時成交。
    const day=k==='chance'&&!last?exchangeQuote(market?.exchange,k,now):null
    const dayRate=day?.period==='day'?day.price*rates.get(day.unit):0
    const fallback=validRate(dayRate)?{price:dayRate,kind:'day',time:day.time,unit:day.unit}:null
    let info
    if(validRate(manual[k]))info={price:manual[k],kind:'manual'}
    else if((preferExchange||k==='chance')&&last)info={price:last.price,kind:'hourly',volume:last.volume,time:last.time}
    else if(preferExchange&&fallback)info=fallback
    else if(q?.count>=3&&validRate(q.price))info={price:q.price,kind:'listing',count:q.count,time:entry.time}
    else if(last)info={price:last.price,kind:'hourly',volume:last.volume,time:last.time}
    else if(fallback)info=fallback
    if(info){rates.set(k,info.price);sources.set(k,info)}
  }
  return {rates,sources}
}
export function currentRates(cache,league,manual={},now){
  return rateBook(cache,league,manual,now).rates
}
export function factorOf(from,to,rates){
  if(from===to)return 1
  const source=rates.get(from),target=rates.get(to)
  return good(source)&&good(target)?source/target:0
}
function rangeOf(entries,target,rates,qty){
  const best=new Map(),origins=[],fixed=[]
  let low,high,fixedCount=0,listings=0
  for(const p of entries){
    const factor=factorOf(p.coin,target,rates),native=(p.min??p.price)*qty,top=(p.max??p.price)*qty
    const min=native*factor,max=top*factor
    if(!good(min)||!good(max)||min>max)continue
    const coin=p.coin
    origins.push({coin,min:native,max:top})
    if(!low||min<low.value)low={coin,native,value:min}
    if(!high||max>high.value)high={coin,native:top,value:max}
    listings+=p.listings??p.count??0
    if(p.samples){
      for(const [seller,price] of p.samples){
        const n=price*qty*factor
        if(good(n))best.set(seller,Math.min(best.get(seller)??Infinity,n))
      }
    }else{
      // 計價通貨本身以面額顯示，不將它當成一位賣家。
      fixed.push(p.price*qty*factor)
      fixedCount+=p.count??0
    }
  }
  if(!low||!high||(!best.size&&!fixed.length))return null
  return {unit:target,min:low.value,max:high.value,low,high,amount:median([...best.values(),...fixed]),
    count:best.size+fixedCount,listings,origins,estimated:origins.some(p=>p.coin!==target)}
}
// 先逐筆折算，再找上下限。遇到缺匯率的通貨時，永遠不把兩種單位的數字放進同一區間。
export function conversion(prices,rates,unit,quantity=1){
  const groups=new Map(),qty=validateQuantity(quantity)
  for(const p of prices||[]){
    if(!good(p?.price)||!p.coin)continue
    const target=factorOf(p.coin,unit,rates)?unit:factorOf(p.coin,baseCoin,rates)?baseCoin:p.coin
    if(!groups.has(target))groups.set(target,[])
    groups.get(target).push(p)
  }
  const ranges=[...groups].map(([c,rows])=>rangeOf(rows,c,rates,qty)).filter(Boolean)
  const priority=r=>r.unit===unit?0:r.unit===baseCoin?1:2
  ranges.sort((a,b)=>priority(a)-priority(b)||b.count-a.count)
  const [first,...others]=ranges
  return first?{...first,comparable:first.unit===unit,others}:null
}
export function equivalents(quote,rates){
  if(!quote)return []
  return coins.map(coin=>{
    const f=factorOf(quote.unit,coin,rates)
    return {coin,min:f?quote.min*f:null,max:f?quote.max*f:null}
  })
}
export function rankings(lines,cache,league,{unit='divine',mode='desc',total=false,manual={},rates=currentRates(cache,league,manual),pending=false}={}){
  const market=cache.get(hourlyTask(league).key)?.exchange
  const records=lines.map(line=>{
    const entry=line.task?cache.get(line.task.key):null
    const q=line.coin?[{price:1,coin:line.coin,count:0}]:entry?.prices
    const quote=pending?null:conversion(q,rates,unit,total?line.quantity:1)
    const group=!line.task?5:!quote?4:line.type==='底材'?2+(quote.comparable?0:1):quote.comparable?0:1
    const tag=line.type==='通貨'?line.task?.job?.body?.query?.want?.[0]:null
    const deal=pending?null:exchangeQuote(market,tag)
    let exchange=null
    if(deal){
      const factor=factorOf(deal.unit,unit,rates)
      const qty=total?validateQuantity(line.quantity):1
      exchange={deal,qty,unit:factor?unit:deal.unit,value:deal.price*qty*(factor||1),comparable:!!factor}
    }
    return {line,quote,group,entry,exchange}
  })
  const place=(a,b)=>a.line.row-b.line.row||a.line.col-b.line.col
  if(mode==='position')return records.sort(place)
  return records.sort((a,b)=>{
    if(mode==='exchange'&&(a.exchange||b.exchange)){
      const x=a.exchange,y=b.exchange
      if(!x||!y)return x?-1:1
      if(x.comparable!==y.comparable)return x.comparable?-1:1
      if(x.unit!==y.unit)return x.unit.localeCompare(y.unit)
      return y.value-x.value||place(a,b)
    }
    if(a.group!==b.group)return a.group-b.group
    if(!a.quote||!b.quote)return place(a,b)
    if(a.quote.unit!==b.quote.unit)return a.quote.unit.localeCompare(b.quote.unit)
    const diff=mode==='asc'?a.quote.min-b.quote.min:mode==='median'?b.quote.amount-a.quote.amount:b.quote.max-a.quote.max
    return diff||place(a,b)
  })
}
export function boardExtremes(records,unit){
  // 比較同一單位、同一種類的物品。只有底材時，明標為底材並另算。
  const available=records.filter(r=>r.quote)
  const items=available.filter(r=>r.line.type!=='底材')
  const pool=items.length?items:available
  const targets=pool.filter(r=>r.quote.unit===unit)
  if(!targets.length)return null
  let low=targets[0],high=targets[0]
  for(const r of targets){
    if(r.quote.min<low.quote.min)low=r
    if(r.quote.max>high.quote.max)high=r
  }
  return {low,high,base:!items.length,partial:targets.length!==pool.length||targets.some(r=>r.quote.others.length)}
}
export function uniqueTasks(lines,league){
  const work=new Map()
  for(const line of lines){
    if(!line.task||line.coin)continue
    work.set(line.task.key,line.task)
  }
  if(!work.size&&!lines.some(l=>l.coin))return []
  const [divine,chaos,chance]=ratesFor(league)
  return [divine,chaos,hourlyTask(league),chance,...work.values()]
}
export function queueItem(task){
  if(task.op==='boardRates')return {action:'boardRates',game:2,league:task.job.league}
  return {action:'price',game:2,league:task.job.league,op:task.op,body:task.body}
}

// 當次操作一條佇列。只記錄指定聯盟、相同條件的統計結果，不保留原掛單與玩家資料。
export class ScanQueue{
  constructor(send,update,clock=Date.now){
    this.send=send;this.update=update;this.clock=clock
    this.serial=-500000
    this.cache=new Map();this.until={any:0,exchange:0,search:0}
  }
  start(work,buffer=0,force=false,keep=false,carry=false){
    const active=carry&&!force&&this.running?this.current:null
    this.stop()
    this.buffer=Number.isInteger(buffer)?Math.max(0,Math.min(buffer,3)):0
    const now=this.clock()
    if(!keep||!this.active)this.active=new Set()
    for(const [key,entry] of this.cache){
      const age=now-entry.time
      const expired=entry.rate?age>=rateAge||Math.floor(entry.time/hour)!==Math.floor(now/hour):
        age>=maxAge&&!this.active.has(key)
      if(expired||age<0||(entry.error&&force!=='rates'))this.cache.delete(key)
    }
    this.active=new Set(work.map(task=>task.key))
    while(this.cache.size>360)this.cache.delete(this.cache.keys().next().value)
    if(force)for(const t of work)if(force!=='rates'||t.rate)this.cache.delete(t.key)
    if(force==='rates')work=work.filter(t=>t.rate)
    this.total=work.length
    this.rest=work.filter(t=>!this.cache.has(t.key)).map(task=>({task,attempts:0}))
    this.failures=0;this.message=''
    this.running=true
    // 同一聯盟、同條件且仍在回應中的請求可由新頁直接接手。限制時間不因重截而延長。
    const at=active?this.rest.findIndex(t=>t.task.key===active.task.key):-1
    if(at>=0){
      const next=this.rest.splice(at,1)[0]
      this.current={...active,task:next.task}
      this.requestTimeout()
      this.message='查詢中 · '+next.task.title
      this.update()
    }else this.step()
  }
  stop(message=''){
    clearTimeout(this.timer)
    this.running=false;this.waiting=false;this.current=null;this.rest=[];this.message=message
  }
  get pendingRates(){return !!this.current?.task.rate||this.rest.some(x=>x.task.rate)}
  get remaining(){return this.rest.length+(this.current?1:0)}
  step(){
    clearTimeout(this.timer)
    if(!this.running||this.current)return
    // 有有效分時成交時，略過額外的機會石交易站請求與冷卻。
    const atChance=this.rest.findIndex(x=>x.task.rate==='chance')
    if(atChance>=0){
      const key=hourlyTask(this.rest[atChance].task.job.league).key
      if(exchangeQuote(this.cache.get(key)?.exchange,'chance',this.clock())?.period==='hour')this.rest.splice(atChance,1)
    }
    if(!this.rest.length){
      this.stop(this.total?'查詢完成':'請先核對物品名稱。')
      this.update()
      return
    }
    const now=this.clock()
    const at=t=>Math.max(this.until.any,this.until[t.task.op]||0)
    const pending=this.pendingRates
    const next=this.rest.findIndex(t=>(!pending||t.task.rate)&&at(t)<=now)
    if(next<0){
      const wait=Math.min(...this.rest.filter(t=>!pending||t.task.rate).map(at))-now
      this.message=wait>5000?'交易站等待 '+Math.ceil(wait/1000)+' 秒後自動繼續':'等待查詢間隔 '+Math.ceil(wait/1000)+' 秒'
      this.timer=setTimeout(()=>this.step(),Math.max(10,Math.min(wait,1000)))
      this.update(this.waiting);this.waiting=true
      return
    }
    this.waiting=false
    const item=this.rest.splice(next,1)[0],task=item.task
    if(this.serial<=-950000)this.serial=-500000
    const id=--this.serial
    this.current={...item,id,expires:now+44000}
    this.until[task.op]=now+(task.op==='exchange'?4300:2600)+this.buffer*1000
    this.until.any=now+1250
    this.message='查詢中 · '+task.title
    this.requestTimeout()
    this.update()
    this.send({...queueItem(task),id})
  }
  requestTimeout(){
    const {id,expires}=this.current
    this.timer=setTimeout(()=>{
      if(this.current?.id===id)this.accept({id,error:'查價逾時'})
    },Math.max(1,expires-this.clock()))
  }
  accept(msg){
    const item=this.current
    if(!this.running||!item||msg.id!==item.id)return false
    clearTimeout(this.timer)
    this.current=null
    const {task,attempts}=item
    const now=this.clock()
    if(msg.error){
      if(Number.isInteger(msg.retry)&&msg.retry>0){
        this.until.any=Math.max(this.until.any,now+msg.retry*1000)
        if(attempts<2&&msg.retry<=300){
          this.rest.unshift({task,attempts:attempts+1});this.step();return true
        }
        this.stop('交易站要求等待 '+msg.retry+' 秒。稍後按「繼續查價」。')
        this.update();return true
      }
      this.cache.set(task.key,{time:now,error:msg.error,prices:[],rate:!!task.rate})
      if(++this.failures>=3||msg.error.includes('無法提供匿名報價')){
        this.stop('已暫停 · '+msg.error);this.update();return true
      }
    }else{
      this.failures=0
      if(task.op==='boardRates'){
        const hourly=Array.isArray(msg.hourly)?msg.hourly.slice(0,3):[]
        this.cache.set(task.key,{time:now,hourly,exchange:exchangeBook({...msg,hourly}),rate:true})
      }else this.cache.set(task.key,{time:now,prices:readPrices(msg.rows),rate:!!task.rate})
    }
    this.step();return true
  }
}
