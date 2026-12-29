// 拾璞：同一批的起點各自使用該物等的詞池，沒有跨候選的價格或模擬快取。
// 規則來源：forge-engine 的 fits / routes / simulate，forge-guide 的 protectTransition。
// 一般權重由呼叫端依 data/forge.json 的 weightSource、weightHash 或明選情境提供。
// 僅使用已確認的特殊工藝 next；沒有後繼狀態的機率只代表該手，不能外推整輪。
import {expense,fits,routes,simulate,validate} from './forge-engine.mjs'
import {protectTransition} from './forge-guide.mjs'

const amount=n=>Number.isFinite(n)&&n>=0
const known=n=>amount(n)?n:Infinity
const display=m=>m.text||m.label||m.id||m.group
const has=(mods,g)=>mods.some(m=>fits(m,g))
const lack=(needs,prices)=>Object.keys(needs).filter(k=>needs[k]&&!(Number.isFinite(prices[k])&&prices[k]>0))
const protect=s=>({...s,keepHits:true,mods:s.mods.map(m=>s.goals.some(g=>fits(m,g))?{...m,lock:true}:m)})
const ex=n=>Number(n.toPrecision(5))+' Ex'
const policies=[
 {grade:0,directed:false,chaos:false},
 {grade:0,directed:true,chaos:false},
 {grade:1,directed:true,chaos:false},
 {grade:2,directed:true,chaos:true}
]
const trials=128,limit=180

function repair(s,x,prices){
 if(!x?.label||!x.needs||typeof x.needs!=='object'||Array.isArray(x.needs)||
   !Object.values(x.needs).every(amount)||x.risk>0)return
 const p=amount(x.p)&&x.p<=1?x.p:null
 const needs={...x.needs},missingPrices=lack(needs,prices)
 const cost=Object.values(needs).some(q=>q>0)?expense(needs,prices):amount(x.cost)?x.cost:null
 if(cost==null&&!missingPrices.length)missingPrices.push(x.label)
 const r={label:x.label,needs,p,cost:missingPrices.length&&amount(x.cost)?x.cost:cost,
  reason:x.reason||'',warning:x.warning||'',missingPrices}
 // 單一熔劑來源且已能證實所有目標階級才結算，不假定單一數字。
 const n=x.next||(x.verifiedFluxTier===true&&p===1&&Array.isArray(x.tierNext?.mods)&&s.goals.every(g=>has(x.tierNext.mods,g))?x.tierNext:null)
 if(!n)return r
 if(n.block||n.unknown?.length||!['normal','magic','rare'].includes(n.rarity)||
   !Array.isArray(n.mods)||n.mods.some(m=>!m?.id||!m.group)||!protectTransition(s,n))return
 // 特殊工藝不能透過改寫 goals、清除 lock 或降階讓保詞要求消失。
 const locked=s.mods.filter(m=>m.fracture||m.lock&&(!m.forgemark&&!m.mark||s.goals.some(g=>fits(m,g))))
 const same=(m,t)=>m.id===t.id&&m.side===t.side&&m.group===t.group&&m.tier===t.tier&&
   (!m.fracture||t.fracture)&&m.essence===t.essence&&!!m.season===!!t.season&&!!m.veiled===!!t.veiled
 if(locked.some(m=>!n.mods.some(t=>same(m,t))))return
 const next=protect({...n,goals:s.goals,mods:n.mods.map(t=>locked.some(m=>same(m,t))?{...t,lock:true}:t)})
 if((p==null||p===1)&&!validate(next))r.next=next
 return r
}

// 每個策略用相同種子短測，入選後以另一種子重算，避免直接報告初篩的樂觀結果。
function run(s,pool,prices,left,action,policy,screen){
 const {needs,next,cost}=action
 const first=action.label,firstP=action.p??null
 const row={first,needs:{...needs},firstP,firstCost:cost,policy,rate:null,mean:null,
  missingPrices:lack(needs,prices),materials:{},steps:0,trials:screen?10:trials,
  wins:0,over:0,blocked:0,timeout:0,reason:action.reason,warning:action.warning||''}
 if(left!=null&&row.missingPrices.length)return row
 if(left!=null&&cost>left)return {...row,rate:0,over:row.trials}
 if(next&&next.goals.every(g=>has(next.mods,g)))return {...row,direct:true,rate:1,mean:cost,steps:1,materials:{...needs},wins:row.trials}
 const fee=next?cost:0
 const sim=simulate(next||s,pool,prices,{...policy,opening:next?undefined:action,
  budget:left==null?null:left-fee,trials:row.trials,limit:limit-(next?1:0),seed:screen?1789:309771})
 const missingPrices=[...new Set([...row.missingPrices,...(sim.missing||[])])]
 if(sim.error)return {...row,missingPrices,warning:sim.error}
 const materials={...sim.materials}
 if(next)for(const [k,q] of Object.entries(needs))materials[k]=(materials[k]||0)+q
 const {rate,wins,over,blocked,timeout}=sim
 const mean=wins===row.trials&&!missingPrices.length&&amount(sim.mean)&&amount(fee)?fee+sim.mean:null
 return {...row,rate,wins,over,blocked,timeout,mean,missingPrices,materials,steps:sim.steps+(next?1:0)}
}

function rank(a,b){
 const band=x=>x.mean!=null?0:x.rate>0&&!x.missingPrices.length?1:x.rate>0?2:x.rate===0?3:4
 return band(a)-band(b)||known(a.mean)-known(b.mean)||b.rate-a.rate||
  a.missingPrices.length-b.missingPrices.length||known(a.firstCost)-known(b.firstCost)||a.steps-b.steps
}

function search(s,pool,prices,left,ordinary,extras){
 // 保留不同清位方式、較高命中率與低單價的首手，無須對所有組合重跑完整模擬。
 const choices=new Set()
 for(const type of ['add','clear','chaos','essence']){
  const a=ordinary.find(x=>x.type===type)
  if(a)choices.add(a)
 }
 for(const a of [...ordinary].sort((a,b)=>b.p-a.p).slice(0,2))choices.add(a)
 const starts=[...new Set([...choices,...ordinary])].slice(0,6)
 starts.push(...extras.filter(x=>x.next&&!x.missingPrices.length).slice(0,3))
 const screened=[]
 for(const a of starts){
  for(const policy of policies){
   if(policy.grade>0&&s.level<(policy.grade===2?50:35))continue
   const sample=run(s,pool,prices,left,a,policy,true)
   screened.push({sample,a,policy})
   if(sample.over===sample.trials&&!sample.steps||sample.steps===1&&sample.wins===sample.trials)break
  }
 }
 screened.sort((x,y)=>rank(x.sample,y.sample))
 if(!screened.length)return
 const top=screened[0]
 const second=screened.find(x=>x.a!==top.a)||screened[1]
 return [top,second].filter(Boolean).map(({a,policy})=>run(s,pool,prices,left,a,policy,false)).sort(rank)[0]
}

function compareOne({id,price,state,pool,extras=[]},prices,{budget,buy}){
 const row={id,price:amount(price)?price:null,matched:0,missing:[],first:'',needs:{},firstP:null,
  firstCost:null,rate:null,mean:null,total:null,message:'',materials:{},missingPrices:[],repairs:[]}
 const stop=message=>({...row,message})
 if(!Array.isArray(state?.goals)||!Array.isArray(state.mods)||!state.goals.length||
  [...state.goals,...state.mods].some(m=>!m?.group||!['P','S'].includes(m.side)))return stop('請核對實物及目標。')
 const s=protect(state)
 row.missing=s.goals.filter(g=>!has(s.mods,g)).map(display)
 row.matched=s.goals.length-row.missing.length
 if(s.block||s.unknown?.length)return stop(s.block||'實物仍有未辨識詞綴，請先核對。')
 if(s.corrupted||s.mirrored||s.sanctified||s.unid)return stop('汙染、鏡像、聖化或未鑑定，請先核對實物。')
 if(!Number.isInteger(s.level)||s.level<1||s.level>100||!['normal','magic','rare'].includes(s.rarity)||
   !protectTransition(s,s))return stop('實物物等、詞綴或空位不符，請先核對。')
 if(budget!=null&&!amount(budget))return stop('總預算須為非負數。')
 if(row.missing.length&&budget!=null&&row.price==null)return stop('缺少底價，無法扣除購底費用並試算剩餘預算。')
 if(row.missing.length&&budget!=null&&price>budget)return stop('底價超出總預算。')
 const left=budget==null?null:budget-price
 const issue=validate(s)
 let info=''
 if(!row.missing.length){
  if(issue)return stop(issue)
  Object.assign(row,{rate:1,mean:0,first:'已達標'})
  info='實物已達標，無須追加材料。'+(budget!=null&&price!=null&&price>budget?'底價超出總預算。':'')
 }else{
  const repairs=(extras||[]).map(x=>repair(s,x,prices)).filter(Boolean)
   .sort((a,b)=>{
    const score=x=>x.cost!=null&&x.p>0?x.cost/x.p:Infinity
    const over=x=>left!=null&&(x.cost==null||x.cost>left)?1:0
    return over(a)-over(b)||score(a)-score(b)||known(a.cost)-known(b.cost)||(b.p??-1)-(a.p??-1)
   })
  row.repairs=repairs.map(({next,...r})=>r)
  const validPool=Array.isArray(pool)&&pool.length&&pool.every(m=>Number.isFinite(m?.weight)&&m.weight>0)
  const ordinary=!issue&&validPool?routes(s,pool,prices).filter(a=>!a.risk):[]
  const best=validPool?search(s,pool,prices,left,ordinary,repairs):null
  if((!best||best.blocked===best.trials)&&repairs.length){
   const x=repairs[0]
   Object.assign(row,{first:x.label,needs:x.needs,firstP:x.p,firstCost:x.cost,missingPrices:x.missingPrices,repairOnly:true})
   return stop(['僅列補救首手，整輪未估。',x.reason,x.warning,
    x.p==null?'本手機率未知。':'本手機率 '+Number((100*x.p).toPrecision(4))+'%。',
    x.cost==null?'本手缺價。':'本手 '+ex(x.cost)+'。',left!=null&&x.cost>left?'本手超出剩餘預算。':'',
    '其餘結果及保詞風險請在遊戲核對。'].filter(Boolean).join(' '))
  }
  if(!best)return stop(issue||(!validPool?'詞池權重缺漏，無法試算。':'保留達標詞後無安全路線。'))
  Object.assign(row,best)
  info=[best.warning,repairs.some(x=>x.label===best.first)?best.reason:'',best.missingPrices.length?'材料缺價，未估完整成本。':'',
    best.direct?'依單一轉換規則達到指定階級。':best.rate!=null?'達標 '+best.wins+'／'+best.trials+' 輪。':'',
    best.blocked?'無安全後續 '+best.blocked+' 輪。':'',best.timeout?'達 '+limit+' 手上限 '+best.timeout+' 輪。':'',
    best.over?'超出剩餘預算 '+best.over+' 輪。':'',
    !best.direct&&best.rate===1?'試算全數達標，不保證實際結果。':''].filter(Boolean).join(' ')
 }
 if(row.mean!=null&&row.price!=null)row.total=row.price+row.mean
 if(row.price==null)info+=' 底價待填，不估含底成本。'
 if(row.total!=null&&amount(buy)){
  row.saving=buy-row.total
  info+=row.saving>0?' 相較成品估省 '+ex(row.saving)+'。':row.saving<0?' 直接買成品估省 '+ex(-row.saving)+'。':' 與成品同價。'
 }
 return stop(info)
}

// 只按可比較的完整估值排名。其次看整輪達標率、已達標詞數、底價；單手機率不參與排序。
// firstP、firstCost、needs 是首手。repairs 保留各項補救的 p、cost、warning。
// rate、materials 是整輪達標比例及平均用量，mean 是全數完成時的追加均值，total 含底價。
export function compareStarts(candidates,prices,options={}){
 return sortStarts(candidates.map(c=>compareOne(c,prices,options)))
}
export function sortStarts(rows){
 const band=x=>x.total!=null?0:x.rate!=null&&x.price!=null?1:x.rate!=null?2:x.repairOnly?3:4
 return rows.slice().sort((a,b)=>
  band(a)-band(b)||known(a.total)-known(b.total)||b.rate-a.rate||b.matched-a.matched||known(a.price)-known(b.price))
}
