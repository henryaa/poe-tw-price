import {request} from './core.mjs'
import {unitRate} from './market-tools.mjs'
import {forgePool,weightScenario} from './forge-pool.mjs'
import {fits,satisfied} from './forge-engine.mjs'
import {listingState} from './forge-listing.mjs'
import {rescueRoutes} from './forge-rescue.mjs'

export const scoutMaterials=['神聖石','混沌石','高階混沌石','完美混沌石','高階崇高石','完美崇高石','無效石',
 '削切之兆','光明之兆','虛空熔劑','冰寒熔劑','烈火熔劑','碎雷熔劑',
 ...['左旋','右旋'].flatMap(dir=>['提升','廢止','抺除','結晶'].map(t=>dir+t+'之兆'))]
export function searchFields(goals,trade){
 const byId=new Map(),omitted=[]
 for(const [index,g] of goals.entries()){
  const id=g.tradeId
  if(!id||!Object.hasOwn(trade?.atlas?.entries||{},id)||trade.atlas.notes?.[id]?.review||
    g.veiled||g.mark||g.legacy||g.forgemark||g.parts?.length!==1||!Number.isFinite(g.min)||g.min<=0||!/^((explicit|fractured)\.stat_\d+)$/.test(id)){
   omitted.push(g.text);continue
  }
  // 同碼前後綴在交易站會合計。寬搜僅要求其中一條的下限，實際階級由本機重新核對。
  if(!byId.has(id))byId.set(id,{id,min:g.min,goals:[]})
  const field=byId.get(id)
  field.min=Math.min(field.min,g.min)
  field.goals.push(index)
 }
 return {fields:[...byId.values()],omitted}
}
export function scoutQuery(s,league,trade,{required=[],minimum,level}={}){
 if(!s.goals.length)throw Error('請先設定目標詞。')
 const {fields,omitted}=searchFields(s.goals,trade)
 const floor=Math.max(1,...s.goals.map(g=>g.level||1))
 const ilvl=level??floor
 if(!Number.isInteger(ilvl)||ilvl<floor||ilvl>100)throw Error('物等下限須介於 '+floor+' 至 100。')
 const job=request({base:s.base.replace(/（[^）]+）$/,''),rare:true},2,league,{status:'available',corrupted:'false',ilvl})
 const q=job.body.query
 q.filters.type_filters.filters.rarity.option='rare'
 const must=[],rest=[]
 for(const f of fields)(required.includes(f.id)?must:rest).push({id:f.id,value:{min:f.min}})
 const min=minimum??Math.max(0,fields.length-1)
 if(!Number.isInteger(min)||min<0||min>fields.length||required.some(id=>!fields.some(f=>f.id===id)))throw Error('查詢條件已變更，請重選。')
 q.stats[0].filters=must
 const n=Math.max(0,min-must.length)
 if(n===rest.length)q.stats[0].filters.push(...rest)
 else if(n)q.stats.push({type:'count',value:{min:n},filters:rest})
 return {job,fields,omitted,floor,ilvl}
}
export function scoutPrice(row,book,prices){
 if(row.units!==1||!Number.isFinite(row.amount)||row.amount<=0||!['exalted','divine','chaos','chance'].includes(row.currency))return null
 const manual=prices?.[({divine:'神聖石',chaos:'混沌石',chance:'機會石'})[row.currency]]
 const rate=Number.isFinite(manual)&&manual>0?manual:unitRate(book,row.currency,'exalted')
 return rate&&Number.isFinite(rate*row.amount)?rate*row.amount:null
}
export function scoutCandidates(s,scope,data,special,prices,trade,filters,start=0){
 const candidates=[],review=[]
 const fields=searchFields(s.goals,trade).fields
 const required=fields.filter(f=>filters.required.includes(f.id))
 for(let id=start;id<scope.rows.length;id++){
  const row=scope.rows[id]
  const price=scoutPrice(row,scope.book,s.prices)
  const item=row.item
  try{
   const next=listingState(item,data,special,s.base)
   if(next.block)throw Error(next.block)
   if(next.unknown?.length)throw Error('需核對 '+next.unknown.join('、'))
   if(next.level<filters.level||next.base!==s.base||next.rarity!=='rare')throw Error('底材、稀有度或物等不符。')
   if(required.some(f=>!f.goals.some(i=>next.mods.some(m=>fits(m,s.goals[i])))))throw Error('交易站數值相符，但本機核對後缺少必備階級。')
   const pool=weightScenario(forgePool(data,s.base,next.level),s.weights,s.equal).rows
   if(!pool.length||pool.some(m=>!(m.weight>0)))throw Error('此底材的普通權重未補齊。')
   const state={...next,equal:!!s.equal,goals:s.goals,mods:next.mods.map(m=>s.goals.some(g=>fits(m,g))?{...m,lock:true}:m)}
   const extras=rescueRoutes(state,pool,prices)
   candidates.push({id,price,state,pool,extras,matched:satisfied(state.mods,state.goals).length})
  }catch(error){review.push({id,price,reason:error.message||'裝備資料不完整。'})}
 }
 return {candidates,review}
}
