import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {examples} from '../docs/core.mjs'
import {analyze,openMarket,formatQueryBody,plan,publicLink} from '../docs/analysis.mjs'
import {affixIndex,affixKinds,findAffixes,extraRow} from '../docs/affixes.mjs'
import {makeWatch,watchJob} from '../docs/watch.mjs'

const read=path=>readFile(new URL('../docs/'+path,import.meta.url))
const league='標準模式',chaos='explicit.stat_2923486259',empty='pseudo.pseudo_number_of_empty_prefix_mods'
const filters=q=>q.query.stats.find(s=>s.type==='and').filters
for(const game of [2,1]){
  const market=await openMarket(game,read)
  const idx=affixIndex(market.db.trade)
  const row=id=>extraRow(idx.byId.get(id))
  test('PoE '+game+' 台服詞綴庫可搜尋簡稱、合計、機制和多個關鍵字',()=>{
    assert.equal(affixIndex(market.db.trade),idx)
    assert.equal(idx.rows.flatMap(r=>r.ids).length,idx.byId.size)
    assert.equal(new Set(idx.rows.map(r=>r.kind+' '+r.label)).size,idx.rows.length)
    assert.ok(idx.byId.size>=(game===2?6500:17500))
    assert.ok(idx.rows.every(r=>r.label&&affixKinds[r.kind]))
    assert.equal(findAffixes(idx,' 混抗 ')[0].id,chaos)
    assert.equal(findAffixes(idx,'總混抗')[0].id,'pseudo.pseudo_total_chaos_resistance')
    assert.equal(findAffixes(idx,'空前')[0].id,empty)
    assert.equal(findAffixes(idx,'跑速')[0].id,'explicit.stat_2250533757')
    assert.ok(findAffixes(idx,'混沌 抗性','implicit').some(e=>e.id==='implicit.stat_2923486259'))
    assert.ok(findAffixes(idx,'ES').some(e=>e.label.includes('能量護盾')))
    assert.equal(idx.kinds.includes('desecrated'),game===2)
    if(game===2){
      for(const term of ['攻擊附加冰冷傷害','攻擊附加#至#冰冷傷害','攻擊附加 冰冷傷害'])
        assert.equal(findAffixes(idx,term)[0].id,'explicit.stat_4067062424')
      assert.equal(findAffixes(idx,'附加冰冷傷害')[0].id,'explicit.stat_1037193709')
    }
    assert.equal(findAffixes(idx,'未收錄的虛構詞綴').length,0)
  })
  test('PoE '+game+' 自選條件會套用到查價、官方網址、追價與底材名稱搜尋',()=>{
    for(const raw of [examples.稀有(game),'藍玉戒指']){
      const sheet=analyze(raw,market)
      const initial=formatQueryBody(plan(sheet,league))
      const a=row(chaos),b=row(empty)
      a.roll={min:20,max:35};b.roll={min:1}
      const job=plan(sheet,league,{custom:[a,b]})
      const fromLink=JSON.parse(new URL(publicLink(job)).searchParams.get('q'))
      const combined=[...filters(initial),{id:chaos,value:{min:20,max:35}},{id:empty,value:{min:1}}]
      assert.deepEqual(filters(fromLink),combined)
      assert.deepEqual(filters(formatQueryBody(job)),combined)
      const saved=makeWatch(job,{title:'混抗戒指',limit:15,coin:'divine'})
      assert.deepEqual(filters(watchJob(saved).body),combined)
      a.disabled=true;b.disabled=true
      assert.deepEqual(formatQueryBody(plan(sheet,league,{custom:[a,b]})),initial)
      assert.deepEqual(filters(watchJob(saved).body),combined)
    }
  })
  test('PoE '+game+' 空白、負值、零、重複條件與範圍驗證',()=>{
    const sheet=analyze('藍玉戒指',market)
    const a=row(chaos)
    const run=(...custom)=>filters(formatQueryBody(plan(sheet,league,{custom})))
    assert.deepEqual(run(a),[{id:chaos,value:{}}])
    a.roll={min:-1.25,max:0}
    assert.deepEqual(run(a)[0].value,{min:-1.25,max:0})
    assert.throws(()=>run(a,a),/重複/)
    a.roll={min:21,max:20}
    assert.throws(()=>run(a),/混沌抗性.*上限/)
    a.roll={min:Infinity}
    assert.throws(()=>run(a),/篩選數值/)
    const flag=idx.rows.find(e=>!e.numeric&&!e.options)
    assert.equal(extraRow(flag).roll,undefined)
    assert.deepEqual(run(extraRow(flag)),[{id:flag.id,value:{}}])
  })
  if(game===2)test('二代精魂為同一條件的兩個代碼，只需其中一種符合指定上下限',()=>{
    const matches=findAffixes(idx,'精魂','explicit').filter(r=>r.label==='精魂')
    assert.equal(matches.length,1)
    const a=extraRow(matches[0])
    a.roll={min:40,max:55}
    const sheet=analyze('藍玉戒指',market)
    const groups=formatQueryBody(plan(sheet,league,{custom:[a]})).query.stats
    assert.deepEqual(groups.find(g=>g.type==='count'),{type:'count',value:{min:1},filters:[
      {id:'explicit.stat_2704225257',value:{min:40,max:55}},
      {id:'explicit.stat_3981240776',value:{min:40,max:55}}
    ]})
    assert.equal(groups[0].filters.length,0)
  })
  if(game===1)test('一代具有固定選單的合計條件使用交易站選項代碼',()=>{
    const sheet=analyze('藍玉戒指',market)
    const a=row('pseudo.pseudo_searing_implicit_tier')
    a.option=2
    assert.deepEqual(filters(plan(sheet,league,{custom:[a]}).body)[0].value,{option:2})
    a.option=-1
    assert.throws(()=>plan(sheet,league,{custom:[a]}),/選項/)
  })
}
