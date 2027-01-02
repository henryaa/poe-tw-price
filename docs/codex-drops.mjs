import {currentUnique,dropKey} from './codex-valuables.mjs'
import {exchangeQuote} from './exchange.mjs'
import {priced} from './market-tools.mjs'
import {refineOrigins} from './codex-origins.mjs'
import {specialOrigins} from './codex-special.mjs'

export const detailedOrigins=data=>refineOrigins(specialOrigins(data))

export const kinds={
 unique:['傳奇','Uniques'],gems:['全部寶石','All gems'],support:['輔助寶石','Support gems'],
 lineage:['族裔輔助','Lineage supports'],skill:['技能寶石','Skill gems'],gem:['其他寶石','Other gems'],uncut:['未切割寶石','Uncut gems'],
 rune:['符文','Runes'],core:['靈魂核心','Soul cores'],augment:['其他鑲嵌物','Other augments'],
 currency:['通貨','Currency'],omen:['預兆','Omens'],other:['其他交換物','Other exchange items'],
 tablet:['碑牌','Tablets'],relic:['聖物','Relics']
}
export const gemKind=k=>['gem','skill','support','uncut'].includes(k)
export const inKind=(i,k)=>!k||(k==='gems'?gemKind(i.category):
 k==='lineage'?i.category==='support'&&i.source?.includes('族裔輔助'):i.category===k)
export function filters(items,english){
 return Object.entries(kinds).filter(([k])=>items.some(i=>inKind(i,k))).map(([k,v])=>[k,v[+!!english]])
}
let icons
export function showIcon(el,i){
 icons??=fetch(new URL('./data/drop-icons.json',import.meta.url)).then(r=>r.json()).then(x=>x.icons).catch(()=>null)
 icons.then(map=>{
  const src=map?.[dropKey(i)]||map?.[i.tw]
  if(!el.isConnected||!/^https:\/\/(?:web\.poecdn\.com\/gen\/image\/[\w%-]+\/[a-f0-9]{10}\/[\w%-]+\.png|cdn\.poe2db\.tw\/image\/Art\/2DItems\/[\w%/-]+\.webp)$/.test(src))return
  const img=document.createElement('img')
  img.className='cxIcon';img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer'
  img.onerror=()=>img.remove();img.src=src
  el.prepend(img)
 })
}
export function withDrops(data,gems,db,market=[]){
 const tags=new Map(market.map(i=>[i.tw,i.tag]))
 const items=data.items.map(i=>{
  if(i.category==='unique')return i
  const category=i.category==='augment'&&/靈魂核心|Soul Core/.test(i.tw+i.en)?'core':
   i.category==='augment'&&/符文|Rune/.test(i.tw+i.en)?'rune':
   i.tw.startsWith('未切割的')?'uncut':i.category
  return {...i,category,marketTag:tags.get(i.tw)}
 })
 items.push(...gems.items.map(i=>{
  if(i.source.endsWith('全域掉落'))return {...i,group:'world'}
  if(i.group==='unverified'&&i.source)return {...i,group:i.source.includes('族裔')?'lineage':'cut'}
  return i
 }))
 const names=new Set(items.map(i=>i.tw))
 for(const {tw,tag} of market){
  if(!names.has(tw))items.push({tw,en:tw,matched:true,category:'other',marketTag:tag,
   base:'',baseEn:'',group:'unverified',source:'',rate:null,mode:'unknown'})
 }
 for(const [tw,[type,tag]] of db?.names||[]){
  if(type!=='交換'||!tag||tag==='sep'||names.has(tw))continue
  items.push({tw,en:tw,matched:true,category:tw.startsWith('未切割的')?'uncut':'other',
   base:'',baseEn:'',group:'unverified',source:'',rate:null,mode:'unknown'})
 }
 return detailedOrigins({...data,items,groups:[...data.groups,{key:'cut',tw:'切割取得',en:'Gemcutting'},
  {key:'lineage',tw:'族裔輔助來源',en:'Lineage sources'}]})
}
// 圖鑑保留多個來源。查價時同一物品只列一次，避免重複發出相同的搜尋。
export function priceCatalog(data,db){
 const map=new Map()
 for(const i of data.items){
  if(currentUnique(i)){map.set(dropKey(i),i);continue}
  if(!i.matched||!i.tw||['unique','tablet','relic'].includes(i.category))continue
  const [type,id]=db?.names.get(i.tw)||[]
  const tag=type==='交換'&&id&&id!=='sep'&&db.currencies.get(id)===i.tw?id:i.marketTag
  if(!tag&&type!=='寶石'&&type!=='底材')continue
  const item={...i,base:'',baseEn:'',tag}
  const key=dropKey(item)
  if(!map.has(key))map.set(key,item)
 }
 return [...map.values()]
}
export function traded(item,book,now=Date.now()){
 if(!item.tag||!book||item.tag==='divine')return null
 const result=priced(book,item.tag,1,'divine',now)
 if(!result)return null
 const {amount,deal}=result
 const fx=deal.unit==='exalted'?exchangeQuote(book,'divine',now)?.period:null
 return {tw:item.tw,base:'',kind:'exchange',median:amount,time:deal.time,checkedAt:now,volume:deal.volume,
  volumeUnit:deal.volumeUnit,via:[deal.period,...(fx?[fx]:[])]}
}
