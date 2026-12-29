// 《籌星》只比較指定的一條普通詞。精確指在傳入的 CoE 權重及規則下解析求和。
// https://poe2db.tw/tw/Stackable_Currency  https://poe2db.tw/tw/Minimum_Modifier_Level
// https://poe2db.tw/tw/Omen               https://poe2db.tw/tw/Fractured_Modifiers
// 魔法裝無效後再增幅的玩家實例 https://www.reddit.com/r/PathOfExile2/comments/1oyte7n/
import {eligible,expense,fits,sideName,tiers,validate} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'

const sides=['P','S']
const spin={P:'左旋',S:'右旋'}
const ordinary=m=>!m.essence&&!m.season&&!m.bloodforged&&!m.mark&&!m.forgemark&&!m.genesis&&!m.veiled&&!m.desecrated&&!m.crafted
const sealed=m=>m.fracture||m.bloodforged
const valid=m=>m?.group&&sides.includes(m.side)&&Number.isInteger(m.level)&&m.level>0&&m.level<=100
const name=m=>m.actual||m.text||m.label||m.group
const bill=names=>Object.fromEntries(names.map(k=>[k,1]))
const label=names=>names.join(' → ')
const sufficient=(cost,budget)=>cost<=budget+Number.EPSILON*4*Math.max(cost,budget)

// 移除後固定剩下 left。非破裂詞即使被使用者鎖定，仍在遊戲的隨機移除範圍內。
// 只有兩種可還原分母的情況：全裝唯一可移除詞，或定向後那側唯一可移除詞。
function rolls(left,rarity,ctx){
 const {base,pool,level,goals,goal}=ctx
 const cap=craftLimits(base,rarity)
 const free=sides.filter(k=>left.filter(m=>m.side===k).length<cap[k])
 if(!free.includes(goal.side))return []
 const mutable=left.filter(m=>!sealed(m))
 const safe=sides.filter(k=>!mutable.some(m=>m.side===k))
 const variants=[]
 for(const [i,floor] of (rarity==='magic'?[0,44,70]:[0,35,50]).entries()){
  if(level<floor)continue
  for(const side of free.length===2&&rarity==='rare'?['',goal.side]:['']){
   const rows=eligible(pool,left,side,floor,cap)
   // 拾金只在要求明細時保留各階詞，分母仍含命中結果，沿用相同保詞判定。
   const misses=ctx.outcomes?[]:null
   let sum=0,hit=0,retry=0
   for(const m of rows){
    sum+=m.weight
    if(fits(m,goal)){hit+=m.weight;continue}
    const can=safe.includes(m.side)&&!sealed(m)&&!m.lock&&!goals.some(g=>fits(m,g))
    if(can)retry+=m.weight
    if(misses)misses.push({mod:m,p:m.weight,retry:can})
   }
   if(!hit||!Number.isFinite(sum))continue
   if(misses)for(const entry of misses)entry.p/=sum
   variants.push({grade:tiers[i],side,p:hit/sum,q:retry/sum,closed:sum===hit+retry,
    ...(misses?{draw:{left,rarity,misses}}:{}),
    remove:spin[safe[0]]&&mutable.length?spin[safe[0]]:'',safeSide:mutable.length?sideName[safe[0]]:'全裝'})
  }
 }
 return variants
}

function addNames(r,orb){
 const omen=orb==='富豪石'?'加冕':'提升'
 return [...(r.side?[spin[r.side]+omen+'之兆']:[]),r.grade+orb]
}
function removeNames(prefix,chaos,grade=''){
 return [...(prefix?[prefix+(chaos?'抺除':'廢止')+'之兆']:[]),chaos?grade+'混沌石':'無效石']
}
function repairs(first,variants,blue){
 if(!first.q)return []
 const plans=[]
 for(const r of variants){
  plans.push({...r,names:[...removeNames(first.remove,false),...addNames(r,blue?'增幅石':'崇高石')]})
  // 抺除之兆只定向移除，不能把再抽的分母限縮成同側。
  if(!blue&&!r.side)plans.push({...r,names:removeNames(first.remove,true,r.grade)})
 }
 return plans
}

// 首手後以機率 first.q 回到可補救狀態。每次完整補救再以機率 next.q 回到同一狀態。
// 一次移除搭配一次重抽計為一組，先確認整組預算，絕不只做前半。重買由上層計算。
function forecast(first,next,prices,limit,budget){
 const needs=bill(first.names),firstCost=expense(needs,prices)
 const repairNeeds=next?bill(next.names):{}
 const fee=expense(repairNeeds,prices)
 const missing=Object.keys({...needs,...repairNeeds}).filter(k=>expense({[k]:1},prices)==null)
 const warning=(first.chaos||next?.names.at(-1).endsWith('混沌石')?'混沌石只定向移除，新增可跨側。':'')+
  (missing.length?'缺少 '+missing.join('、')+' 報價。':'')
 const repairLabel=next?label(next.names):''
 const strategy=next?'補救 · '+repairLabel:'單手停損'
 const reason=first.note+(first.p===1?'此手必定達標。':next?'未中且新詞是'+first.safeSide+'唯一可移除的詞，才用「'+repairLabel+'」補救。抽到其他目標、無法單獨移除、手數或預算不足就停。':
  first.q?'此路線只試一次，未中即停。':'命中即停，失誤後無法保證只移掉壞詞，或會失去其他目標。')
 const row={label:label(first.names),needs,reason,warning,firstP:first.p,firstCost,repairLabel,strategy,missing,...(next?{canRepair:first.q,repairUnitCost:fee}:{}),method:'exact'}
 row.maxRepairs=next?null:0
 if(first.draw){
  const {left,rarity,misses}=first.draw
  // retry 是還有手數時的安全性。最後一手由 maxRepairs 截止，單手列一律停。
  row.outcomes={left,rarity,first:next?misses:misses.map(x=>({...x,retry:false})),again:next?next.draw.misses:[]}
 }
 if(budget!=null&&firstCost!=null&&!sufficient(firstCost,budget)){
  if(next)return
  return {...row,rate:0,steps:0,spend:0,materials:{},repair:0,repairSpend:0,warning:'預算不足，首手尚未執行。'}
 }
 if(budget!=null&&missing.length)
  return {...row,rate:null,steps:null,spend:null,materials:{},repair:null,repairSpend:null}
 let repair=0
 if(next){
  let count=limit-1
  if(budget!=null){
   if(!sufficient(firstCost+fee,budget))return
   count=Math.min(count,Math.floor((budget-firstCost)/fee))
   if(count<limit-1&&sufficient(firstCost+(count+1)*fee,budget))count++
   if(count>0&&!sufficient(firstCost+count*fee,budget))count--
   if(count<=0)return
  }
  const q=next.q
  row.maxRepairs=Number.isFinite(count)?count:null
  repair=limit===Infinity?first.q/next.p:first.q*(count===1||q===1?count:-Math.expm1(count*Math.log(q))/(1-q))
 }
 const materials={...needs}
 for(const k of Object.keys(repairNeeds))materials[k]=(materials[k]||0)+repair
 const repairSpend=fee==null?null:fee*repair
 // 有限手數後仍可能失敗，避免浮點進位被上層解讀為必成而免計重買。
 const guaranteed=limit===Infinity||first.p===1||next?.p===1&&first.p+first.q===1
 return {...row,rate:guaranteed?1:Math.min(1-Number.EPSILON/2,first.p+repair*(next?.p||0)),steps:1+repair,spend:expense(materials,prices),
  materials,repair,repairSpend}
}

export function repeatForecast(s,pool,prices,goal,options={}){
 const {limit=100,budget=null}=options
 if(!Number.isSafeInteger(limit)||limit<1||budget!=null&&(!Number.isFinite(budget)||budget<0)||
    !s?.base||!['normal','magic','rare'].includes(s.rarity)||s.unknown?.length||s.block||s.corrupted||
    s.mirrored||s.sanctified||s.unid||s.equal||!valid(goal)||!ordinary(goal)||goal.level>s.level||!Array.isArray(s.mods)||
    !Array.isArray(s.goals)||![...s.mods,...s.goals].every(valid)||validate(s)||
    s.mods.some(m=>fits(m,goal)||m.mark||m.forgemark)||!Array.isArray(pool))return []
 const {mods,goals,level,rarity}=s
 if(pool.some(m=>!valid(m)))return []
 const available=pool.filter(m=>ordinary(m)&&m.level<=level)
 if(!available.length||available.some(m=>!Number.isFinite(m.weight)||m.weight<=0||m.manual||
    m.reference!==undefined&&m.reference!==m.weight))return []
 const ctx={base:s.base,pool:available,level,goals,goal,outcomes:options.outcomes===true}
 const result=[]
 function compare(first,variants,blue){
  if(limit>1)for(const next of repairs(first,variants,blue)){
   const row=forecast(first,next,prices||{},limit,budget)
   if(row)result.push(row)
   if(options.continuous&&budget==null&&first.closed&&next.closed&&next.p>0){
    const unlimited=forecast(first,next,prices||{},Infinity,null)
    result.push({...unlimited,continuous:true,warning:'理論連續重抽，不設手數上限。失誤後每一種結果都能安全還原。平均值不保證有限手數內成功。'+unlimited.warning})
   }
  }
  result.push(forecast(first,null,prices||{},limit,budget))
 }
 if(rarity!=='rare'){
  const blue=rolls(mods,'magic',ctx)
  for(const r of blue)compare({...r,names:addNames(r,rarity==='normal'?'蛻變石':'增幅石'),
   note:rarity==='normal'?'蛻變後維持魔法稀有度。':''},blue,true)
 }
 if(rarity==='rare'||rarity==='magic'&&mods.length&&!goals.some(g=>g.mode==='upgrade'&&!mods.some(m=>fits(m,g)))){
  const rare=rolls(mods,'rare',ctx)
  for(const r of rare)compare({...r,names:addNames(r,rarity==='rare'?'崇高石':'富豪石'),
   note:rarity==='magic'?'富豪石升稀有，失誤後維持稀有。':''},rare,false)
 }
 if(rarity==='normal')return result
 const mutable=mods.filter(m=>!sealed(m))
 for(const victim of mutable){
  if(victim.lock||victim.season||victim.genesis||goals.some(g=>fits(victim,g))||
     mutable.some(m=>m!==victim&&m.side===victim.side))continue
  const prefix=mutable.length===1?'':spin[victim.side]
  const blue=rarity==='magic'
  const variants=rolls(mods.filter(m=>m!==victim),rarity,ctx)
  for(const r of variants){
   const note='先移除「'+name(victim)+'」再補詞。'
   if(!blue&&!r.side)compare({...r,note,chaos:true,names:removeNames(prefix,true,r.grade)},variants,false)
   const names=[...removeNames(prefix,false),...addNames(r,blue?'增幅石':'崇高石')]
   compare({...r,note,names},variants,blue)
  }
 }
 return result
}
