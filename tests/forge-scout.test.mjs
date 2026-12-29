import test from 'node:test'
import assert from 'node:assert/strict'
import {scoutExample} from '../docs/forge-bench.mjs'
import {scoutCandidates,scoutPrice,scoutQuery,searchFields} from '../docs/forge-scout.mjs'
import {compareStarts} from '../docs/forge-compare.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import sp from '../docs/data/forge-special.json' with {type:'json'}
import atlas from '../docs/data/affix-tw.json' with {type:'json'}
const league='瓦爾克拉斯征服者',trade={atlas}
function prep(i){
 const {target,scope}=scoutExample(i,data)
 return {target:{...target,prices:scope.prices},scope}
}
function replay({target,scope},filters={}){
 const q=scoutQuery(target,league,trade,filters)
 const {candidates,review}=scoutCandidates(target,scope,data,sp,scope.prices,trade,{level:q.ilvl,required:[],...filters})
 const rows=compareStarts(candidates,scope.prices)
 return {q,candidates,review,rows}
}
test('同底材查詢只攜帶目標，按最低可用物等及指定必備詞組成查詢',()=>{
 const {target}=prep(0)
 const {job,floor}=scoutQuery({...target,ledger:[{name:'勿傳'}]},league,trade,{required:['explicit.stat_2250533757'],minimum:4})
 assert.equal(floor,82)
 assert.equal(job.body.query.type,'沙誓便鞋')
 assert.equal(job.body.query.filters.type_filters.filters.rarity.option,'rare')
 assert.equal(job.body.query.filters.misc_filters.filters.corrupted.option,'false')
 assert.equal(job.body.query.stats[1].value.min,3)
 assert.equal(job.body.query.stats[1].filters.length,5)
 assert.deepEqual(job.body.query.stats[0].filters,[{id:'explicit.stat_2250533757',value:{min:35}}])
 assert.doesNotMatch(JSON.stringify(job),/勿傳/)
 assert.throws(()=>scoutQuery(target,league,trade,{level:81}))
 assert.throws(()=>scoutQuery(target,league,trade,{required:['unknown']}))
})
test('交易站共用代碼的雙稀有度不會重複計數，不明條件保留本機核對',()=>{
 const mods=forgePool(data,'憶念之戒',81).filter(m=>m.group.startsWith('ItemFoundRarityIncrease')&&m.tier===1)
 const {fields,omitted}=searchFields([...mods,{text:'未核對'}],trade)
 assert.equal(fields.length,1)
 assert.equal(fields[0].min,15)
 assert.deepEqual(omitted,['未核對'])
})
test('沙誓便鞋 5/6 先比較補救性價比，不能把首手命中率當整輪機率',()=>{
 const pair=prep(0),saved=structuredClone(pair)
 const {rows,review}=replay(pair)
 assert.deepEqual(review,[])
 assert.equal(rows[0].total,95*799)
 assert.equal(rows[1].matched,5)
 assert.equal(rows[1].first,'削切之兆 → 高階混沌石')
 assert.equal(rows[1].firstP,250/28050)
 assert.equal(rows[1].rate,null);assert.equal(rows[1].total,null)
 assert.deepEqual(pair,saved)
 const must=replay(pair,{required:['explicit.stat_2923486259']})
 assert.equal(must.rows.length,2);assert.equal(must.review.length,1)
 assert.ok(must.rows.every(r=>r.id===1||r.id===2))
})
test('赤紅項鍊優先高階崇高，惡毒長袍單一熔劑按階級結算',()=>{
 const a=replay(prep(1)),b=replay(prep(2))
 assert.equal(a.rows[1].first,'光明之兆 → 無效石 → 高階崇高石')
 assert.equal(a.rows[1].firstP,1/11)
 assert.equal(b.rows[0].first,'虛空熔劑')
 assert.equal(b.rows[0].total,16063.6)
 assert.equal(b.rows[0].direct,true)
 assert.equal(b.candidates[0].state.mods.length,6)
 assert.equal(b.candidates[0].state.mods.filter(m=>m.fracture).length,2)
})
test('缺失匯率不估總成本，遇未辨識、聖化與混入其他底材不參與排名',()=>{
 const x=prep(0)
 delete x.scope.prices.神聖石
 assert.ok(replay(x).rows.every(r=>r.total===null))
 const row=x.scope.rows[0]
 assert.equal(scoutPrice(row,null,{神聖石:825}),16500)
 assert.equal(scoutPrice({...row,units:2},null,{神聖石:825}),null)
 x.scope.rows[0].item.flags.push('已聖化')
 x.scope.rows[1].item.base='憶念之戒'
 assert.equal(replay(x).review.length,2)
})


import {cutEstimate} from '../docs/forge-rescue.mjs'
test('削切在新詞同級或更高時停止，按可花餘額截斷，不能當成固定重試',()=>{
 const option=replay(prep(0)).candidates[0].extras.find(a=>a.label==='削切之兆 → 高階混沌石')
 const one=cutEstimate(option,1),three=cutEstimate(option,3),eleven=cutEstimate(option,11)
 assert.equal(one.rate,250/28050)
 assert.ok(Math.abs(three.rate-.0171703165)<1e-8)
 assert.ok(eleven.rate>three.rate&&eleven.rate<.022)
 assert.ok(three.spend<3*one.spend)
 assert.deepEqual(cutEstimate(option,11,option.cost*3),three)
 assert.equal(cutEstimate(option,3,0).limit,0)
 assert.equal(cutEstimate({...option,cost:null},3,10),null)
})
