// 衡策。單輪以同一起點計，達標後不再購入。只在實際停手的分支回收一次。
// 若填了重買淨額但沒有原價，重買已扣殘值，個別售價不可再抵扣。
export const valid=n=>Number.isFinite(n)&&n>=0
const add=(a,b)=>valid(a)&&valid(b)?a+b:null
const geo=(q,n)=>n<=0?0:q===1?n:q===0?1:-Math.expm1(n*Math.log(q))/(1-q)
const pow=(q,n)=>n===0?1:n===Infinity?0:Math.pow(q,n)
const clamp=n=>Math.min(1,Math.max(0,n))
const sum=(list,fn)=>list.reduce((a,b)=>a+fn(b),0)
const basis=m=>[m.id,m.side,!!m.fracture,!!m.desecrated,!!m.veiled,!!m.crafted,m.essence,m.actual]
export const keyFor=s=>JSON.stringify([s.base,s.level,s.rarity,s.mods.map(basis).sort()])
export const value=e=>e?.manual??e?.quote?.price??null
export const missedItem=(s,o,m)=>({base:s.base,level:s.level,rarity:o.rarity,mods:[...o.left,m],qualityText:s.qualityText})
export function quotesFor(s,o,entries){
 const map=new Map()
 if(o&&entries?.size)for(const {mod} of [...o.first,...o.again]){
  if(map.has(mod.id))continue
  const price=value(entries.get(keyFor(missedItem(s,o,mod))))
  if(valid(price))map.set(mod.id,price)
 }
 return map
}
function kernel(misses,quotes,fallback){
 const cells=new Map()
 for(const x of misses){
  const net=quotes.get(x.mod.id)??fallback
  const key=(x.retry?'r':'s')+net
  if(!cells.has(key))cells.set(key,{retry:x.retry,net,p:0})
  cells.get(key).p+=x.p
 }
 return [...cells.values()]
}
// 統計各手的成功、可重試與終止分支。最後一手即使可以再修也要按停手計價。
function slice(list,cut){
 const q=sum(list,x=>x.retry&&x.net<cut?x.p:0)
 return {q,credit:sum(list,x=>x.retry&&x.net<cut?0:x.p*(x.net??0)),
  forced:sum(list,x=>x.retry&&x.net<cut?x.p*(x.net??0):0),
  covered:sum(list,x=>x.net!=null&&(!x.retry||x.net>=cut)?x.p:0),
  extra:sum(list,x=>x.net!=null&&x.retry&&x.net<cut?x.p:0)}
}
function model(r,first,again,cap,cut){
 const a=slice(first,cap?cut:0),b=slice(again,cut)
 const hit=clamp(1-sum(again,x=>x.p))
 const repair=a.q*geo(b.q,cap)
 const last=cap&&Number.isFinite(cap)?a.q*pow(b.q,cap-1):0
 const rate=cut===Infinity?r.rate:clamp(r.firstP+repair*hit)
 return {first,again,cap,cut,repair,hit,q0:a.q,q:b.q,rate,
  credit:a.credit+repair*b.credit+last*b.forced,covered:a.covered+repair*b.covered+last*b.extra,
  spend:r.firstCost+repair*(r.repairUnitCost||0)}
}
function costs(r,m,opt){
 const back=valid(opt.gross)?opt.gross:opt.restart
 const rate=m.rate
 const usable=rate>0&&(r.method!=='sample'||r.wins>=25)&&(valid(back)||rate===1)
 const resets=usable?(1-rate)/rate:null
 const supplies=usable?m.spend/rate:null
 const gross=usable?supplies+(back??0)*resets:null
 const recovery=usable?(valid(opt.gross)?m.credit/rate:0):null
 const net=usable?gross-recovery:null
 const start=add(opt.baseCost,opt.spent??0)
 return {...m,back,r,start,resets,supplies,gross,recovery,net,total:net!=null&&start!=null?start+net:null,
  coverage:rate<1?clamp(m.covered/(1-rate)):null}
}
export function balance(r,opt={},quotes=new Map()){
 if(!r?.steps||!valid(r.spend)||!(r.rate>0)||r.rate>1)return null
 const o=r.outcomes
 const base=opt.floor
 const fallback=valid(base)?base:null
 if(!o?.first?.length||!valid(r.firstCost)){
  return costs(r,{rate:r.rate,spend:r.spend,repair:r.repair,credit:(1-r.rate)*(fallback??0),covered:fallback!=null?1-r.rate:0,
   fallback,cut:Infinity},opt)
 }
 const priced=quotes
 const first=kernel(o.first,priced,fallback),again=kernel(o.again,priced,fallback)
 const cap=r.continuous?Infinity:r.maxRepairs||0
 if(Math.abs(1-r.firstP-sum(first,x=>x.p))>1e-8||cap&&!valid(r.repairUnitCost))return null
 // 同樣能還原的失誤，售價越高越值得換底。列舉可改變決策的全部價格門檻。
 const cuts=new Set([Infinity])
 if(cap&&valid(opt.gross))for(const x of [...first,...again])if(x.retry&&x.net>0)cuts.add(x.net)
 let best
 for(const cut of cuts){
  const m=model(r,first,again,cap,cut)
  if(!Number.isFinite(m.repair)||!(m.rate>0))continue
  const row=costs(r,m,opt)
  if(!best||row.net!=null&&(best.net==null||row.net<best.net-1e-8))best=row
 }
 return best
}
export function rankNet(s,forecast,book){
 const opts={...forecast.options,gross:book.gross,floor:book.floor}
 const rows=forecast.rows.map((r,index)=>{
  const priced=quotesFor(s,r.outcomes,book.entries)
  const m=balance(r,opts,priced)
  return {index,r,m,net:m?.net??null,priced}
 }).sort((a,b)=>(a.net??Infinity)-(b.net??Infinity)||a.index-b.index)
 return {rows,best:rows.find(x=>x.net!=null),count:rows.filter(x=>x.net!=null).length}
}

// 回傳單件終止事件的機率與花費。重抽長尾以等比級數處理，不截成固定手數。
function events(m){
 const {r,first,again,q0,q,cap,cut}=m
 if(!first){
  const settled=r.settled??[[m.spend,true,m.rate],[m.spend,false,1-m.rate]]
  return settled.filter(x=>x[2]!==0).map(([cost,win,p])=>({cost,win,p:p??1/settled.length,net:win?null:m.fallback}))
 }
 const list=[{p:r.firstP,cost:r.firstCost,win:true}]
 for(const x of first)if(!cap||!x.retry||x.net>=cut)list.push({...x,cost:r.firstCost,win:false})
 if(q0){
  const range={cost:r.firstCost,unit:r.repairUnitCost,q,cap}
  list.push({...range,p:m.hit*m.repair,win:true})
  for(const x of again){
   if(!x.retry||x.net>=cut)list.push({...range,p:x.p*m.repair,win:false,net:x.net})
   else if(Number.isFinite(cap))list.push({cost:r.firstCost+cap*r.repairUnitCost,p:x.p*q0*pow(q,cap-1),win:false,net:x.net})
  }
 }
 return list.filter(x=>x.p>0)
}
const stepsWithin=(e,b)=>Math.min(e.cap,Math.max(0,Math.floor((b-e.cost+1e-8)/e.unit)))
function cdf(e,b){
 if(!e.unit)return +(e.cost<=b+1e-8)
 return geo(e.q,stepsWithin(e,b))/geo(e.q,e.cap)
}
// 一件結案利潤。未定價品先不計收入，另列其比重，避免誤認為已知市場價格。
export function merchant(m,sale){
 if(!m||!valid(m.start)||!valid(sale))return null
 const cost=m.start+m.spend,revenue=m.rate*sale+m.credit
 const profit=revenue-cost
 const loss=sum(events(m),e=>e.p*(1-cdf(e,(e.win?sale:e.net??0)-m.start)))
 return {cost,revenue,profit,roi:cost>0?profit/cost:null,loss:clamp(loss),unknown:clamp(1-m.rate-m.covered),
  breakEven:Math.max(0,(cost-m.credit)/m.rate)}
}

function pick(distribution,rng){
 let a=0,b=distribution.length-1
 const u=rng()
 while(a<b){const i=(a+b)>>1;if(u<distribution[i].cumulative)b=i;else a=i+1}
 const e=distribution[a]
 if(!e.unit)return e.cost
 const n=e.q===0?1:e.q===1?1+Math.floor(e.cap*rng()):
  Math.min(e.cap,1+Math.floor(Math.log1p(-rng()*(1-pow(e.q,e.cap)))/Math.log(e.q)))
 return e.cost+n*e.unit
}
// 預算只使用本金，不拿尚未賣出的回收價墊付。固定價格可直接按幾何分布計算。
// 其餘先抽成功前的失敗輪數，再從相應的條件分布抽花費；以相同樣本比較不同預算。
// 可負擔的路徑數不大時，按成功、失敗及重買的累計現金支出合併分支。
// 每一輪只從上一輪失敗的狀態出發，成功後退出。超出工作量才切換抽樣。
function exactBudgets(list,back,budgets){
 const max=Math.max(...budgets),states=new Map()
 let work=0
 function put(cost,win,p){
  if(!p||cost>max+1e-8)return
  const entry=states.get(cost)||[0,0]
  entry[+win]+=p;states.set(cost,entry)
 }
 for(const e of list){
  if(!e.unit){put(e.cost,e.win,e.p);continue}
  const n=stepsWithin(e,max)
  if(n>2000)return
  let p=e.p/geo(e.q,e.cap)
  for(let i=1;i<=n&&p>0;i++,p*=e.q)put(e.cost+e.unit*i,e.win,p)
 }
 let pending=new Map([[0,1]])
 const odds=budgets.map(()=>0)
 const sorted=[...states].sort((a,b)=>a[0]-b[0])
 while(pending.size){
  const next=new Map()
  for(const [paid,mass] of pending){
   for(const [cost,[fail,win]] of sorted){
    if(++work>24000)return
    const total=cost+paid
    if(total>max+1e-8)break
    if(win)for(let i=0;i<odds.length;i++)if(total<=budgets[i]+1e-8)odds[i]+=win*mass
    if(fail&&total+back<=max+1e-8&&fail*mass>0)next.set(total+back,(next.get(total+back)||0)+fail*mass)
   }
  }
  pending=next
 }
 return {rates:odds.map(clamp),trials:0}
}
export function budgetOdds(m,budgets,trials=12000){
 if(!m||!budgets.length||budgets.some(n=>!valid(n)))return null
 const list=events(m),hist=budgets.map(b=>sum(list,e=>e.win?e.p*cdf(e,b):0))
 if(!valid(m.back)||m.rate===1)return {rates:hist.map(clamp),single:!valid(m.back)&&m.rate<1,trials:0}
 if(list.every(e=>!e.unit&&e.cost===list[0].cost)){
  const cost=list[0].cost
  return {rates:budgets.map(b=>{
   const n=Math.floor((b+m.back+1e-8)/(cost+m.back))
   return -Math.expm1(Math.max(0,n)*Math.log1p(-m.rate))
  }),trials:0}
 }
 const exact=exactBudgets(list,m.back,budgets)
 if(exact)return exact
 function table(win){
  const rows=list.filter(e=>e.win===win)
  const mass=sum(rows,e=>e.p)
  let n=0
  return rows.map(e=>({...e,cumulative:n+=e.p/mass}))
 }
 const wins=table(true),fails=table(false)
 if(!wins.length||!fails.length)return null
 const max=Math.max(...budgets)
 const min=Math.min(...fails.map(x=>x.cost+(x.unit||0)))+m.back
 const counts=budgets.map(()=>0)
 let seed=712346,work=0
 const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 const log=Math.log1p(-m.rate)
 // 把首輪直接命中部分解析求和，降低稀有事件的抽樣波動。
 for(let i=0;i<trials;i++){
  let n=1+Math.floor(Math.log1p(-rng())/log)
  if(n*min>max+1e-8)continue
  let cost=pick(wins,rng)+m.back*n
  if(cost>max+1e-8)continue
  while(n--&&cost<=max+1e-8){
   if(++work>1500000)return {rates:hist.map(clamp),single:true,limited:true,trials:0}
   cost+=pick(fails,rng)
  }
  for(const [j,b] of budgets.entries())if(cost<=b+1e-8)counts[j]++
 }
 return {rates:counts.map((v,i)=>clamp(hist[i]+(1-m.rate)*v/trials)),trials}
}
