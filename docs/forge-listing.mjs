// 台服 Trade.Details 的一個顯示列可能含數個來源，同一複合詞也可能分散到多列。
// 對整件裝備做精確覆蓋，要求每個來源只使用一次，每個複合詞的全部效果都能核對。
import {forgePool,forgeBases} from './forge-pool.mjs'
import {forgeSpecial,forgeVeiled} from './forge-special.mjs'
import {seasonMods} from './forge-season.mjs'
import {allowed} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'

const domains={一般:'explicit',破裂:'fractured',褻瀆:'desecrated',工藝:'crafted',固定:'implicit',合計:'pseudo',附魔:'enchant',增幅:'rune'}
const inactive=new Set(['implicit','pseudo','enchant','rune'])
const active=new Set(['explicit','fractured','desecrated','crafted'])
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
 .replace(/點(?=力量|智慧|敏捷)/g,'').replace(/找到的(?=物品稀有度)|\(部分\)/g,'')
 .replace(/魔力上限/g,'最大魔力').replace(/生命上限/g,'最大生命')
const num=v=>/^[+-]?\d+(?:\.\d+)?$/.test(String(v))?Number(v):NaN
const stat=s=>String(s||'').match(/(?:^|\.)stat_(\d+(?:\|\d+)?)$/)?.[1]
// 血鍛表的兩個早期缺碼在台服 poe2.json 的 season.added 有明確破裂代碼。
const bloodIds={ConquerorsBodyArmourImmuneToCorruptedBlood1:'1658498488',ConquerorsBootsImmuneToFreeze1:'876831634'}
const eq=(x,y)=>Math.abs(x-y)<1e-7
const poolIndex=new WeakMap()
function baseInfo(data,base,actual){
 if(!poolIndex.has(data)){
  const map=new Map()
  for(const [en,[tw,,type]] of Object.entries(data.bases)){
   const label=tw+'（'+en+'）'
   map.set(en,{en,tw,type})
   map.set(label,{en,tw,type})
   if(!map.has(tw))map.set(tw,{en,tw,type})
  }
  poolIndex.set(data,{map,valid:new Set(forgeBases(data))})
 }
 const {map,valid}=poolIndex.get(data),info=map.get(base)
 if(!info||!valid.has(base)||!actual.length||actual.some(v=>v!==base&&v!==info.en))
  throw Error('掛單底材與選定底材不符或無法唯一確認。')
 return info
}

function parseLine(text){
 const values=[],ranges=[]
 const pattern=norm(text).replace(/\((?:破裂|已破裂|褻瀆|工藝|fractured|desecrated|crafted)\)$/,'')
 .replace(/([+-]?\d+(?:\.\d+)?)(?:\(([+-]?\d+(?:\.\d+)?)[-~–—至]([+-]?\d+(?:\.\d+)?)\))?/g,(_,v,lo,hi)=>{
  values.push(+v)
  ranges.push(lo===undefined?null:[+lo,+hi])
  return '#'
 })
 return {pattern,values,ranges}
}

function patterns(part){
 const found=new Map()
 for(const alias of new Set([part.label,...part.aliases||[],part.en])){
  if(!alias)continue
  const bounds=[]
  let roll=0
  const key=norm(alias).replace(/\+?#|[+-]?\d+(?:\.\d+)?/g,n=>{
   bounds.push(n.endsWith('#')?part.bounds[roll++]:[+n,+n])
   return '#'
  })
  if(roll===part.bounds.length&&bounds.every(Boolean))found.set(key,bounds)
 }
 return found
}

function lineSlots(row){
 const ranks=row.tier?String(row.tier).toUpperCase().split('/'):[],info=row.details||[]
 if(!Array.isArray(info)||info.length>6||ranks.length>6||
  info.length&&ranks.length&&info.length!==ranks.length)return null
 const slots=[]
 for(let i=0;i<Math.max(info.length,ranks.length,1);i++){
  if(info.length&&(!info[i]||typeof info[i]!=='object'))return null
  const d=info[i]||{},tier=String(d.tier||ranks[i]||'').toUpperCase()
  if(tier&&(!/^[PS]\d{1,2}$/.test(tier)||ranks[i]&&ranks[i]!==tier))return null
  const level=Number(d.level||0)
  if(!Number.isInteger(level)||level<0||level>100)return null
  const magnitudes=d.magnitudes||[]
  if(!Array.isArray(magnitudes)||magnitudes.length>6)return null
  const bounds=magnitudes.map(v=>[num(v?.min),num(v?.max)])
  if(bounds.some(([a,b])=>!Number.isFinite(a)||!Number.isFinite(b)))return null
  slots.push({tier,level,name:String(d.name||'').trim(),bounds})
 }
 return slots
}

function observations(mods,unknown,library){
 const observations=[]
 for(const raw of mods){
  const text=typeof raw?.text==='string'?raw.text.trim():''
  const domain=Object.hasOwn(domains,raw?.label)?domains[raw.label]:raw?.label
  const src=raw?.source||domain
  if(!text||text.length>=400||domain&&src!==domain||
     /(?:額外|上限|最多).{0,10}(?:前綴|後綴)|(?:前綴|後綴).{0,10}上限|未揭露|熔爐標記|鮮血標記|深淵領主印記|forgemark|bloodmark|unrevealed/i.test(text)){
   unknown.push(text||'缺少掛單詞綴文字')
   continue
  }
  if(inactive.has(src))continue
  const slots=lineSlots(raw),hash=stat(raw.hash)
  const hashSource=String(raw.hash||'').match(/^(?:stat\.)?([a-z]+)\.stat_/)?.[1]
  if(!active.has(src)||!slots||raw.hash&&!hash||hashSource&&src!==hashSource){unknown.push(text);continue}
  const suffix=norm(text).match(/\((破裂|已破裂|褻瀆|工藝|fractured|desecrated|crafted)\)$/)?.[1]
  if(suffix&&src!==(suffix==='已破裂'?'fractured':domains[suffix]||suffix)){unknown.push(text);continue}
  // 有些單一效果會自動折行（如血鍛的鮮血地面），仍須整段對上詞庫。
  const wrapped=text.includes('\n')&&slots.length===1&&library(src).some(m=>
   m.parts.length===1&&patterns(m.parts[0]).has(parseLine(text).pattern))
  const lines=wrapped
   ?[text]:text.split(/\r?\n|\s*／\s*/).map(s=>s.trim()).filter(Boolean)
  if(!lines.length||lines.length>3||lines.length>1&&slots.length>1){unknown.push(text);continue}
  for(const line of lines){
   observations.push({src,text:line,...parseLine(line),hash,slots})
  }
 }
 return observations
}

function accepts(slot,mod,part){
 if(slot.tier&&slot.tier!==mod.side+mod.tier||slot.level&&slot.level!==mod.level)return false
 if(!slot.bounds.length)return true
 // 某些固定效果另帶布林開關，交易站以 1 表示已啟用。
 if(!part.bounds.length)return slot.bounds.length===1&&slot.bounds[0].every(n=>n===1)
 return slot.bounds.length===part.bounds.length&&slot.bounds.every(([a,b],i)=>{
  const [lo,hi]=part.bounds[i]
  return eq(a,lo)&&eq(b,hi)||/減少/.test(part.label)&&(eq(-b,lo)&&eq(-a,hi)||eq(-a,lo)&&eq(-b,hi))
 })
}

function catalog(data,special,base,level,type,source){
 const natural=forgePool(data,base,level),rows=natural.slice()
 if(source==='desecrated')return rows.concat(forgeVeiled(special,base,level))
 if(source!=='crafted')rows.push(...forgePool(data,base,level,true))
 if(source==='fractured')rows.push(...seasonMods(type,level,base).filter(m=>m.bloodforged))
 if(source==='crafted'||source==='explicit'){
  const seen=new Set(rows.map(m=>m.id))
  for(const mod of forgeSpecial(special,base,level)){
   if(!seen.has(mod.id))rows.push(mod)
  }
  if(source==='crafted')rows.push(...seasonMods(type,level,base).filter(m=>m.seasonEssence))
 }
 return rows
}

function reconstruct(lines,library,cap,catalyst){
 const slots=[],patternsBySource=new Map()
 for(const line of lines){
  if(!patternsBySource.has(line.src))patternsBySource.set(line.src,new Map())
  const map=patternsBySource.get(line.src)
  if(!map.has(line.pattern))map.set(line.pattern,[])
  line.targets=line.slots.map(hint=>{
   const target={hint,line,index:slots.length,options:[]}
   slots.push(target)
   map.get(line.pattern).push(target)
   return target
  })
 }
 if(!slots.length||slots.length>18)return null
 let budget=30000,solution,signature,ambiguous=false
 // 將同一詞綴的多個效果綁成不可拆開的候選。分開顯示的複合詞須同名。
 for(const [source,map] of patternsBySource){
  for(const mod of library(source)){
   const options=[]
   for(const part of mod.parts){
    const matches=[]
    for(const [key,bounds] of patterns(part)){
     for(const target of map.get(key)||[]){
      const {line,hint}=target
      const code=stat(part.tradeId)??(mod.bloodforged?bloodIds[mod.id]:undefined)
      if(line.hash&&line.hash!==code||!accepts(hint,mod,part))continue
      if(catalyst&&!hint.tier)continue
      if(line.slots.length===1&&!inRange(line,bounds))continue
      matches.push({target,bounds})
     }
    }
    if(!matches.length)break
    options.push(matches)
   }
   if(options.length!==mod.parts.length)continue
   const combine=(i,edits,name)=>{
    if(--budget<0)return
    if(i===options.length){
     const proposal={mod,source,edits}
     for(const {target} of edits)target.options.push(proposal)
     return
    }
    for(const edit of options[i]){
     const {target:{hint,line}}=edit
     if(name&&hint.name&&name!==hint.name||edits.some(x=>x.target.line===line))continue
     combine(i+1,[...edits,edit],name||hint.name)
    }
   }
   combine(0,[],'')
  }
 }
 function inRange(line,bounds){
  return bounds.length===line.values.length&&bounds.every(([lo,hi],i)=>{
   const n=line.values[i],interval=line.ranges[i]
   return lo-1e-7<=n&&n<=hi+1e-7&&(!interval||eq(interval[0],lo)&&eq(interval[1],hi))
  })
 }
 const assigned=Array(slots.length).fill(null)
 const complete=line=>{
  const parts=line.targets.map(t=>assigned[t.index])
  if(parts.some(p=>!p))return true
  if(parts.length===1)return true
  if(!line.values.length)return false
  const total=parts[0].map((_,i)=>[0,1].map(k=>parts.reduce((n,bounds)=>n+bounds[i][k],0)))
  return inRange(line,total)
 }
 // 同一階級重複出現時，交換它們在合計列中的順序不算另一種還原結果。
 const order=slots.slice().sort((a,b)=>a.options.length-b.options.length)
 function visit(selected){
  if(ambiguous||--budget<0)return
  const target=order.find(t=>!assigned[t.index])
  if(!target){
   const key=selected.map(x=>x.source+':'+x.mod.id+':'+x.edits.map(e=>e.target.line.text).join('/')).sort().join('|')
   if(signature&&signature!==key)ambiguous=true
   else {solution=selected;signature=key}
   return
  }
  for(const x of target.options){
   if(ambiguous||budget<0)return
   if(x.edits.some(e=>assigned[e.target.index]))continue
   const current=selected.map(t=>t.mod)
   if(!allowed(current,x.mod,cap)||current.some(m=>m.blocks?.some(k=>x.mod.grants?.includes(k))))continue
   if(x.source==='desecrated'&&selected.some(m=>m.source==='desecrated'))continue
   for(const e of x.edits)assigned[e.target.index]=e.bounds
   if(x.edits.every(e=>complete(e.target.line)))visit([...selected,x])
   for(const e of x.edits)assigned[e.target.index]=null
  }
 }
 visit([])
 if(!solution||ambiguous||budget<0)return null
 const first=x=>Math.min(...x.edits.map(e=>e.target.index))
 return solution.sort((a,b)=>first(a)-first(b)).map(({mod,source,edits})=>{
  const merged=edits.some(e=>e.target.line.slots.length>1)
  const actual=merged?'合計拆分 · '+mod.text:edits.map(e=>e.target.line.text).join(' ／ ')
  return {...mod,actual,merged,fracture:source==='fractured',desecrated:source==='desecrated',
   crafted:source==='crafted',lock:!!(mod.season||mod.genesis||source==='fractured')}
 })
}

export function listingState(item,data,special,base){
 if(!item||!['rare','稀有'].includes(String(item.rarity).toLowerCase()))throw Error('僅支援已鑑定的稀有裝備。')
 const info=baseInfo(data,base,[item.base,item.baseType].filter(Boolean).map(s=>String(s).trim()))
 const level=Number(item.ilvl)
 if(!/^[1-9]\d{0,2}$/.test(String(item.ilvl))||!Number.isInteger(level)||level>100)throw Error('缺少正確物品等級。')
 const flags=item.flags??[]
 if(!Array.isArray(flags)||flags.some(f=>!['破裂','已分裂','Fractured','Split'].includes(f))||
    item.identified===false||['corrupted','doubleCorrupted','mirrored','duplicated','sanctified','unidentified','forgemarked'].some(k=>item[k]))
  throw Error('掛單有未鑑定、汙染、鏡像、聖化、待重鑄或未支援的狀態。')
 if(!Array.isArray(item.mods)||!item.mods.length||item.mods.length>60)throw Error('掛單沒有可核對的完整詞綴。')
 const qualityText=Array.isArray(item.properties)?item.properties.filter(s=>/^(?:品質|Quality|催化劑)/i.test(s)).join(' ／ '):''
 const catalyst=/催化劑|catalyst|(?:品質|quality)\s*[（(]/i.test(qualityText)&&/[1-9]\d*%/.test(qualityText)
 const bySource=new Map(),unknown=[]
 function library(src){
  if(!bySource.has(src))bySource.set(src,catalog(data,special,base,level,info.type,src))
  return bySource.get(src)
 }
 const lines=observations(item.mods,unknown,library)
 const read=reconstruct(lines,library,craftLimits(base),catalyst)
 if(!read)unknown.push(...lines.map(x=>x.text))
 const mods=read||[]
 if(!mods.length&&!unknown.length)unknown.push('未讀到可核對的前後綴')
 if(flags.some(f=>f==='破裂'||f==='Fractured')&&!mods.some(m=>m.fracture))unknown.push('缺少對應的破裂詞')
 return {base,level,rarity:'rare',type:info.type,mods,unknown,qualityText,
  block:unknown.length?'掛單詞綴不完整或無法唯一還原，請核對 '+unknown.join('、'):''}
}
