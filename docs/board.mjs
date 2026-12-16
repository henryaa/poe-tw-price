import {money,request,summarize} from './core.mjs'
import {analyze,plan,formatQueryBody} from './analysis.mjs'

const coins=['divine','exalted','chaos']
export const measureCoins=coins.map(k=>[k,money[k]])
export const baseCoin='exalted'
export const maxAge=120000
const good=n=>Number.isFinite(n)&&n>0
export const labelCoin=(c,db)=>money[c]||db?.currencies?.get(c)||c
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
    job=request({name,unique:true},2,league)
  }else if(s.simple&&!s.bulk){
    job=request({base:s.base,rare:true},2,league)
  }else job=plan(s,league,s.bulk?{currency:'multi',status:'online'}:{currency:'all',status:'available'})
  return {name,type,quantity:validateQuantity(s.stack||1),coin:s.bulk&&coins.includes(s.tag)?s.tag:null,task:taskFor(job,name)}
}

// 報價一律為買一單位 want 需要付多少 have。只使用所選台服聯盟的掛價。
export function ratesFor(league){
  return coins.filter(c=>c!==baseCoin).map(c=>({
    ...taskFor(request({bulk:true,tag:c},2,league,{currency:baseCoin,status:'online'}),money[c]+'匯率'),rate:c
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
export function readPrices(rows){
  const groups=summarize((rows||[]).filter(r=>r&&good(Number(r.units))&&good(Number(r.amount))&&
    typeof r.currency==='string'&&r.currency.length<=100))
  return groups.filter(g=>good(g.median)).map(g=>({coin:g.currency,price:g.median,count:g.listings.length}))
}

export function conversion(prices,rates,unit,quantity=1){
  const curr=rates.get(unit)
  const selected=prices?.find(p=>p.coin===unit&&p.count>=3)||
    prices?.find(p=>p.count>=3&&rates.has(p.coin)&&curr)||prices?.find(p=>p.coin===unit||rates.has(p.coin)&&curr)||prices?.[0]
  if(!selected||!good(selected.price))return null
  const factor=selected.coin===unit?1:curr&&rates.has(selected.coin)?rates.get(selected.coin)/curr:0
  const native=selected.price*validateQuantity(quantity),converted=native*factor
  if(!good(native))return null
  return {...selected,native,unit:good(converted)?unit:selected.coin,amount:good(converted)?converted:native,
    estimated:good(converted)&&selected.coin!==unit,comparable:good(converted)}
}
export function currentRates(cache,league,manual={}){
  const rates=new Map([[baseCoin,1]])
  for(const task of ratesFor(league)){
    const q=cache.get(task.key)?.prices?.find(p=>p.coin===baseCoin)
    if(good(manual[task.rate]))rates.set(task.rate,manual[task.rate])
    else if(q?.count>=3&&good(q.price))rates.set(task.rate,q.price)
  }
  return rates
}
export function rankings(lines,cache,league,{unit='divine',mode='desc',total=false,manual={}}={}){
  const rates=currentRates(cache,league,manual)
  const records=lines.map(line=>{
    const entry=line.task?cache.get(line.task.key):null
    const q=line.coin?[{price:1,coin:line.coin,count:0}]:entry?.prices
    const quote=conversion(q,rates,unit,total?line.quantity:1)
    const group=!line.task?5:!quote?4:line.type==='底材'?2+(quote.comparable?0:1):quote.comparable?0:1
    return {line,quote,group,entry}
  })
  const place=(a,b)=>a.line.row-b.line.row||a.line.col-b.line.col
  if(mode==='position')return records.sort(place)
  return records.sort((a,b)=>{
    if(a.group!==b.group)return a.group-b.group
    if(!a.quote||!b.quote)return place(a,b)
    if(a.quote.unit!==b.quote.unit)return a.quote.unit.localeCompare(b.quote.unit)
    return (mode==='asc'?1:-1)*(a.quote.amount-b.quote.amount)||place(a,b)
  })
}
export function uniqueTasks(lines,league){
  const work=new Map()
  for(const line of lines){
    if(!line.task||line.coin)continue
    work.set(line.task.key,line.task)
  }
  if(!work.size&&!lines.some(l=>l.coin))return []
  return [...ratesFor(league),...work.values()]
}
export function queueItem(task){
  return {action:'price',game:2,league:task.job.league,op:task.op,body:task.body}
}

// 當次操作一條佇列。只記錄指定聯盟、相同條件的統計結果，不保留原掛單與玩家資料。
export class ScanQueue{
  constructor(send,update,clock=Date.now){
    this.send=send;this.update=update;this.clock=clock
    this.serial=-500000
    this.cache=new Map();this.until={any:0,exchange:0,search:0}
  }
  start(work,buffer=0,force=false,keep=false){
    this.stop()
    this.buffer=Number.isInteger(buffer)?Math.max(0,Math.min(buffer,3)):0
    const now=this.clock()
    if(!keep)this.active=new Set()
    for(const [key,entry] of this.cache)if((!this.active.has(key)&&now-entry.time>maxAge)||entry.error)this.cache.delete(key)
    this.active=new Set(work.map(task=>task.key))
    while(this.cache.size>360)this.cache.delete(this.cache.keys().next().value)
    if(force)for(const t of work)this.cache.delete(t.key)
    this.total=work.length
    this.rest=work.filter(t=>!this.cache.has(t.key)).map(task=>({task,attempts:0}))
    this.failures=0;this.message=''
    this.running=true;this.step()
  }
  stop(message=''){
    clearTimeout(this.timer)
    this.running=false;this.waiting=false;this.current=null;this.rest=[];this.message=message
  }
  get remaining(){return this.rest.length+(this.current?1:0)}
  step(){
    clearTimeout(this.timer)
    if(!this.running||this.current)return
    if(!this.rest.length){
      this.stop(this.total?'查詢完成':'請先核對物品名稱。')
      this.update()
      return
    }
    const now=this.clock()
    const at=t=>Math.max(this.until.any,this.until[t.task.op]||0)
    const next=this.rest.findIndex(t=>at(t)<=now)
    if(next<0){
      const wait=Math.min(...this.rest.map(at))-now
      this.message=wait>5000?'交易站等待 '+Math.ceil(wait/1000)+' 秒後自動繼續':'等待查詢間隔 '+Math.ceil(wait/1000)+' 秒'
      this.timer=setTimeout(()=>this.step(),Math.max(10,Math.min(wait,1000)))
      this.update(this.waiting);this.waiting=true
      return
    }
    this.waiting=false
    const item=this.rest.splice(next,1)[0],task=item.task
    if(this.serial<=-950000)this.serial=-500000
    const id=--this.serial
    this.current={...item,id}
    this.until[task.op]=now+(task.op==='exchange'?4300:2600)+this.buffer*1000
    this.until.any=now+1250
    this.message='查詢中 · '+task.title
    this.timer=setTimeout(()=>{
      if(this.current?.id===id)this.accept({id,error:'查價逾時'})
    },44000)
    this.update()
    this.send({...queueItem(task),id})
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
      this.cache.set(task.key,{time:now,error:msg.error,prices:[]})
      if(++this.failures>=3||msg.error.includes('無法提供匿名報價')){
        this.stop('已暫停 · '+msg.error);this.update();return true
      }
    }else{
      this.failures=0
      this.cache.set(task.key,{time:now,prices:readPrices(msg.rows)})
    }
    this.step();return true
  }
}
