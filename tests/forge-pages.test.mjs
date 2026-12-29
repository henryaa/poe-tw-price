import test from 'node:test'
import assert from 'node:assert/strict'
import {listingPage,fetchForgePage} from '../docs/forge-prices.mjs'
import {compareStarts,sortStarts} from '../docs/forge-compare.mjs'
import {marketReference,shortlist} from '../docs/forge-shortlist.mjs'
import {scoutCandidates} from '../docs/forge-scout.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {fitReport} from '../docs/forge-fit.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import sp from '../docs/data/forge-special.json' with {type:'json'}
import atlas from '../docs/data/affix-tw.json' with {type:'json'}

const ticket='e'.repeat(32),league='瓦爾克拉斯征服者'
const {target,scope}=scoutExample(0,data)
const page=n=>({league,ticket:n===10?'':ticket,total:205,start:10*(n-1),sample:10*n,remaining:100-10*n,
 rows:Array.from({length:10},(_,i)=>({...scope.rows[(i+n)%3],seller:i,amount:n*10+i,account:'禁止保留'}))})
test('跨十批的 100 件上限，增量比較結果與整批一致，保留列索引和匿名賣家',()=>{
 let batch=null,ranked=[]
 const prepare=start=>scoutCandidates({...target,prices:scope.prices},batch,data,sp,scope.prices,{atlas},{level:82,required:[]},start)
 for(let n=1;n<=10;n++){
  batch=listingPage(page(n),batch)
  assert.equal(batch.page,n)
  assert.equal(batch.rows.length,10*n)
  assert.equal(batch.rows.at(-1).page,n)
  assert.equal(batch.offset+batch.remaining,100)
  assert.equal(batch.rows[0].seller,0)
  assert.ok(!Object.hasOwn(batch.rows[0],'account'))
  const {candidates,review}=prepare((n-1)*10)
  assert.deepEqual(review,[])
  assert.equal(candidates.length,10)
  ranked=sortStarts([...ranked,...compareStarts(candidates,scope.prices)])
 }
 assert.equal(batch.ticket,'')
 assert.equal(batch.total,205)
 const all=prepare(0).candidates
 assert.deepEqual(ranked,compareStarts(all,scope.prices))
 const records=ranked.map(x=>({...x,seller:batch.rows[x.id].seller,hardBlocked:fitReport(all[x.id].state,all[x.id].pool).blocked}))
 assert.equal(shortlist(records,{onePerSeller:true}).rows.length,10)
 assert.equal(marketReference(records).count,10)
 assert.deepEqual(shortlist(records).counts,{all:100,ready:34,craft:33,blocked:33,uncertain:0})
})
test('掛單下架後保留實際回傳列數，依查詢偏移量前進，不接受跳頁、重送、跨批、越界',()=>{
 const first=listingPage({...page(1),rows:[]})
 assert.equal(first.offset,10)
 const second=listingPage(page(2),first)
 assert.equal(second.rows.length,10)
 assert.equal(second.offset,20)
 for(const invalid of [page(1),page(3),{...page(2),ticket:'f'.repeat(32)},{...page(2),sample:21},{...page(2),total:101},{...page(2),remaining:98}])
  assert.throws(()=>listingPage(invalid,first),/分頁/)
 assert.throws(()=>listingPage({...page(1),remaining:91}))
 assert.deepEqual(first.rows,[])
})
test('成品超過預算仍反映實際行情，啟用預算篩選才會隱藏',()=>{
 const {candidates}=scoutCandidates({...target,prices:scope.prices},scope,data,sp,scope.prices,{atlas},{level:82,required:[]})
 const rows=compareStarts(candidates,scope.prices,{budget:100}).map(r=>({...r,seller:r.id}))
 assert.equal(marketReference(rows).min,95*799)
 assert.equal(shortlist(rows,{budget:100,withinBudget:true}).rows.length,0)
})
test('續查綁定同一聯盟、請求與匯率。取消後拒絕舊回覆',async t=>{
 const bridge=new EventTarget(),jobs=[]
 bridge.postMessage=raw=>jobs.push(JSON.parse(raw))
 globalThis.window={chrome:{webview:bridge}}
 globalThis.location={host:'xingheng.local'}
 t.after(()=>{delete globalThis.window;delete globalThis.location})
 const db={},ctx={game:2,market:{game:2,db},db,league},batch={...listingPage(page(1)),league,book:{test:true}}
 const send=(id,patch={})=>bridge.dispatchEvent(new MessageEvent('message',{data:{...page(2),type:'result',id,...patch}}))
 await assert.rejects(fetchForgePage({...ctx,league:'標準模式'},batch))
 const abort=new AbortController()
 const old=fetchForgePage({...ctx,signal:abort.signal},batch)
 abort.abort()
 await assert.rejects(old,/停止/)
 const wrong=fetchForgePage(ctx,batch)
 send(jobs[0].id)
 send(jobs[1].id,{league:'標準模式'})
 await assert.rejects(wrong,/聯盟/)
 const valid=fetchForgePage(ctx,batch)
 send(jobs[2].id)
 const next=await valid
 assert.equal(next.book,batch.book)
 assert.equal(next.rows.length,20)
 assert.equal(batch.rows.length,10)
 assert.ok(jobs.every(x=>x.action==='more'&&x.scout&&x.offset===10&&x.ticket===ticket))
})
