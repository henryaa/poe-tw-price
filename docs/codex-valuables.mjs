// 台服查價以繁中名稱與底材配對，不合併異底、異聯盟或符煉版。
import {request} from './core.mjs'
import {unitRate} from './market-tools.mjs'
import {exchangeQuote} from './exchange.mjs'
export const dropKey=i=>i.tw+'\t'+i.base
const retired=new Set(['雷霆步伐\t鑲釘長靴','敬重絲綢\t啟蒙長袍','Caged Mammoth\t泰坦長手套','Gatecrasher\t堅固十字弓','Echo of Kalandra\tPrimordial Blade'])
export function expandDrops(data,patch){
 const others=data.items.filter(i=>i.category!=='unique')
 const unique=new Map([...data.items.filter(i=>i.category==='unique'),...patch.items].map(i=>[dropKey(i),i]))
 for(const k of retired)unique.delete(k)
 return {...data,items:[...unique.values(),...others],groups:[...data.groups,{key:'unverified',tw:'來源待查',en:'Unconfirmed',entry:''}]}
}
export const currentUnique=i=>i.category==='unique'&&i.matched&&!i.source.includes('台服交易站僅列舊版')
export function priceJob(i,league){
 if(i.matched&&i.tw&&i.category!=='unique'){
  if(i.tag)return request({bulk:true,tag:i.tag},2,league,{currency:i.tag==='divine'?'exalted':'divine'})
  return request({base:i.tw},2,league,{status:'available',corrupted:'false'})
 }
 if(!currentUnique(i)||!league||!i.tw||!i.base)throw Error('請先確認台服聯盟與傳奇底材。')
 const job=request({unique:true,name:i.tw,base:i.base},2,league,{status:'available',corrupted:'false'})
 job.body.query.filters.misc_filters.filters.identified={option:'true'}
 return job
}
export function quoteUnique(item,rows,book,now=Date.now()){
 if(!Array.isArray(rows))throw Error('交易站回覆不完整。')
 // 舊版查價只傳名稱與底材。新增類別後仍須逐筆核對這些傳奇的稀有度與底材。
 const isUnique=item.category==='unique'||(!item.category&&!!item.base)
 const sellers=new Map(),via=new Set()
 let mixed=false,skipped=0,converted=false
 for(const r of rows.slice(0,10)){
  const it=r?.item
  const unique=['unique','傳奇'].includes(String(it?.rarity).toLowerCase())
  const match=item.tag?r.currency===(item.tag==='divine'?'exalted':'divine')&&r.stock>0:
   it&&!it.flags?.some(f=>/未鑑定|汙染|污染/.test(f))&&
    (isUnique?unique&&it.name===item.tw&&(it.base||it.baseType)===item.base:
     !unique&&(it.base===item.tw||it.baseType===item.tw))
  if(!match||!Number.isSafeInteger(r.seller)||r.seller<0||!Number.isFinite(r.amount)||r.amount<=0||
   !(item.tag?Number.isFinite(r.units)&&r.units>0:r.units===1)){skipped++;continue}
  const quote=r.currency!=='divine'&&book&&exchangeQuote(book,r.currency,now)
  const rate=r.currency==='divine'?1:quote?.unit==='divine'?quote.price:book&&unitRate(book,r.currency,'divine',now)
  if(!rate||!Number.isFinite(rate*r.amount)){mixed=true;continue}
  if(r.currency!=='divine'){
   converted=true
   if(quote)via.add(quote.period)
   if(quote?.unit==='exalted')via.add(exchangeQuote(book,'divine',now)?.period)
  }
  sellers.set(r.seller,Math.min(sellers.get(r.seller)??Infinity,rate*r.amount/r.units))
 }
 const prices=[...sellers.values()].sort((a,b)=>a-b),n=prices.length
 return {tw:item.tw,base:item.base,time:now,sellers:n,low:prices[0]??null,
  median:n?(prices[Math.floor((n-1)/2)]+prices[Math.floor(n/2)])/2:null,mixed,converted,skipped,
  ...(converted?{via:[...via].filter(Boolean)}:{})}
}
export function priceState(q,threshold=10){
 if(q?.kind==='exchange'){
  if(!Number.isFinite(q.time)||!Number.isFinite(q.median)||q.median<=0||!Number.isFinite(q.volume)||q.volume<=0)return 'unknown'
  return q.median>threshold?'high':'below'
 }
 if(!q||!Number.isFinite(q.median)||!Number.isFinite(q.low)||q.low<=0||q.median<q.low||
    !Number.isSafeInteger(q.sellers)||q.sellers<1||!Number.isFinite(q.time))return 'unknown'
 if(q.mixed||q.sellers<3)return q.median>threshold?'candidate':'unknown'
 return q.median>threshold?'high':'below'
}
export function priceIndex(league,...sources){
 const map=new Map()
 for(const source of sources){
  if(source?.league!==league||source.realm!=='tw'||source.game!==2||!Array.isArray(source.rows))continue
  for(const q of source.rows){
   if(!q?.tw||typeof q.base!=='string'||!Number.isFinite(q.time))continue
   const key=dropKey(q)
   const prev=map.get(key)
   if(!prev||(prev.checkedAt??prev.time)<(q.checkedAt??q.time))map.set(key,q)
  }
 }
 return map
}
