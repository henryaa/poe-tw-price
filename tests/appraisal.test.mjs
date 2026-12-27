import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,analyze,plan,allRows,formatQueryBody} from '../docs/analysis.mjs'
import {affixIndex,extraRow} from '../docs/affixes.mjs'
import {examples} from '../docs/core.mjs'
import {finderIndex,findQuery} from '../docs/finder.mjs'
import {includeHiddenZero} from '../docs/price-numbers.mjs'
import {relaxations,comparison,sample,difference} from '../docs/appraisal.mjs'
const read=p=>readFile(new URL('../docs/'+p,import.meta.url))
const tw=await openMarket(2,read),league='標準模式'
const sheet=analyze(examples.稀有(),tw)
const custom=id=>extraRow(affixIndex(tw.db.trade).byId.get(id))
const selected=text=>{
  const s=analyze(examples.稀有().split('+85')[0]+text,tw,{tolerance:0})
  for(const r of allRows(s))r.disabled=!r.tradeId?.[0]?.startsWith('explicit.')
  return formatQueryBody(plan(s,league)).query.stats.flatMap(g=>g.filters)
}

test('白裝與不限可還原，破裂三段在物品及找裝備一致',async()=>{
  const idx=finderIndex(2,JSON.parse(await read('data/finder.json')),tw.db.trade)
  const target=idx.slots.get('accessory.ring').target
  for(const fracture of ['true','false','']){
    for(const job of [plan(sheet,league,{fracture,rarity:'normal'}),findQuery(idx,league,target,{fracture,rarity:'normal'})]){
      const q=job.body.query
      assert.equal(q.filters.type_filters.filters.rarity.option,'normal')
      assert.equal(q.filters.misc_filters?.filters.fractured_item?.option,fracture||undefined)
    }
  }
  assert.equal(plan(sheet,league,{rarity:'any'}).body.query.filters.type_filters.filters.rarity,undefined)
  assert.equal(plan(sheet,league).body.query.filters.type_filters.filters.rarity.option,'nonunique')
  assert.throws(()=>plan(sheet,league,{fracture:'false',custom:[custom('fractured.stat_2923486259')]}),/沒有破裂/)
})
test('零容差保留 1 與半點傷害，負向詞只反轉一次',()=>{
  assert.equal(selected('+1 最大生命')[0].value.min,1)
  assert.equal(selected('攻擊附加2至7冰冷傷害')[0].value.min,4.5)
  assert.equal(selected('減少42%對你施加的冰緩效果')[0].value.min,42)
  assert.equal(selected('減少5%攻擊速度')[0].value.min,-5)
})
test('傳奇跨零整數詞使用界外排除，未跨零、無界與非傳奇保持原查詢',()=>{
  const id='explicit.stat_3299347043',bounds={min:-10,max:10}
  function groups(min,max,name='測試',range=bounds){
    const q={name,stats:[{type:'and',filters:[{id,value:{min,max}}]}]}
    includeHiddenZero(q,[{tradeId:[id],roll:{min,max,bounds:range}}])
    return q.stats
  }
  assert.deepEqual(groups(0,3)[1],{type:'not',filters:[{id,value:{max:-1}},{id,value:{min:4}}]})
  for(const args of [[1,3],[-10,-1],[0,1,''],[0,1,'測試',null],[undefined,undefined]])assert.equal(groups(...args).length,1)
})
test('兩種已核對的三值傳奇只加入手動列，使用原始三數平均',()=>{
  for(const [slot,name,base,lines,id,mean] of [
    ['戒指','元素之章','三相戒指','可以被元素地面強化的疾風技能有：\n33%機率視為受到點燃地面強化、\n45%機率視為受到感電地面強化、\n41%機率視為受到冰緩地面強化','1555892157',119/3],
    ['生命藥劑','奧爾羅斯的決心','終極生命藥劑','當效果結束時，失去等同於當前符文保護的50%，\n以獲得等同於該數值200%的守護，持續10秒','555644318',260/3]
  ]){
    const s=analyze('物品種類: '+slot+'\n稀有度: 傳奇\n'+name+'\n'+base+'\n--------\n物品等級: 80\n--------\n'+lines,tw)
    const row=(s.supplement||s.mods).find(r=>r.id==='explicit.stat_'+id)
    assert.equal(row.value,mean)
    assert.ok(row.text.includes('均值'))
    const mods=[{id:row.id,min:row.value}]
    const ids=options=>formatQueryBody(plan(s,league,options)).query.stats.flatMap(g=>g.filters).filter(f=>f.id===row.id)
    assert.equal(ids({}).length,0)
    assert.equal(ids({mods})[0].value.min,mean)
  }
})
test('放寬負值、時間、狀態不修改原查詢或預算',()=>{
  const job=plan(analyze('藍玉戒指',tw),league,{listed:'1day',status:'securable',currency:'chaos',mods:[{id:'explicit.stat_2923486259',min:-10,max:20}]})
  const before=JSON.stringify(job),options=relaxations(job).map(x=>x.trial.body.query)
  assert.equal(options.length,4)
  assert.deepEqual(options[0].stats[0].filters[0].value,{min:-11,max:22})
  assert.equal(options[1].stats[0].filters.length,0)
  assert.equal(options[2].filters.trade_filters.filters.indexed,undefined)
  assert.equal(options[3].status.option,'available')
  assert.equal(JSON.stringify(job),before)
})
test('鑑金維持等價群組、同通貨與底材，取下整組後不會更動原條件',()=>{
  const job=plan(analyze('藍玉戒指',tw),league,{custom:[custom('explicit.stat_2704225257'),custom('explicit.stat_2923486259')]})
  const before=JSON.stringify(job)
  const jobs=comparison(job,'divine')
  const equivalent=jobs.find(r=>r.logic==='count')
  assert.equal(equivalent.filters.length,2)
  assert.ok(!equivalent.body.query.stats.some(g=>g.type==='count'))
  assert.equal(jobs.length,5)
  assert.ok(jobs.every(r=>r.body.query.filters.trade_filters.filters.price.option==='divine'))
  assert.equal(JSON.stringify(job),before)
  assert.deepEqual(comparison({...job,parts:[job]},'divine'),[])
  assert.deepEqual(comparison({...job,realm:'intl'},'divine'),[])
  assert.deepEqual(relaxations({...job,realm:'intl'}),[])
})
test('鑑金按賣家最低單價去重，樣本不足、空資料或異幣不能冒充零價',()=>{
  const row=(seller,amount,currency='chaos')=>({seller,amount,units:1,currency})
  const take=rows=>sample({query:{}},{total:rows.length,rows},'chaos')
  const full=take([row(0,9),row(0,8),row(1,7),row(2,10),row(3,1,'divine'),row(-1,1)])
  assert.equal(full.count,3)
  assert.equal(full.median,8)
  assert.equal(difference(full,take([row(0,1),row(1,2),row(2,3)])),6)
  assert.equal(difference(full,take([row(0,1)])),null)
  assert.equal(difference(full,take([])),null)
})
