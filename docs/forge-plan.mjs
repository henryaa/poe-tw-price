// 《衡策》使用現役 forge-engine.mjs 的 validate / routes / simulate，不另造掉率。
// 詞池來源詳見 data/forge.json 的 weightSource、weightHash 及 tools/forge_*.py。
// PoB 2 0.26.0 Data/ModItem.lua 與 Craft of Exile 1.0.1.1 社群資料。
// 特殊機制由呼叫端提供已確定的結果，無結果、隨機或僅供說明的項目不參與排序。
import {routes,simulate,validate,expense,fits,satisfied} from './forge-engine.mjs'
import {seasonActions} from './forge-season.mjs'
import {protectTransition} from './forge-guide.mjs'

const amount=n=>Number.isFinite(n)&&n>=0
const clamp=(n,f,max)=>Number.isInteger(n)&&n>0?Math.min(n,max):f
const complete=s=>satisfied(s.mods,s.goals).length===s.goals.length
const sum=(a,b)=>a==null?null:a+b
const finite=n=>Number.isFinite(n)?n:Infinity
const hit=(s,m)=>s.goals.some(g=>fits(m,g))
const protect=(s,mode)=>mode!=='safe'?s:{...s,keepHits:true,mods:s.mods.map(m=>hit(s,m)?{...m,lock:true}:m)}
const stop=message=>({rows:[],message})
const policies=[
 [0,false,false],[0,true,false],[0,true,true],[1,true,false],[2,true,false],[1,false,true],[2,true,true]
]
const policyName=([grade,directed,chaos])=>['普通','高階','完美'][grade]+' · '+
 (directed?'可定向':'無定向')+' · '+(chaos?'混沌換詞':'無效清位')

// 不允許特殊轉移偷偷改寫目標、解除保詞，或把原本未破裂的詞冒認成同一破裂詞。
function certain(s,x,prices,mode){
 const n=x?.next
 if(!x?.label||!n||!Array.isArray(n.mods)||n.base!==s.base||n.level!==s.level||n.unknown?.length||
   !['rare','magic','normal'].includes(n.rarity)||!x.needs||Array.isArray(x.needs)||
   typeof x.needs!=='object'||Object.values(x.needs).some(q=>!amount(q))||
   n.mods.some(m=>!m?.id||!m.group)||!protectTransition(s,n))return
 const same=(m,r)=>m.id===r.id&&m.side===r.side&&m.group===r.group&&
   m.essence===r.essence&&!!m.veiled===!!r.veiled&&!!m.mark===!!r.mark&&
   !!m.genesis===!!r.genesis&&!!m.desecrated===!!r.desecrated&&(!m.fracture||r.fracture)
 // 血鍛、重鑄可消耗機制本身的標記，不能消耗破裂或使用者要求保留的裝備詞。
 const keep=s.mods.filter(m=>m.fracture||m.lock&&!m.mark&&!m.forgemark)
 if(keep.some(m=>!n.mods.some(r=>same(m,r))))return
 const mods=n.mods.map(m=>keep.some(k=>k.lock&&same(k,m))?{...m,lock:true}:m)
 const next=protect({...n,mods,goals:s.goals},mode)
 if(validate(next)||mods.some(m=>m.mark&&!next.goals.some(g=>fits(m,g))))return
 const risk=+s.mods.some(m=>hit(s,m)&&!mods.some(r=>same(m,r)))
 return {label:x.label,reason:x.reason||'已確認的特殊工藝',warning:x.warning,id:x.id,
   type:'extra',next,needs:x.needs,cost:expense(x.needs,prices),risk}
}

// 僅在玩家主動選擇時借用普通權重，先套用標記部位與重鑄清單，再取條件分布。
export function markRoutes(s,pool,prices,modelMarks){
 const out=[]
 for(const a of seasonActions(s,pool)){
  if(!a.id.startsWith('season:mark:')||!a.next)continue
  const index=a.next.mods.findIndex(m=>m.forgemark)
  const remove=s.mods[index]
  if(!remove||remove.lock||s.goals.some(g=>fits(remove,g)))continue
  if(!modelMarks&&a.next.mods[index].grade!==3)continue
  const reveal=seasonActions(a.next,pool).find(x=>x.id==='season:reveal')
  if(!reveal)continue
  const label=a.label+' → 重鑄台'
  if(reveal.next){
   const fixed=certain(s,{...a,label,next:reveal.next},prices,'season')
   if(fixed&&s.goals.some(g=>fits(fixed.next.mods[index],g)))out.push(fixed)
   continue
  }
  const rows=reveal.choices?.map(x=>x.next.mods[index])
  if(!rows?.length||rows.some(m=>!Number.isFinite(m.weight)||!(m.weight>0)||!m.fracture))continue
  let sum=0,hit=0
  const cdf=rows.map(m=>{sum+=m.weight;if(s.goals.some(g=>fits(m,g)))hit+=m.weight;return sum})
  if(!hit)continue
  const opening={label,needs:a.needs,to:s.rarity,branches:[{remove,draw:{rows,cdf,sum}}]}
  out.push({id:a.id,label,needs:a.needs,opening,cost:expense(a.needs,prices),risk:0,markHit:hit,markTotal:sum,
   reason:'單標記重鑄情境，假設沿用普通權重。命中目標 '+(hit/sum*100).toFixed(2)+'%。',
   warning:'非已證實的重鑄分布。結果會破裂，每輪只重鑄一次。'})
 }
 return out
}
function compare(a,b,mode){
 // 可採用、缺估值、未觀察成功、缺價無法判斷分開排；零次成功不可排成零成本。
 const band=x=>x.rate>0?(x.mean==null?1:0):x.rate===0?2:3
 const diff=band(a)-band(b)
 if(diff)return diff
 if(mode==='season'&&a.special!==b.special)return a.special?-1:1
 if(mode==='safe'&&a.rate!==b.rate)return b.rate-a.rate
 if(mode==='fast'&&a.rate>0&&b.rate>0){
  const delta=a.steps/a.rate-b.steps/b.rate
  if(delta)return delta
 }
 if(mode==='merchant'&&a.profit!=null&&b.profit!=null&&a.profit>0&&b.profit>0){
  const delta=b.profit*b.rate/b.steps-a.profit*a.rate/a.steps
  if(delta)return delta
 }
 return finite(a.mean)-finite(b.mean)||b.rate-a.rate||a.risk-b.risk||a.steps-b.steps
}

// 每一輪從相同實物出發，失敗（含封頂、超預算）時假定放棄；重起價為重建同等實物的淨成本。
// E = 每輪平均支出 + (1-p) × (重起價 + E)。預算只約束單輪，重起不會追加到同一筆預算。
// materials、steps 為每輪均值，mean 為重複到完成估值，total 另計已投入 spent。
function evaluate(s,pool,prices,action,policy,opts){
 const {limit,trials,seed,budget,restart,spent,sale}=opts
 const [grade,directed,chaos]=policy
 const special=!!(action.next||action.opening)
 const initial=action.next?1:0
 const start=action.next||s
 const missing=Object.keys(action.needs).filter(k=>action.needs[k]&&!(Number.isFinite(prices[k])&&prices[k]>0))
 const record={first:action.label,label:action.label+' ｜ '+policyName(policy),special,id:action.id,
  policy:{grade,directed,chaos},reason:action.reason,warning:action.warning||'',risk:action.risk,
  needs:action.needs,cost:action.cost,steps:0,materials:{},missing,rate:null,mean:null,profit:null,total:null,
  trials,wins:0,blocked:0,over:0,timeout:0}
 if(budget!=null&&missing.length)return {...record,warning:'首手缺價，無法計算預算成功率。'}
 if(budget!=null&&action.cost>budget)return {...record,rate:0,over:trials,warning:'首手超出剩餘預算。'}
 const fee=action.next?action.cost:0
 const sim=simulate(start,pool,prices,{grade,directed,chaos,limit:limit-initial,trials,seed,
  opening:action.opening,first:special?undefined:action.label,budget:budget==null?null:budget-fee})
 if(sim.error)return {...record,missing:sim.missing||missing,warning:sim.error}
 const materials={...sim.materials}
 if(action.next)for(const [k,v] of Object.entries(action.needs))materials[k]=(materials[k]||0)+v
 const absent=[...new Set([...missing,...sim.missing])]
 const {rate,wins,timeout,blocked,over}=sim
 const spend=absent.length||sim.spend==null?null:sim.spend+fee
 const mean=spend==null||!wins?null:wins===trials?spend:
    restart==null?null:(spend*trials+(trials-wins)*restart)/wins
 const total=sum(mean,spent)
 const profit=total!=null&&sale!=null?sale-total:null
 const warning=[action.warning,absent.length?'材料缺價，無法估算完整成本。':'',
  timeout?'達步數上限 '+timeout+' 輪。':'',blocked?'無合法後續 '+blocked+' 輪。':'',over?'超出預算 '+over+' 輪。':'',
  !wins?'本次未觀察到完成。':wins<trials&&restart==null?'請補同等實物重起價。':'',
  wins>0&&wins<5?'成功樣本少，估值不穩定。':'',
  mean!=null&&budget!=null&&mean>budget?'重起估值高於單輪預算。':''].filter(Boolean).join(' ')
 return {...record,rate,wins,timeout,blocked,over,spend,steps:sim.steps+initial,materials,missing:absent,
  mean,total,profit,warning,successMean:absent.length?null:sum(sim.mean,fee)}
}

// 固定步數的有限搜尋，避免依牆鐘中斷造成同種子結果不同。保留不同類型與高命中首手。
function shortlist(all,n){
 const best=new Set()
 for(const a of all)if(!Array.from(best).some(x=>x.type===a.type))best.add(a)
 for(const a of [...all].sort((a,b)=>b.p-a.p).slice(0,2))best.add(a)
 return [...new Set([...best,...all])].slice(0,n)
}

/**
 * options.budget 為本輪剩餘 Ex，restart 為另取得同一起點的 Ex，未填使用 null。
 * rows 每個首手只留該模式下最佳後續策略。rate 為單輪達標比例，預算缺價時為 null。
 * 重新貼裝後再呼叫本函式，以新實物決定補救步驟。僅傳回可結構化複製的簡短結果。
 */
export function planForge(s,pool,prices={},options={}){
 const mode=options.mode??'cheap'
 if(!['cheap','safe','fast','merchant','season'].includes(mode))return stop('未知策略。')
 if(s.block||s.unknown?.length)return stop(s.block||'有未核對的實物詞綴。')
 const state=protect(s,mode)
 const issue=validate(state)
 // 一般引擎不能自行產生特殊詞；只有確定結果能解除這項限制，仍須完整驗證轉移前後。
 const transition=state.mods.some(m=>m.forgemark)||state.goals.some(g=>g.season||g.mark||g.veiled||g.genesis)
 if(issue&&(!transition||!protectTransition(state,state)||!state.goals.length))return stop(issue)
 if(complete(s))return {...stop('目標已完成，請停止投入。'),done:true}
 if(!Array.isArray(pool)||!pool.length||pool.some(m=>!Number.isFinite(m?.weight)||m.weight<=0))
  return stop('詞池權重缺漏，請先核對權重。')
 for(const key of ['budget','restart','sale','spent'])if(options[key]!=null&&!amount(options[key]))
  return stop('請核對預算、重起價、售價與已花成本，僅可輸入非負數。')
 const actions=issue?[]:routes(state,pool,prices)
 const extra=Array.isArray(options.extra)?options.extra:[]
 const confirmed=extra.map(x=>certain(state,x,prices,mode)).filter(Boolean)
 const omitted=extra.length-confirmed.length
 const marks=mode==='season'&&!issue&&!state.mods.some(m=>m.mark||m.forgemark)?markRoutes(state,pool,prices,options.modelMarks):[]
 const firsts=[...shortlist(actions,8),...marks,...confirmed.slice(0,5)]
 if(!firsts.length)return {...stop(issue||'目前沒有可用路線，請核對保詞、來源及空位。'),omitted}
 const limit=clamp(options.limit,300,1000)
 const requested=clamp(options.trials,64,500)
 const seed=Number.isSafeInteger(options.seed)?options.seed:1789
 const opts={limit,seed,trials:requested,budget:options.budget??null,restart:options.restart??null,
  spent:options.spent??0,sale:options.sale??null}
 const compareRows=(a,b)=>compare(a,b,mode)
 const available=policies.filter(([grade])=>!grade||state.level>=(grade===1?35:50))
 // 探索後再增加最佳策略樣本；每批總推演手數上限固定，worker 可隨時由外部取消。
 const jobs=firsts.length*available.length
 const explore=Math.min(requested,Math.max(4,Math.floor(700000/jobs/limit)))
 const trials=Math.min(requested,Math.max(explore,Math.floor(1200000/firsts.length/limit)))
 const rows=firsts.map(action=>{
  const variants=available.map(policy=>evaluate(state,pool,prices,action,policy,{...opts,trials:explore}))
  const best=variants.slice().sort(compareRows)[0]
  return trials===explore?best:evaluate(state,pool,prices,action,available[variants.indexOf(best)],{...opts,trials})
 }).sort(compareRows)
 const top=rows[0]
 const note=top.rate==null?'缺價或條件不完整，無法排名。':top.rate===0?
  (rows.every(r=>r.over===r.trials)?'所有首手都超出預算。':'本次未觀察到完成，請檢查步數、預算與保詞。'):
  top.mean==null?'缺價或未填重起價，暫按試算達標率比較。':
  mode==='merchant'&&top.profit==null?'未填售價，暫按成本比較。':
  mode==='merchant'&&top.profit<=0?'預估無正毛利，建議暫停。':''
 const message=[note,'比較 '+firsts.length+' 種首手、'+jobs+' 組策略，每組初篩 '+explore+' 輪，入選各 '+trials+' 輪、上限 '+limit+' 手。',
  '達標率按單輪，材料及手數為每輪平均。估值假設失敗後購回同等起點，不保證最省。',
  omitted?'略過 '+omitted+' 個結果未確認或不符保詞的工藝。':''].filter(Boolean).join(' ')
 return {rows,mode,message,trials,limit,seed,explore,jobs,omitted,considered:firsts.length,available:actions.length+confirmed.length}
}
