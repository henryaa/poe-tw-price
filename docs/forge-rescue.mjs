// 《拾璞》按實物選擇一次補救。p 只計這手新增至少一條達標詞，非整件完成率。
// 資料來源：流亡 2 編年史台服 Omen、Stackable_Currency 與各 Flux 頁 Mod Equivalencies。
// 抽取規則共用 forge-engine，分母取呼叫端傳入的完整物等詞池，不補未知權重。
import {eligible,allowed,expense,fits,tiers} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'

export const rescueLinks=[
 ['削切與光明之兆','Omen'],['混沌石與崇高石','Stackable_Currency'],
 ['虛空熔劑轉換表','Void_Flux'],['烈火熔劑','Blazing_Flux'],
 ['冰寒熔劑','Chilling_Flux'],['碎雷熔劑','Crackling_Flux']
].map(([label,page])=>({label,url:'https://poe2db.tw/tw/'+page}))

const sideName={P:'前綴',S:'後綴'}
const resistances=[
 ['Fire','火焰','烈火熔劑','MaximumFireResist'],
 ['Cold','冰冷','冰寒熔劑','MaximumColdResist'],
 ['Lightning','閃電','碎雷熔劑','MaximumLightningResistance'],
 ['Chaos','混沌','虛空熔劑','MaximumChaosResistance']
]
// 單抗與最大抗性分開。不能用物品面板加總或品質加成後的數值查表。
const chaosLow=[4,8,12,16,16,20,20,24]
const fluxGroups=new Map()
for(const [key,name,material,maximum] of resistances){
 const store=(group,kind)=>fluxGroups.set(group,{key,kind,name,material})
 store(key+'Resistance','single')
 store(maximum,'maximum')
 if(key!=='Chaos')store(key+'AndChaosDamageResistance','hybrid')
}
const shown=m=>m.actual||m.text||m.label||m.id||m.group
const isVeil=m=>m.veiled||m.desecrated
const ordinary=m=>!m.essence&&!m.season&&!m.mark&&!m.forgemark&&!m.genesis&&!m.crafted&&!isVeil(m)
const guarded=m=>m.lock||m.fracture||m.season||m.genesis||m.forgemark||m.mark
const validLevel=l=>Number.isInteger(l)&&l>0&&l<=100
function tableRange(m,from,to){
 const {min,max}=m
 if(from.kind==='maximum'){
  return to.kind==='maximum'&&min===max&&[1,2,3].includes(min)?[min,max]:null
 }
 if(from.kind==='hybrid'){
  if(min!==13||max!==17)return null
  if(to.kind==='hybrid')return [13,17]
  return to.kind==='single'&&to.key==='Chaos'?[24,27]:null
 }
 if(to.kind!=='single')return null
 const i=(min-6)/5
 if(!Number.isInteger(i)||i<0||i>=chaosLow.length||max!==min+4)return null
 return to.key==='Chaos'?[chaosLow[i],chaosLow[i]+3]:[min,max]
}

// 熔劑在可轉換抗性間隨機選一條。介面保詞不會改變遊戲的候選集合。
// 只有全部候選同樣命中或同樣失敗時才能判定；不假設多條候選等權。
function fluxRoutes(s,pool,wants,keep,cap,add){
 const {mods}=s
 const targets=new Set(wants.map(g=>fluxGroups.get(g.group)?.key).filter(Boolean))
 for(const [key,name,material] of resistances){
  if(!targets.has(key))continue
  const candidates=mods.filter(m=>{
   const src=fluxGroups.get(m.group)
   return !m.fracture&&src&&src.key!=='Chaos'&&src.key!==key
  })
  if(!candidates.length||candidates.some(keep))continue
  const options=[]
  for(const source of candidates){
   const from=fluxGroups.get(source.group)
   const left=mods.filter(m=>m!==source)
   // 特殊來源可能有額外限制。不能跳過其中一個候選來假定唯一命中。
   if(!ordinary(source))break
   const possible=pool.filter(m=>{
    const to=fluxGroups.get(m.group)
    if(to?.key!==key||m.side!==source.side||!ordinary(m)||!allowed(left,m,cap))return false
    const range=tableRange(source,from,to)
    return range&&m.min===range[0]&&m.max===range[1]
   })
   if(possible.length!==1)break
   const result=possible[0]
   options.push({source,result,hit:wants.some(g=>fits(result,g))})
  }
  if(options.length!==candidates.length||!options.some(x=>x.hit))continue
  const guaranteed=options.every(x=>x.hit)
  const summary=options.map(({source,result})=>shown(source)+' → '+result.text).join('、')
  // 階級狀態供最後一詞比價，不能當作遊戲已給出確切的擲值。
  let next,tierNext
  if(options.length===1){
   const {source,result}=options[0]
   const converted={...result}
   delete converted.actual
   const state={...s,mods:mods.map(m=>m===source?converted:m)}
   if(result.min===result.max)next=state
   else tierNext=state
  }
  add([material],guaranteed?1:null,
   '轉'+name+'抗性。'+summary+'。按對應階級判定，原詞會消失。',
   (options.length>1?'可轉換 '+options.length+' 條，無法指定消耗哪一條。':'')+
   (key==='Chaos'?'依虛空熔劑區間換算，不沿用元素抗性數字。':'')+
   '實際數值請重貼確認。',next,tierNext)
 }
}

export function rescueRoutes(s,pool,prices={}){
 if(!s||!s.base||!['rare','magic'].includes(s.rarity)||!validLevel(s.level)||s.unknown?.length||
    s.block||s.corrupted||s.mirrored||s.sanctified||s.unid||!Array.isArray(s.mods)||!s.mods.length||
    !Array.isArray(s.goals)||!s.goals.length||!Array.isArray(pool)||!pool.length)return []
 const {mods,goals,level}=s
 const cap=craftLimits(s.base,s.rarity)
 for(const rows of [mods,goals]){
  if(rows.some(m=>!m?.group||!['P','S'].includes(m.side)||m.level>level)||
     new Set(rows.map(m=>m.group)).size!==rows.length)return []
 }
 if(['P','S'].some(k=>mods.filter(m=>m.side===k).length>cap[k])||
    mods.some(m=>m.mark||m.forgemark||m.fracture&&isVeil(m))||mods.filter(isVeil).length>1)return []
 const wants=goals.filter(g=>ordinary(g)&&!mods.some(m=>fits(m,g)))
 if(!wants.length)return []
 const keep=m=>guarded(m)||goals.some(g=>fits(m,g))
 const rows=[],available=pool.filter(m=>m&&validLevel(m.level)&&m.level<=level)
 const add=(materials,p,reason,warning,next,tierNext)=>{
  const needs=Object.fromEntries(materials.map(n=>[n,1]))
  const cost=expense(needs,prices||{})
  const label=materials.join(' → ')
  rows.push({label,needs,reason,warning,p,cost,...(next?{next}:{}),...(tierNext?{tierNext,verifiedFluxTier:true}:{})})
 }
 fluxRoutes(s,available,wants,keep,cap,add)
 if(s.rarity!=='rare')return rows

 const missingWeights=pool.some(m=>!validLevel(m?.level)||!Number.isFinite(m?.weight)||m.weight<=0)
 function refill(victim,materials,currency,detail,warning){
  const left=mods.filter(m=>m!==victim)
  const open=['P','S'].filter(k=>left.filter(m=>m.side===k).length<cap[k])
  if(!wants.some(g=>allowed(left,g,cap)))return
  const comment=detail+'移除「'+shown(victim)+'」後，'+(open.length===1?'只會補'+sideName[open[0]]:'前後綴皆可能')+'。'
  for(const [i,floor] of [0,35,50].entries()){
   if(level<floor)continue
   const needs=[...materials,tiers[i]+currency]
   if(missingWeights){
    add(needs,null,comment,'詞池等級或權重缺漏，不估命中率。'+warning)
    continue
   }
   const draws=eligible(available,left,'',floor,cap)
   const sum=draws.reduce((n,m)=>n+m.weight,0)
   if(!Number.isFinite(sum)||!sum)continue
   const hits=draws.filter(m=>wants.some(g=>fits(m,g)))
   const weight=hits.reduce((n,m)=>n+m.weight,0)
   if(!weight)continue
   const targets=wants.filter(g=>hits.some(m=>fits(m,g))).map(g=>g.text||g.label||g.group)
   add(needs,weight/sum,comment+'目標 '+targets.join(' 或 ')+'，階級權重 '+weight+' / '+sum+'。',
    (s.equal?'等權對照。':draws.some(m=>m.manual)?'自訂權重。':'')+warning)
   Object.assign(rows.at(-1),{hitWeight:weight,sum})
   // 僅剩一詞，且僅在新詞仍是唯一最低時續作。每次移除後重回相同的詞池。
   if(currency==='混沌石'&&goals.filter(g=>!mods.some(m=>fits(m,g))).length===1){
    const threshold=Math.min(...left.filter(m=>!m.fracture).map(m=>m.level))
    const repeat=draws.filter(m=>m.level<threshold&&!hits.includes(m)&&ordinary(m))
    rows.at(-1).repeat=repeat.reduce((n,m)=>n+m.weight,0)/sum
   }
  }
 }
 const mutable=mods.filter(m=>!m.fracture)
 // 不能在求最低值前排除 UI 的保留詞，否則會誤把次低詞視為可安全移除。
 // 揭露出的普通詞保留 ModItem 詞等，必須參與最低詞比較。特殊詞等未核對則不推。
 if(mutable.length&&mutable.every(m=>validLevel(m.level)&&!m.essence&&!m.season&&!m.genesis&&!m.veiled&&!m.crafted)){
  const min=Math.min(...mutable.map(m=>m.level))
  const lowest=mutable.filter(m=>m.level===min)
  if(lowest.length===1&&!isVeil(lowest[0])&&!keep(lowest[0])){
   const others=mutable.filter(m=>m!==lowest[0])
   const stop=others.length?'新詞等級達 '+Math.min(...others.map(m=>m.level))+' 或以上即停。':''
   refill(lowest[0],['削切之兆'],'混沌石','唯一最低詞等 '+min+'。',
    '先核對遊戲高亮只指向這一詞，再用混沌石。命中或最低詞等並列即停。'+stop+'每次重貼，不能沿用舊機率。')
  }
 }
 const veil=mods.filter(isVeil)
 if(veil.length===1&&!keep(veil[0])){
  refill(veil[0],['光明之兆','無效石'],'崇高石','確認唯一褻瀆詞，先啟用光明之兆。',
    '無效石後先核對空位。崇高石只補一次，新詞不能再用光明之兆指定移除。')
 }
 return rows
}

export function cutEstimate(action,limit,budget=null){
 const {repeat,p,cost}=action
 if(!Number.isInteger(limit)||limit<1||limit>100||![repeat,p].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||p+repeat>1+1e-9)return null
 if(budget!=null){
  if(!Number.isFinite(budget)||budget<0||!(cost>0))return null
  limit=Math.min(limit,Math.floor((budget+1e-9)/cost))
 }
 let reach=1,steps=0
 for(let i=0;i<limit;i++){steps+=reach;reach*=repeat}
 return {limit,rate:Math.min(1,steps*p),spend:cost==null?null:steps*cost,max:cost==null?null:limit*cost}
}
