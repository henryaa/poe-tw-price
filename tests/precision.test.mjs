import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {analyze,openMarket,plan,publicLink,formatQueryBody} from '../docs/analysis.mjs'
import {dimensionsOf,remainingUses,tabletCost,usesId,validPage,nextStone} from '../docs/precision.mjs'
import {rulesFor} from '../docs/watch.mjs'
const read=name=>readFile(new URL('../docs/'+name,import.meta.url))
const f=JSON.parse(await readFile(new URL('fixtures/precision.json',import.meta.url),'utf8'))
const tw=await openMarket(2,read)
const league='瓦爾克拉斯征服者'
const levels=q=>q.filters.map_filters.filters
const expected={map_iir:28,map_packsize:15,map_rare_monsters:18,map_bonus:95}
test('換界石與碑牌選擇藍金後，放寬和追價均保留指定稀有度',()=>{
  for(const text of [f.stone,f.tablet,f.tablet.replace('普通','一般'),f.tablet.replace('普通','魔法')])for(const rarity of ['magic','rare']){
    const s=analyze(text,tw)
    for(const stoneMode of [0,1,2]){
      const job=plan(s,league,{rarity,stoneMode})
      assert.equal(rulesFor(job).body.query.filters.type_filters.filters.rarity.option,rarity)
    }
  }
})
const filters=q=>q.stats.flatMap(s=>s.filters).filter(s=>s.id===usesId&&!s.disabled)

test('T15 四維原值、三檔、保留汙染與掛單條件、追價與官網相符',()=>{
  const s=analyze(f.stone+'\n--------\n已汙染',tw)
  assert.deepEqual(s.waystone,{tier:15,values:expected})
  assert.deepEqual(dimensionsOf(f.offer.properties),expected)
  for(const [stoneMode,values] of [[0,[28,15,18,95]],[1,[23,12,15,80]],[2,[19,10,12,66]]]){
    const job=plan(s,league,{stoneMode,currency:'divine',status:'online',listed:'1day'})
    const q=job.body.query
    assert.deepEqual(Object.keys(expected).map(k=>levels(q)[k].min),values)
    assert.deepEqual(levels(q).map_tier,{min:15,max:15})
    assert.equal(q.filters.type_filters.filters.category.option,'map.waystone')
    assert.equal(q.filters.misc_filters.filters.corrupted.option,'true')
    assert.equal(q.filters.trade_filters.filters.price.option,'divine')
    assert.equal(q.filters.trade_filters.filters.indexed.option,'1day')
    assert.equal(q.status.option,'online')
    assert.deepEqual(rulesFor(job).body,formatQueryBody(job))
    assert.deepEqual(JSON.parse(new URL(publicLink(job)).searchParams.get('q')),job.body)
  }
})
test('稀有怪數量與效能不可當稀有度，缺值不填零，階級與數值衝突時停止',()=>{
  const s=analyze(f.stone.replace('怪物稀有度','稀有怪物數量'),tw)
  assert.equal(levels(plan(s,league).body.query).map_rare_monsters,undefined)
  assert.equal(dimensionsOf(['Rare Monsters: +20%','Monster Effectiveness: +52%']).map_rare_monsters,undefined)
  assert.throws(()=>analyze(f.stone+'\n換界石階級: 14',tw),/階級解析失敗/)
  assert.throws(()=>analyze(f.stone.replace('+18%','?'),tw),/數值解析失敗/)
  assert.equal(plan(s,league).body.query.filters.misc_filters.filters.corrupted.option,'false')
  assert.throws(()=>plan(s,league,{stoneMode:3}))
})
test('只有有效零筆能放寬，拒絕錯誤、限流及不完整回應',()=>{
  const {waystone}=analyze(f.stone,tw)
  assert.equal(nextStone(waystone,0,f.zero),1)
  assert.equal(nextStone(waystone,1,f.zero),2)
  assert.equal(nextStone(waystone,2,f.zero),null)
  assert.equal(nextStone({values:{}},0,f.zero),null)
  for(const invalid of [{retry:30},{error:'HTTP 400'},{error:'HTTP 429'},{error:'解析失敗'},{sample:1},{rows:[{}]},{total:null},{partial:true},{ticket:'stale'},{total:10,sample:1}]){
    assert.equal(nextStone(waystone,0,{...f.zero,...invalid}),null)
  }
  assert.equal(validPage({rows:[]}),false)
})
test('碑牌最低次數獨立，零與缺值不相混，每次成本使用掛單自身次數',()=>{
  const s=analyze(f.tablet,tw)
  assert.ok(s.tablet)
  assert.equal(s.uses,10)
  for(const uses of [undefined,0,'',3]){
    const enabled=filters(formatQueryBody(plan(s,league,{uses})).query)
    assert.deepEqual(enabled,uses===''?[]:[{id:usesId,value:{min:uses??10}}])
  }
  assert.throws(()=>plan(s,league,{uses:-1}))
  assert.equal(s.uses,10)
  assert.equal(remainingUses('3 次剩餘使用次數（碑牌）'),3)
  assert.equal(remainingUses('剩餘使用次數: 4'),4)
  assert.equal(remainingUses('Uses Remaining: 3/10'),3)
  assert.equal(remainingUses('5 Uses Remaining\n3 Uses Remaining'),null)
  assert.deepEqual(tabletCost(f.offerTablet,25),{uses:10,cost:2.5})
  assert.deepEqual(tabletCost({properties:['剩餘0次使用次數']},25),{uses:0,cost:null})
  assert.deepEqual(tabletCost({},25),{uses:null,cost:null})
  const missing=analyze(f.tablet.split('\n剩餘')[0],tw)
  assert.equal(missing.uses,null)
  assert.deepEqual(filters(plan(missing,league).body.query),[])
})
test('裝備品質零與缺值、手填與不限均保留原品質',()=>{
  for(const quality of [null,0,23]){
    const text=quality==null?f.gear.replace(/^品質:.*\n/m,''):f.gear.replace('+0%','+'+quality+'%')
    const s=analyze(text,tw)
    assert.equal(s.originalQuality,quality)
    const before=s.item?.quality
    for(const invalid of [-1,1000,1.5])assert.throws(()=>plan(s,league,{quality:invalid}),/數值/)
    for(const v of [0,'20',23,'']){
      const q=plan(s,league,{quality:v}).body.query
      assert.deepEqual(q.filters.type_filters?.filters.quality,v===''?undefined:{min:Number(v)})
      assert.equal(s.originalQuality,quality)
      assert.equal(s.item?.quality,before)
    }
  }
})
test('國際服只組官網搜尋，繁英 T15 與碑牌條件可用',async()=>{
  const intl=await openMarket(2,read,'intl')
  for(const text of [f.stone,f.english,f.tablet,f.tabletEn,f.gear]){
    const s=analyze(text,intl)
    const job=plan(s,'Conquerors of Wraeclast',s.originalQuality===0?{quality:'20'}:{})
    assert.equal(job.realm,'intl')
    assert.equal(new URL(publicLink(job)).origin,'https://pathofexile2.com')
    if(s.tablet)assert.equal(filters(job.body.query)[0].value.min,10)
    else if(s.waystone)assert.deepEqual(s.waystone.values,expected)
    else assert.equal(job.body.query.filters.type_filters.filters.quality.min,20)
  }
})
