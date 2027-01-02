import {affixKinds,sameTradeIds} from './affixes.mjs'
import {fields} from './finder.mjs'
import {normalizeRange,setFracture,formatQueryBody} from './analysis.mjs'
import {listingLocks} from './watch-listing.mjs'

function properties(game){
 const map=new Map()
 for(const slot of ['armour.shield','weapon.sceptre','weapon.crossbow'])
  for(const [id,entry] of fields(game,slot))map.set(id,entry)
 return map
}
const typeName=entry=>affixKinds[entry.kind]||entry.kind
export function lockName(row){
 const entry=row.entry
 const label=(entry.label.match(/#/g)||[]).length===1?entry.label.replace('+#','#').replace('#%','').replace('#','').trim()+
   (entry.label.includes('#%')?'（%）':''):entry.label
 return typeName(entry)+' · '+label
}
export function describeLock(row){
 const v=row.value,entry=row.entry
 const option=entry.options?.find(([key])=>String(key)===String(v.option))
 return [lockName(row),option?.[1],v.min!=null?'≥ '+v.min:'',v.max!=null?'≤ '+v.max:''].filter(Boolean).join(' ')
}
const isRange=v=>!v||typeof v==='object'&&Object.keys(v).every(k=>k==='min'||k==='max')
const hasBounds=v=>v?.min!=null||v?.max!=null
const plain=g=>g.type==='and'&&!g.disabled&&!g.value
function equivalent(group,index){
 if(group.disabled||group.type!=='count'||group.value?.min!==1||group.value.max!=null||!group.filters.length)return false
 const ids=group.filters.map(f=>f.id),entry=index.byId.get(ids[0])
 return entry&&sameTradeIds(ids,entry.ids)&&group.filters.every(f=>JSON.stringify(f.value)===JSON.stringify(group.filters[0].value))
}
// 原始群組只記位置，套用時複製。未勾選的條件留在本機卡片，不能進入官網查詢。
export function lockDraft(query,index,item,unlocked=[]){
 const q=formatQueryBody(query).query,props=properties(query.game)
 const rows=[],fixed=[],taken=new Set()
 function add(entry,ids,v,kind,origin){
  if(!entry||!ids?.length)return
  const numeric=!!(entry.numeric||hasBounds(v))&&isRange(v)
  const row={entry,ids,kind,origin,numeric,checked:kind==='saved',value:{...v}}
  rows.push(row)
  for(const id of ids)taken.add(id)
  return row
 }
 for(const [g,group] of q.stats.entries()){
  if(group.disabled||!group.filters?.length)continue
  const combo=equivalent(group,index)
  for(const [j,stat] of group.filters.entries()){
   if(combo&&j)continue
   const ids=combo?group.filters.map(f=>f.id):[stat.id]
   const entry=index.byId.get(stat.id)
   if((plain(group)||combo)&&entry&&!entry.note?.review&&
     (isRange(stat.value)||entry.options?.some(([key])=>String(key)===String(stat.value?.option)))){
    add(entry,ids,stat.value,'saved',{g,j,combo})
   }else{
    ids.forEach(id=>taken.add(id))
    fixed.push((entry?.label||stat.id)+' · '+group.type)
   }
  }
 }
 for(const entry of props.values()){
  const v=q.filters[entry.group]?.filters?.[entry.key]
  if(hasBounds(v)&&isRange(v))add(entry,[entry.id],v,'saved',{property:true})
 }
 for(const saved of unlocked){
  const ids=saved?.ids
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>taken.has(id)))continue
  const entry=props.get(ids[0])||index.byId.get(ids[0])
  if(!entry||entry.note?.review||!ids.every(id=>entry.ids.includes(id))||
    ids.length>1&&!sameTradeIds(ids,entry.ids))continue
  const v=saved.value
  if(!v||typeof v!=='object'||!Object.keys(v).every(k=>['min','max','option'].includes(k)))continue
  add(entry,ids,v,'optional')
 }
 const offers=listingLocks(item,index)
 let skipped=offers.skipped
 for(const mod of offers.rows){
  const entry=index.byId.get(mod.id)
  if(!entry||entry.note?.review){skipped++;continue}
  const existing=rows.find(r=>r.ids.includes(mod.id))
  if(existing){existing.listed=mod.min??true;continue}
  if(taken.has(mod.id)){skipped++;continue}
  const row=add(entry,[mod.id],mod.min==null?{}:{min:mod.min},'listing')
  row.listed=mod.min??true
 }
 function pick(entries){
  for(const entry of entries){
   if(entry.note?.review)continue
   const row=rows.find(r=>r.ids.some(id=>entry.ids.includes(id)))
   if(row){row.checked=true;continue}
   if(entry.ids.some(id=>taken.has(id)))throw Error('這條詞綴已在原查詢的特殊條件組內。')
   add(entry,entry.ids,entry.options?{option:entry.options[0][0]}:{},'added').checked=true
  }
 }
 return {rows,fixed,skipped,pick}
}

function checkedValue(row){
 const {entry,value:v}=row
 if(entry.options){
  const opt=entry.options.find(([key])=>String(key)===String(v.option))
  if(!opt)throw Error('請確認詞綴選項。')
  return {option:opt[0]}
 }
 if(!row.numeric)return {}
 const value=normalizeRange(v.min,v.max)
 if(entry.kind==='property'){
  if(!hasBounds(value))throw Error('請填下限或上限，或取消勾選。')
  if(Object.values(value).some(n=>n<0||n>entry.max||entry.integer&&!Number.isInteger(n)))throw Error('請填 0 到 '+entry.max+' 的'+(entry.integer?'整數':'數值')+'。')
 }
 return value
}
export function applyLocks(query,draft){
 const body=formatQueryBody(query),q=body.query,remove=new Set(),extras=[],unlocked=[]
 for(const row of draft.rows){
  const {entry,ids,origin,checked}=row
  if(!checked&&row.kind==='listing')continue
  let value
  try{value=checkedValue(row)}catch(e){
   if(checked)throw Error('「'+entry.label+'」'+e.message)
   value={}
  }
  if(!checked)unlocked.push({ids:[...ids],value})
  if(entry.kind==='property'){
   const group=q.filters[entry.group]
   if(!checked){
    if(group?.filters){delete group.filters[entry.key];if(!Object.keys(group.filters).length)delete q.filters[entry.group]}
   }else (q.filters[entry.group]??={filters:{}}).filters[entry.key]=value
  }else if(origin){
   const group=q.stats[origin.g]
   if(!group||!ids.every((id,n)=>group.filters[origin.j+n]?.id===id))throw Error('不同底材的詞綴條件不一致，請分開追價。')
   if(!checked)remove.add(origin.combo?group:group.filters[origin.j])
   else if(row.edited){
    for(const f of origin.combo?group.filters:[group.filters[origin.j]]){
     f.value={...f.value,...value}
     for(const k of ['min','max'])if(value[k]==null)delete f.value[k]
    }
   }
  }else if(checked)extras.push({ids,value})
 }
 q.stats=q.stats.filter(g=>!remove.has(g))
 for(const g of q.stats)if(g.filters)g.filters=g.filters.filter(f=>!remove.has(f))
 for(const {ids,value} of extras){
  const filters=ids.map(id=>({id,value}))
  if(ids.length>1)q.stats.push({type:'count',value:{min:1},filters})
  else{
   let group=q.stats.find(plain)
   if(!group){group={type:'and',filters:[]};q.stats.unshift(group)}
   group.filters.push(...filters)
  }
 }
 if(q.filters.misc_filters?.filters?.fractured_item?.option==='false')setFracture(q,'false')
 const selected=draft.rows.filter(r=>r.checked)
 return {query:{...query,body},unlocked,selected}
}
