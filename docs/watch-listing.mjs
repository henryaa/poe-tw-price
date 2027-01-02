import {affixKinds} from './affixes.mjs'

// 限掛單明細中的實際機制。合計、未知來源與選項型條件不能靠文字猜測。
const domains=new Set(['explicit','implicit','fractured','crafted','rune','desecrated','enchant','scourge','veiled','crucible'])
const labels=new Map([...domains].map(k=>[affixKinds[k],k]))
const cache=new WeakMap()
const compact=s=>s.normalize('NFKC').replace(/−/g,'-').replace(/\s+/g,'').replaceAll('物裡','物理')

function templates(index){
 if(cache.has(index))return cache.get(index)
 const map=new Map()
 for(const entry of new Set(index.byId.values())){
  if(!domains.has(entry.kind)||entry.options||entry.noChinese)continue
  // affixIndex 顯示用標籤會省略開頭的 #，並把開頭的 #% 改放在末尾。
  let key=compact(entry.label.replace(/〔[^〕]+〕$/,''))
  if(entry.numeric&&!key.includes('#'))key=key.endsWith('(%)')?'#%'+key.slice(0,-3):'#'+key
  if(entry.numeric&&(key.split('#').length!==2||key.includes('-#')))continue
  key=key.replace('+#','#')
  // 掛單通常省略「部分」。保留兩種候選，只有明確代碼或唯一標籤才能區分。
  for(const text of new Set([key,key.replace(/\(部分\)$/,'')])){
   const name=entry.kind+':'+text
   if(!map.has(name))map.set(name,[])
   map.get(name).push(entry)
  }
 }
 cache.set(index,map)
 return map
}

function match(mod,index,patterns){
 if(typeof mod?.text!=='string'||!mod.text.trim()||mod.text.length>=400)return
 const raw=mod.text.normalize('NFKC')
 if(/[#\r\n]|\d\s+\d/.test(raw))return
 const label=labels.get(mod.label)
 if(mod.label&&!label||mod.source&&(!domains.has(mod.source)||label&&label!==mod.source))return
 let kind=mod.source||label,id
 if(mod.hash!=null&&mod.hash!==''){
  if(typeof mod.hash!=='string')return
  // 僅接受當代索引收錄的完整代碼。若只給 stat_ 尾碼，必須另有機制。
  id=/^stat_\d+$/.test(mod.hash)&&kind?kind+'.'+mod.hash:mod.hash.replace(/^stat\./,'')
  const known=index.byId.get(id)
  if(!known||kind&&kind!==known.kind)return
  kind=known.kind
 }
 if(!domains.has(kind))return
 const text=compact(raw),hits=[]
 function check(pattern,min){
  for(const entry of patterns.get(kind+':'+pattern)||[]){
   if(entry.numeric!==(min!==undefined)||id&&index.byId.get(id)!==entry)continue
   hits.push({entry,min})
  }
 }
 check(text)
 // 逐個嘗試唯一的可變數值。固定常數必須原樣匹配，不平均點傷或拆解合併詞。
 for(const m of text.matchAll(/[+-]?\d+(?:\.\d+)?/g)){
  const n=Number(m[0])
  if(Math.abs(n)>9999999)continue
  check(text.slice(0,m.index)+'#'+text.slice(m.index+m[0].length),n)
 }
 if(hits.length!==1)return
 const {entry,min}=hits[0]
 if(!id&&(entry.ambiguous||entry.mark||entry.ids?.length>1))return
 return {id:id||entry.id,label:affixKinds[kind]+' · '+entry.label,numeric:entry.numeric,...(entry.numeric?{min}:{})}
}

export function listingLocks(item,index){
 const mods=Array.isArray(item?.mods)?item.mods:[]
 if(!mods.length||!index?.byId||item.unid||item.unidentified||item.identified!=null&&item.identified!==true||
    item.flags!=null&&(!Array.isArray(item.flags)||item.flags.some(f=>typeof f!=='string'||/未鑑定|unidentified/i.test(f))))
  return {rows:[],skipped:mods.length}
 const patterns=templates(index),unique=new Map()
 for(const mod of mods){
  const row=match(mod,index,patterns)
  if(!row)continue
  // 同一代碼重複出現時不合計，也不擅選較高或較低的那筆。
  const key=index.byId.get(row.id).id
  if(!unique.has(key))unique.set(key,row)
  else if(unique.get(key)?.min!==row.min||unique.get(key)?.id!==row.id)unique.set(key,null)
 }
 const rows=[...unique.values()].filter(Boolean)
 return {rows,skipped:mods.length-rows.length}
}
