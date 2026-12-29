// 拾金。只對本件做出售決策。換底後沿用原始預測，不假設同樣的副產物可無限次賣掉。
const money=x=>Number.isFinite(x)&&x>=0
const plus=(a,b)=>money(a)&&money(b)?a+b:null
const diff=(a,b)=>money(a)&&money(b)?a-b:null

export function saleChoice({baseCost,spent=0,firstCost=0,buy,net,continueCost,gross,mean}){
 const sunk=plus(plus(baseCost,spent),firstCost)
 const replace=plus(gross,mean)
 const direct=money(buy)&&(!money(replace)||buy<=replace)
 const next=direct?buy:replace
 const switchCost=diff(next,net)
 const advantage=Number.isFinite(continueCost)&&switchCost!=null?continueCost-switchCost:null
 return {sunk,profit:diff(net,sunk),replace:diff(replace,net),direct:diff(buy,net),
  next,via:direct?'買成品':'換底再做',switchCost,continueCost,advantage,
  threshold:money(next)&&Number.isFinite(continueCost)?Math.max(0,next-continueCost):null}
}

// first 和 again 是未命中結果的無條件分布。成功分支後續費用為零。
// 由最後一手往前，V(k) 是尚可補救 k 次時，再做一次的預計淨支出。
// 若換裝比補救便宜就提前停手。未估價分支暫不計收入，絕不把它當成實際零售價。
export function evaluateMiss(r,options,prices=new Map()){
 const o=r?.outcomes
 if(!o||!r.steps||!o.first.length||!(r.firstP>=0&&r.firstP<1))return null
 const {mean,buy,gross}=options
 const {next}=saleChoice({mean,buy,gross})
 const rows=list=>list.map(x=>({...x,net:money(prices.get(x.mod.id))?prices.get(x.mod.id):null}))
 const first=rows(o.first),again=rows(o.again)
 const mass=first.reduce((n,x)=>n+x.p,0)
 if(Math.abs(mass+r.firstP-1)>1e-8)return null
 const cap=r.continuous?Infinity:r.maxRepairs??0
 const fee=r.repairUnitCost
 let continueCost=null,expected=null
 function step(list,v){
  let cost=0,credit=0,repairs=0,exits=0,covered=0
  for(const {p,retry,net} of list){
   if(retry&&v&&v.cost<=next-(net??0)){
    cost+=p*v.cost;credit+=p*v.credit;repairs+=p*v.repairs;exits+=p*v.exits;covered+=p*v.covered
   }else{
    cost+=p*(next-(net??0));credit+=p*(net??0);exits+=p
    if(net!=null)covered+=p
   }
  }
  return {cost,credit,repairs,exits,covered}
 }
 if(money(next)&&(!cap||money(fee))){
  let v=null
  if(cap===Infinity){
   // 此模式所有失敗均可還原。把可售分支按退出費用排序，逐一解固定點。
   const q=again.reduce((n,x)=>n+x.p,0)
   if(q>=1||again.some(x=>!x.retry))return null
   let stop=0,credit=0,covered=0
   const value=()=>({cost:(fee+next*stop-credit)/(1-q+stop),credit:credit/(1-q+stop),
    repairs:1/(1-q+stop),exits:stop/(1-q+stop),covered:covered/(1-q+stop)})
   v=value()
   for(const x of again.slice().sort((a,b)=>(b.net??0)-(a.net??0))){
    if(next-x.net>=v.cost)break
    stop+=x.p;credit+=x.p*(x.net??0);if(x.net!=null)covered+=x.p;v=value()
   }
  }else{
   for(let i=0;i<cap;i++){
    const u=step(again,v)
    v={...u,cost:fee+u.cost,repairs:1+u.repairs}
   }
  }
  continueCost=v?.cost??null
  const u=step(first,v)
  expected={...u,afterMiss:u.cost/mass,afterCredit:u.credit/mass,
   total:money(r.firstCost)?r.firstCost+u.cost:null}
 }
 const results=first.map(x=>({...x,...saleChoice({...options,firstCost:r.firstCost,net:x.net,continueCost:x.retry?continueCost:null})}))
 return {results,again,expected,mass,known:first.reduce((n,x)=>n+(x.net==null?0:x.p),0)/mass,
  firstValue:first.reduce((n,x)=>n+(x.net??0)*x.p,0)/mass}
}
