import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dropQueue,mergeQuotes,recentQuote} from '../docs/drop-queue.mjs'
import {waitSeconds,noteTrade,manualBusy,sentTrade,formatWait} from '../docs/trade-pace.mjs'
const gem={tw:'試算',base:''},league='測試'
const key=gem.tw+'\t'
test('同聯盟、同名同底材只查一次，先關閉的視窗不會取消其他訂閱者',async()=>{
 let calls=0
 const wait=Promise.withResolvers()
 const request=mergeQuotes(async(i,league,signal,current)=>{
  calls++
  await wait.promise
  assert.ok(current()&&!signal.aborted)
  return 123
 })
 const a=new AbortController(),b=new AbortController()
 const first=request(gem,league,a.signal,()=>true)
 const other=request(gem,league,b.signal,()=>true)
 const different=request(gem,'標準',b.signal,()=>true)
 const base=request({...gem,base:'另一底材'},league,b.signal,()=>true)
 await Promise.resolve()
 assert.equal(calls,3)
 a.abort()
 assert.ok(request.has(gem,league))
 wait.resolve()
 assert.deepEqual(await Promise.all([first,other,different,base]),[null,123,123,123])
 assert.ok(!request.has(gem,league))
})
test('最後一個等待者取消時停止底層等待，後續可重新查價',async()=>{
 let signal
 const req=mergeQuotes((i,l,s)=>new Promise(resolve=>{
  signal=s;s.addEventListener('abort',()=>resolve(null))
 }))
 const a=new AbortController()
 const read=req(gem,league,a.signal,()=>true)
 await Promise.resolve()
 a.abort()
 assert.equal(await read,null)
 assert.ok(signal.aborted&&!req.has(gem,league))
})
test('只接續同聯盟圖鑑的有效鍵，空回覆明確暫停，停止清除進度',async()=>{
 const saved={game:2,realm:'tw',league,count:0,failures:0,until:0,keys:[key,key,'未知']}
 let checkpoint,calls=0
 const waiting=Promise.withResolvers()
 const options={catalog:[gem],league,current:()=>true,save:r=>{checkpoint=r},load:()=>saved,
  lookup:()=>null,fetchQuote:async()=>{calls++;return null},notify:r=>{if(r.paused)waiting.resolve()}}
 dropQueue({...options,league:'其他'}).restore()
 assert.equal(calls,0)
 const queue=dropQueue(options)
 queue.restore()
 await waiting.promise
 assert.equal(calls,1)
 assert.deepEqual(checkpoint.keys,[key])
 assert.ok(checkpoint.paused)
 queue.stop()
 assert.equal(checkpoint,null)
})
test('快取只接受過去 30 秒內時間，成交資料按查詢時間',()=>{
 const now=Date.now()
 assert.ok(recentQuote({time:now-500}))
 assert.ok(recentQuote({time:now-50000,checkedAt:now}))
 assert.ok(!recentQuote({time:now-30000}))
 assert.ok(!recentQuote({time:now+5000}))
})
test('背景節流不壓住手動請求，冷卻只延長，429 才全域等待',()=>{
 const now=Date.now()
 noteTrade({type:'tradeLimit',backgroundUntil:now+60000,exchangeUntil:now+10000})
 assert.equal(waitSeconds('search'),0)
 assert.equal(waitSeconds('search',true),60)
 assert.equal(waitSeconds('exchange'),10)
 sentTrade({action:'price',id:1,op:'search'})
 assert.ok(manualBusy())
 noteTrade({type:'result',id:1,retry:35,error:'間隔未到'})
 assert.equal(waitSeconds('search'),35)
 assert.equal(waitSeconds('exchange'),10)
 noteTrade({type:'result',id:2,retry:1800,error:'HTTP 429'})
 noteTrade({type:'tradeLimit',globalUntil:now+1000})
 assert.equal(waitSeconds('exchange'),1800)
 assert.equal(waitSeconds('search'),1800)
 assert.match(formatWait(1800),/30:00.*預計.*恢復/)
})
