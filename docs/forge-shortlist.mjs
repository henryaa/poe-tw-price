// 《衡選》一批只處理同一台服查詢的分頁。不可把不同查詢的匿名編號合併。
// 來源：desktop/Trade.cs Query.Seller、forge-compare.mjs compareOne、core.mjs summarize。
import {summarize} from './core.mjs'

const money=n=>Number.isFinite(n)&&n>=0
const seller=n=>Number.isSafeInteger(n)&&n>=0
const count=n=>Number.isSafeInteger(n)&&n>=0
const probability=n=>money(n)&&n<=1

// matched 和 missing 是實物進度。模擬全勝、確定補救、單次命中率都不代表成品。
// blocked 是未能繼續的試算輪數，僅由呼叫端另核實的 hardBlocked 判定硬卡位。
function category(r){
 if(r.hardBlocked)return 'blocked'
 if(!Array.isArray(r.missing)||!count(r.matched))return 'uncertain'
 // compareOne 在未辨識、條件衝突或超預算時也可能回傳空缺詞表，須有實物確認。
 if(!r.missing.length)return r.matched>0&&r.first==='已達標'&&!r.direct&&!r.repairOnly?'ready':'uncertain'
 if(r.repairOnly||r.repairs?.length||r.first&&r.first!=='已達標')return 'craft'
 return 'uncertain'
}

function order(key){
 const valid=key==='matched'?count:key==='rate'?probability:money
 const direction=key==='matched'||key==='rate'?-1:1
 return (a,b)=>{
  const x=a[key],y=b[key]
  if(!valid(x))return valid(y)?1:0
  if(!valid(y))return -1
  return direction*(x-y)
 }
}

// counts 是整批分類數，不隨篩選收縮。rank 保留 compareStarts 的優先序，
// 其他排序同分也保留此序。每賣家一件是在篩選、排序之後取第一件。
export function shortlist(rows,options={}){
 const {filter='all',sort='rank',maxPrice=null,budget=null,withinBudget=false,
  onePerSeller=false,minMatched=0}=options
 const counts={all:rows.length,ready:0,craft:0,blocked:0,uncertain:0}
 const missingBudget=withinBudget&&!money(budget)
 let picks=rows.filter(r=>{
  const kind=category(r)
  counts[kind]++
  if(filter!=='all'&&kind!==filter)return false
  if(minMatched>0&&(!count(r.matched)||r.matched<minMatched))return false
  if(maxPrice!=null&&(!money(maxPrice)||!money(r.price)||r.price>maxPrice))return false
  if(withinBudget&&(missingBudget||!money(r.price)||!money(r.total)||r.total<r.price||r.total>budget))return false
  return true
 })
 if(['price','total','matched','rate'].includes(sort))picks.sort(order(sort))
 if(onePerSeller){
  const seen=new Set()
  picks=picks.filter(r=>{
   if(!seller(r.seller))return true
   if(seen.has(r.seller))return false
   seen.add(r.seller)
   return true
  })
 }
 const parts=['本批 '+counts.all+' 件','顯示 '+picks.length+' 件']
 if(missingBudget)parts.push('請先填寫含底總預算')
 else if(withinBudget)parts.push('只列含底總額可估且不超過 '+budget+' Ex 的裝備')
 if(onePerSeller)parts.push('同賣家取排序最前一件'+(picks.some(r=>!seller(r.seller))?'，未知賣家分列':''))
 return {rows:picks,counts,summary:parts.join('，')+'。'}
}

// 只用已達標實物的正數掛價。沿用主查詢「每位賣家取最低單價，再算中位數」。
// 賣家不明時無從跨頁去重，故不計入樣本。不可用估算完成價 total 代替底價。
export function marketReference(rows){
 const asks=rows.filter(r=>category(r)==='ready'&&seller(r.seller)&&money(r.price)&&r.price>0)
  .map(r=>({seller:r.seller,amount:r.price,units:1,currency:'exalted'}))
 const group=summarize(asks)[0]
 return group?{count:group.listings.length,min:group.min,median:group.median}:null
}
