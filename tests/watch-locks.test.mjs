import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket} from '../docs/analysis.mjs'
import {affixIndex} from '../docs/affixes.mjs'
import {applyLocks,lockDraft} from '../docs/watch-locks.mjs'
import {makeWatch,restoreWatch,watchJob} from '../docs/watch.mjs'
const index=affixIndex((await openMarket(2,f=>readFile(new URL('../docs/'+f,import.meta.url)))).db.trade)
const life='explicit.stat_3299347043',chaos='explicit.stat_2923486259'
const q=()=>({game:2,op:'search',league:'測試',body:{query:{type:'沙誓便鞋',status:{option:'available'},
 stats:[{type:'and',filters:[{id:life,value:{min:80}},{id:chaos,value:{min:20,max:30}}]}],
 filters:{misc_filters:{filters:{identified:{option:'true'}}},equipment_filters:{filters:{es:{min:170}}}}}}})
const options={title:'追價',coin:'divine',limit:3}
test('舊卡不必重建，未變更條件保留歷史，改詞綴清除舊樣本；不動原卡',()=>{
 const old=makeWatch(q(),options)
 old.history=[{at:1,count:2,min:1}]
 const query={...old,op:'search'},draft=lockDraft(query,index)
 const same=applyLocks(query,draft)
 assert.deepEqual(same.query.body,query.body)
 assert.equal(makeWatch(same.query,{...options,prior:old}).history.length,1)
 draft.rows[0].checked=false
 const {query:edited,unlocked}=applyLocks(query,draft)
 const card=restoreWatch(JSON.parse(JSON.stringify(makeWatch(edited,{...options,unlocked,prior:old}))))
 assert.equal(card.key,old.key)
 assert.equal(card.history.length,0)
 assert.deepEqual(watchJob(card).body.query.stats[0].filters,[{id:chaos,value:{min:20,max:30}}])
 assert.ok(!watchJob(card).url.includes(life))
 assert.equal(old.body.query.stats[0].filters.length,2)
 assert.equal(old.history.length,1)
 assert.deepEqual(card.unlocked,[{ids:[life],value:{min:80}}])
})
test('保留計數與排除組，取消屬性不動鑑定欄，零和小數可正確送出',()=>{
 const job=q(),query=job.body.query
 query.stats.push({type:'not',filters:[{id:'explicit.stat_3372524247'}]},
  {type:'count',value:{min:2},filters:[{id:life},{id:chaos}]})
 const draft=lockDraft(job,index)
 assert.equal(draft.fixed.length,3)
 draft.rows[1].value={min:0,max:22.5};draft.rows[1].edited=true
 draft.rows[2].checked=false
 const got=applyLocks(job,draft).query.body.query
 assert.deepEqual(got.stats.slice(1),query.stats.slice(1))
 assert.deepEqual(got.stats[0].filters[1].value,{min:0,max:22.5})
 assert.ok(!got.filters.equipment_filters)
 assert.equal(got.filters.misc_filters.filters.identified.option,'true')
 assert.equal(query.filters.equipment_filters.filters.es.min,170)
})
test('多代碼的同義詞不拆成全部必須，未啟用條件不送出',()=>{
 const entry=index.rows.find(e=>e.ids.length>1&&e.numeric&&!e.note?.review)
 assert.ok(entry)
 const job=q(),draft=lockDraft(job,index)
 draft.pick([entry])
 const edited=applyLocks(job,draft).query
 const g=edited.body.query.stats.at(-1)
 assert.equal(g.type,'count')
 assert.equal(g.value.min,1)
 assert.deepEqual(g.filters.map(f=>f.id),entry.ids)
 const reopened=lockDraft(edited,index)
 const combo=reopened.rows.find(r=>r.origin?.combo)
 assert.ok(combo)
 combo.checked=false
 assert.deepEqual(applyLocks(edited,reopened).query.body.query.stats,job.body.query.stats)
})
test('不符合底材數值或破裂狀態的鎖定不可儲存',()=>{
 const job=q()
 job.body.query.filters.misc_filters.filters.fractured_item={option:'false'}
 const draft=lockDraft(job,index)
 draft.rows[2].value={min:1.5}
 assert.throws(()=>applyLocks(job,draft),/整數/)
 draft.rows[2].value={min:0}
 draft.pick([index.byId.get('fractured.stat_2923486259')])
 assert.throws(()=>applyLocks(job,draft),/破裂/)
})
