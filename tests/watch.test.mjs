import test from 'node:test'
import assert from 'node:assert/strict'
import {makeWatch,restoreWatch,watchJob,snapshot,pushSample} from '../docs/watch.mjs'
const query={game:2,league:'測試聯盟',op:'search',body:{query:{status:{option:'available'},name:'獵首',type:'重革腰帶',
  stats:[{type:'and',filters:[{id:'explicit.stat_1',value:{min:27}},{id:'explicit.stat_2',disabled:true}]}],
  filters:{trade_filters:{filters:{indexed:{option:'1day'},price:{option:'chaos'}}},misc_filters:{filters:{corrupted:{option:'false'}}}}}}}
const inputs={title:'測試腰帶',coin:'divine',limit:'4.5',category:'腰帶',summary:['力量 ≥ 27']}
const offer=(amount,seller,currency='divine')=>({seller,amount,units:1,currency})
test('保存當下勾選詞綴、汙染與時間，不改動查價頁的條件',()=>{
 const w=makeWatch(query,inputs)
 const live=watchJob(w)
 const q=live.body.query
 assert.equal(q.stats[0].filters.length,1)
 assert.equal(query.body.query.stats[0].filters.length,2)
 assert.equal(q.filters.misc_filters.filters.corrupted.option,'false')
 assert.equal(q.filters.trade_filters.filters.indexed.option,'1day')
 assert.deepEqual(q.filters.trade_filters.filters.price,{option:'divine',max:4.5})
 assert.deepEqual(watchJob(w,false).body.query.filters.trade_filters.filters.price,{option:'divine'})
 assert.equal(query.body.query.filters.trade_filters.filters.price.option,'chaos')
 assert.equal(new URL(live.url).origin,'https://pathofexile.tw')
 assert.deepEqual(JSON.parse(new URL(live.url).searchParams.get('q')),live.body)
 assert.deepEqual(restoreWatch(JSON.parse(JSON.stringify(w))),w)
})
test('限定底材、版本、通貨與單價範圍',()=>{
 const w=makeWatch({...query,game:1},{...inputs,exactBase:'皮革腰帶'})
 assert.match(watchJob(w).url,/\/trade\/search\//)
 assert.equal(w.body.query.type,'皮革腰帶')
 for(const amount of ['-1',0,Infinity,1e14,NaN,'xyz'])assert.throws(()=>makeWatch(query,{...inputs,limit:amount}))
 assert.throws(()=>makeWatch({...query,op:'exchange'},inputs))
 assert.throws(()=>makeWatch({...query,league:'../a'},inputs))
 assert.throws(()=>makeWatch(query,{...inputs,coin:'all'}))
})
test('即時上限另外取樣，同一賣家去重，其他幣別不混算',()=>{
 const w=makeWatch(query,inputs)
 const rows=[offer(9,1),offer(8,1),offer(12,2),offer(1,3,'chaos')]
 const a=snapshot(w,rows,1)
 assert.equal(a.count,2)
 assert.equal(a.median,10)
 assert.equal(a.min,8)
 assert.equal(pushSample(w,a).met,false)
 const none=snapshot(w,rows,2,true)
 assert.equal(none.min,null)
 assert.equal(pushSample(w,none).delta,null)
 const lower=pushSample(w,snapshot(w,[offer(4.5,1)],3,true))
 assert.deepEqual(lower,{label:'首次降到目標內',met:true,delta:-3.5})
 assert.equal(pushSample(w,snapshot(w,[offer(3,3)])).delta,-1.5)
 assert.ok(!JSON.stringify(w).includes('seller'))
})
test('只保留最近 32 筆、更換通貨重開歷史、調整門檻可保留價格',()=>{
 const w=makeWatch(query,inputs)
 for(let i=0;i<40;i++)pushSample(w,snapshot(w,[offer(i+1,5)],i))
 assert.equal(w.history.length,32)
 assert.equal(makeWatch(query,{...inputs,limit:5,prior:w}).history.length,32)
 assert.equal(makeWatch(query,{...inputs,coin:'chaos',prior:w}).history.length,0)
})
