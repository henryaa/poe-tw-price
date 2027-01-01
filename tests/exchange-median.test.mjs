import {test} from 'node:test'
import assert from 'node:assert/strict'
import {exchangeBook,exchangeQuote,exchangeNote,historyFor,exchangeSource} from '../docs/exchange.mjs'
import {hourlyTask,rateBook,ratesFor} from '../docs/board.mjs'
import {unitRate} from '../docs/market-tools.mjs'
import {quoteUnique,priceState} from '../docs/codex-valuables.mjs'

const h=3600000,end=600*h,now=end+33*60000,league='台服測試'
const pt=(n,price,volume=10)=>({time:end-n*h,price,volume})
const day=[{tag:'aug',unit:'exalted',volume:150,price:2.3},{tag:'divine',unit:'exalted',volume:35000,price:900}]
const line=(coin,series)=>({coin,...series[0],history:series})
const data=(...hourly)=>exchangeBook({hourly,day,readAt:now})
const d=Array.from({length:24},(_,i)=>pt(i+1,101+i,i===23?5000:10))
test('過去 24 個完整小時，排除當前、超齡、空量和重複值，偶數取中央兩值平均，不按量加權',()=>{
 const series=d.concat(pt(25,10000),pt(0,1),pt(-1,4),pt(9,1,0),pt(12,112))
 const book=data(line('divine',series)),q=exchangeQuote(book,'divine',now)
 assert.deepEqual([q.period,q.hours,q.start,q.end,q.price,q.volume],['median24',24,end-24*h,end,112.5,5230])
 assert.match(exchangeNote(q),/分時成交價中位數.*24\/24/)
 assert.equal(exchangeQuote(book,'exalted',now).price,1/112.5)
 assert.equal(historyFor(book,'divine',now).length,25)
 assert.equal(historyFor(book,'exalted',now).at(-1).price,1/101)
 assert.equal(exchangeQuote(book,'divine',now+4*h),null)
})
test('缺小時不拿前一天來補，資料不足時標明實際取價方法',()=>{
 const short=data(line('divine',[pt(1,450),pt(7,200),pt(24,500),pt(25,160)]))
 const q=exchangeQuote(short,'divine',now)
 assert.equal(q.price,450)
 assert.match(exchangeNote(q),/3\/24/)
 const sparse=exchangeQuote(short,'divine',now+h)
 assert.equal(sparse.period,'hour')
 assert.match(exchangeNote(sparse),/單小時/)
 const fallback=exchangeQuote(short,'aug',now)
 assert.equal(fallback.period,'day')
 assert.match(exchangeNote(fallback),/彙總.*非中位數/)
 assert.equal(exchangeQuote(short,'aug',now+2*h),null)
 for(const bad of [d.concat(pt(1,800)),d.concat(pt(13,800))]){
  assert.equal(exchangeQuote(data(line('divine',bad)),'divine',now).period,'hour')
 }
})
test('有驗證幣別的額外通貨分時曲線才使用，其他情況返回彙總',()=>{
 const extra={...line('aug',[pt(1,2),pt(2,4),pt(4,3)]),unit:'exalted',volumeUnit:'aug'}
 const q=exchangeQuote(data(extra),'aug',now)
 assert.deepEqual([q.period,q.price,q.volumeUnit],['median24',3,'aug'])
 assert.equal(exchangeSource(q),'https://poe2db.tw/tw/Economy_aug')
 assert.equal(exchangeQuote(data({...extra,unit:'unverified'}),'aug',now).period,'day')
 assert.equal(exchangeQuote(data({...extra,volumeUnit:'chaos'}),'aug',now).period,'day')
 assert.equal(exchangeQuote(data({...extra,coin:'unknown'}),'unknown',now),null)
})
test('台服圖鑑與整頁掃價共享中位匯率，保留手填優先、同賣家取最低、嚴格 >10 D',()=>{
 const book=data(line('divine',d),line('chaos',[pt(1,8),pt(2,4),pt(3,5)]))
 const key=hourlyTask(league).key
 const cache=new Map([[key,{exchange:book,hourly:book.hourly}],[ratesFor(league)[0].key,{prices:[{coin:'exalted',price:700,count:10}]}]])
 const r=rateBook(cache,league,{},now)
 assert.equal(r.sources.get('divine').kind,'median24')
 assert.equal(r.rates.get('divine'),112.5)
 assert.equal(r.rates.get('chaos'),5)
 assert.equal(rateBook(cache,league,{divine:110},now).rates.get('divine'),110)
 assert.equal(unitRate(book,'chaos','divine',now),5/112.5)
 const listing=(seller,currency,amount)=>({item:{name:'獵首',base:'重革腰帶',rarity:'Unique'},seller,units:1,amount,currency})
 const q=quoteUnique({tw:'獵首',base:'重革腰帶'},[listing(2,'exalted',1125),listing(2,'divine',999),listing(1,'divine',12),listing(3,'chaos',180)],book,now)
 assert.equal(q.median,10)
 assert.equal(priceState(q),'below')
})
