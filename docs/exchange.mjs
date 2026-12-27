// 交易站的掛單與交換所實際成交分開處理。這裡不產生掛單、賣家或最高最低價。
const hour=3600000
const sane=n=>Number.isFinite(n)&&n>=.000001&&n<=1e9
const coin=c=>({divine:'D',chaos:'C',exalted:'Ex',chance:'Ch'})[c]
const fmt=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:4})
function clock(n,date=false){
  return new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'2-digit',minute:'2-digit',
    ...(date?{month:'2-digit',day:'2-digit'}:{})}).format(n)
}
export function exchangeBook(msg){
  const prices=new Map()
  for(const row of Array.isArray(msg?.day)?msg.day:[]){
    if(!/^[a-z0-9][a-z0-9_-]{0,109}$/.test(row?.tag||'')||row.tag===row.unit||
      !['exalted','divine'].includes(row.unit)||!sane(row.price)||!Number.isSafeInteger(row.volume)||row.volume<1)continue
    const old=prices.get(row.tag)
    // 交易對的量以計價幣為單位。先折回同一種物品的數量，才比較哪一側較活躍。
    if(!old||row.volume/row.price>old.volume/old.price)prices.set(row.tag,row)
  }
  return {prices,hourly:Array.isArray(msg?.hourly)?msg.hourly:[],readAt:msg?.readAt}
}
export function exchangeQuote(book,tag,now=Date.now()){
  if(!book||!tag)return null
  const pair=tag==='exalted'?'divine':tag
  const recent=book.hourly?.find(r=>['divine','chaos','chance'].includes(r?.coin)&&r.coin===pair&&sane(r.price)&&
    Number.isFinite(r.volume)&&r.volume>0&&Number.isSafeInteger(r.time)&&r.time%hour===0&&now-r.time>=hour&&now-r.time<3*hour)
  if(recent){
    const invert=tag==='exalted',source=tag==='chance'?'chance':'exalted'
    return {tag,unit:invert?'divine':'exalted',price:invert?1/recent.price:recent.price,
      volume:recent.volume,volumeUnit:source,time:recent.time,source,period:'hour'}
  }
  const item=book.prices?.get(tag)
  if(!item||!Number.isSafeInteger(book.readAt)||book.readAt>now+60000||now-book.readAt>hour)return null
  return {...item,volumeUnit:item.unit,time:book.readAt,source:item.unit,period:'day'}
}
export function historyFor(book,tag,now=Date.now()){
  const quote=exchangeQuote(book,tag,now)
  if(quote?.period!=='hour')return []
  const series=book.hourly.find(p=>p?.coin===(tag==='exalted'?'divine':tag))?.history
  if(!Array.isArray(series))return []
  const unique=new Map()
  for(const p of series){
    if(!Number.isSafeInteger(p?.time)||p.time%hour||now-p.time<hour||now-p.time>=169*hour||
      !sane(p.price)||!Number.isFinite(p.volume)||p.volume<=0)continue
    const price=tag==='exalted'?1/p.price:p.price
    const old=unique.get(p.time)
    if(old&&(old.price!==price||old.volume!==p.volume))return []
    unique.set(p.time,{...p,price})
  }
  const points=[...unique.values()].sort((a,b)=>a.time-b.time)
  return points.at(-1)?.time===quote.time?points:[]
}
export function exchangeLabel(deal,qty=1){
  return fmt(deal.price*qty)+' '+coin(deal.unit)
}
export function exchangeNote(deal){
  const when=deal.period==='hour'?clock(deal.time,true)+'–'+clock(deal.time+hour):'近 24 小時 · '+clock(deal.time,true)+' 讀取'
  return when+' · 成交量 '+deal.volume.toLocaleString('zh-TW')+' '+coin(deal.volumeUnit)
}
export function exchangeSource(deal){
  return 'https://poe2db.tw/tw/Economy_'+(['divine','chance'].includes(deal.source)?deal.source:'exalted')
}
