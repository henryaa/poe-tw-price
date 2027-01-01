// 交易站的掛單與交換所實際成交分開處理。這裡不產生掛單、賣家或最高最低價。
const hour=3600000
const sane=n=>Number.isFinite(n)&&n>=.000001&&n<=1e9
const coin=c=>({divine:'D',chaos:'C',exalted:'Ex',chance:'Ch'})[c]||c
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
function seriesFor(book,tag,now){
  const pair=tag==='exalted'?'divine':tag
  const rows=book.hourly?.filter(r=>r?.coin===pair&&Number.isSafeInteger(r.time)&&r.time%hour===0&&now-r.time>=hour)
  if(rows?.length!==1)return null
  const recent=rows[0],basic=['divine','chaos','chance'].includes(pair)
  if(!basic&&(!book.prices?.has(pair)||!['divine','exalted'].includes(recent.unit)||
    ![pair,recent.unit].includes(recent.volumeUnit)))return null
  if(!sane(recent.price)||!Number.isFinite(recent.volume)||recent.volume<=0||
    !Number.isSafeInteger(recent.time)||recent.time%hour||now-recent.time<hour)return null
  const fresh=now-recent.time<3*hour
  if(!fresh&&(basic||!freshTable(book,now)))return null
  const unique=new Map()
  let conflict=false
  for(const p of Array.isArray(recent.history)?recent.history:[]){
    if(!Number.isSafeInteger(p?.time)||p.time%hour||now-p.time<hour||now-p.time>=169*hour||
      !sane(p.price)||!Number.isFinite(p.volume)||p.volume<=0)continue
    const old=unique.get(p.time)
    if(old&&(old.price!==p.price||old.volume!==p.volume)){conflict=true;break}
    unique.set(p.time,p)
  }
  const values=[...unique.values()].sort((a,b)=>a.time-b.time)
  const last=values.at(-1)
  const points=!conflict&&last?.time===recent.time&&last.price===recent.price&&last.volume===recent.volume?values:[]
  return {recent,points,basic,fresh}
}
const freshTable=(book,now)=>Number.isSafeInteger(book.readAt)&&book.readAt<=now+60000&&now-book.readAt<=hour

// 一個有成交的完整小時只投一票。不可將日彙總、最新一小時或逐筆成交的中位數混稱。
export function exchangeQuote(book,tag,now=Date.now()){
  if(!book||!tag||!Number.isFinite(now))return null
  const data=seriesFor(book,tag,now)
  if(data){
    const {recent,points,basic,fresh}=data
    const end=Math.floor(now/hour)*hour,start=end-24*hour
    const window=points.filter(p=>p.time>=start&&p.time<end)
    const invert=tag==='exalted',source=basic?(tag==='chance'?'chance':'exalted'):tag
    const base={tag,unit:invert?'divine':basic?'exalted':recent.unit,time:recent.time,
      volumeUnit:basic?source:recent.volumeUnit,source}
    if(window.length>=3){
      const prices=window.map(p=>p.price).sort((a,b)=>a-b)
      const mid=prices.length>>1
      const value=prices.length%2?prices[mid]:(prices[mid-1]+prices[mid])/2
      // 先以原交易方向算中位，再倒數，確保 D / Ex 正反換算相符。
      const volume=window.reduce((sum,p)=>sum+p.volume,0)
      if(Number.isFinite(volume))return {...base,period:'median24',price:invert?1/value:value,volume,start,end,hours:window.length}
    }
    if(fresh&&basic)return {...base,period:'hour',price:invert?1/recent.price:recent.price,volume:recent.volume}
  }
  const item=book.prices?.get(tag)
  if(!item||!freshTable(book,now))return null
  return {...item,volumeUnit:item.unit,time:book.readAt,source:item.unit,period:'day'}
}
export function historyFor(book,tag,now=Date.now()){
  if(!book||!tag)return []
  const points=seriesFor(book,tag,now)?.points||[]
  return tag==='exalted'?points.map(p=>({...p,price:1/p.price})):points
}
export function exchangeLabel(deal,qty=1){
  return fmt(deal.price*qty)+' '+coin(deal.unit)
}
export const periodLabel=deal=>deal.period==='median24'?'24h 分時中位':deal.period==='hour'?'單小時成交':'24h 成交彙總'
export function exchangeNote(deal){
  const when=deal.period==='median24'?'24h 分時成交價中位數 · '+deal.hours+'/24 小時 · '+clock(deal.start,true)+'–'+clock(deal.end,true):
    deal.period==='hour'?'分時樣本不足，改用單小時 · '+clock(deal.time,true)+'–'+clock(deal.time+hour):
    '24 小時成交彙總（非中位數） · '+clock(deal.time,true)+' 讀取'
  return when+' · 成交量 '+deal.volume.toLocaleString('zh-TW')+' '+coin(deal.volumeUnit)
}
export function exchangeSource(deal){
  return 'https://poe2db.tw/tw/Economy_'+(/^[a-z0-9][a-z0-9_-]{0,109}$/.test(deal.source||'')?deal.source:'exalted')
}
