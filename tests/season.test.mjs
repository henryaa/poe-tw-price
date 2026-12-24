import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,analyze,allRows,plan,formatQueryBody,publicLink} from '../docs/analysis.mjs'
import {affixIndex,findAffixes,extraRow} from '../docs/affixes.mjs'
import {makeWatch,watchJob} from '../docs/watch.mjs'
import {mapSource,matchMap} from '../docs/atlas.mjs'
import {stashExpression} from '../docs/assist.mjs'

const read=p=>readFile(new URL('../docs/'+p,import.meta.url))
const f=JSON.parse(await readFile(new URL('fixtures/precision.json',import.meta.url)))
const market=await openMarket(2,read)
const index=affixIndex(market.db.trade)
const parse=(base,tail)=>analyze(base+'\n--------\n'+tail,market)
const filters=job=>formatQueryBody(job).query.stats.flatMap(g=>g.filters)
const league='瓦爾克拉斯征服者'

test('當季中英文代碼可選取，搜尋保留機制與原有優先順序',async()=>{
  const ids=market.db.trade.season.added.map(([id])=>id)
  assert.equal(new Set(ids).size,583)
  assert.ok(ids.every(id=>index.byId.has(id)))
  assert.equal(findAffixes(index)[0].id,'explicit.stat_3299347043')
  assert.equal(findAffixes(index,'賽季詞條')[0].mark,true)
  assert.equal(findAffixes(index,'賽季 熔爐印記','explicit').length,13)
  assert.equal(findAffixes(index,'血印','fractured').length,4)
  assert.equal(findAffixes(index,'Perfect Forgemark Jewellery','explicit')[0].id,'explicit.forgemarked|9')
  assert.ok(findAffixes(index,'地圖詞綴').length>=200)
  assert.equal(findAffixes(affixIndex((await openMarket(1,read)).db.trade),'賽季').length,0)
})
test('裝備標記、固定數字與浮動值，送出、分享與追價保留原代碼',()=>{
  const s=parse(f.gear,'完美熔爐標記（護甲）\n科馬凱的鮮血標記\n每10未保留的精魂，即增加15(12-16)%法術傷害')
  assert.ok(s.supplement.some(m=>m.id==='explicit.forgemarked|6'&&m.value===null))
  assert.ok(s.supplement.some(m=>m.id==='explicit.stat_2075618365'&&m.value===15))
  const id='explicit.forgemarked|11'
  assert.ok(!filters(plan(s,league)).some(m=>m.id===id))
  const job=plan(s,league,{custom:[extraRow(index.byId.get(id))]})
  assert.deepEqual(filters(job).find(m=>m.id===id),{id,value:{}})
  assert.deepEqual(JSON.parse(new URL(publicLink(job)).searchParams.get('q')).query.stats,formatQueryBody(job).query.stats)
  assert.ok(filters(watchJob(makeWatch(job,{title:'鮮血標記',coin:'divine',limit:5}))).some(m=>m.id===id))
  assert.ok(!parse(f.gear,'每11未保留的精魂，即增加15%法術傷害').supplement?.some(m=>m.id==='explicit.stat_2075618365'))
})
test('破裂、增幅及授予技能同時出現，不能漏掉技能代碼或重複加入',()=>{
  const s=parse(f.gear,'{ 已破裂 前綴 }\n高階熔爐標記 (護甲)\n--------\n命定: 增加等同於你3%最大能量護盾的異常狀態門檻 (rune)\n賦予技能: 等級 12 雷霆衝擊')
  const ids=[...allRows(s).flatMap(r=>r.tradeId||[]),...s.supplement.map(m=>m.id)]
  for(const id of ['fractured.forgemarked|5','rune.stat_2887309','skill.triggered_thunderous_impact'])
    assert.equal(ids.filter(x=>x===id).length,1)
  assert.doesNotThrow(()=>plan(s,league))
})
test('換界石勾選詞綴才加入查詢，保留階級與四維',()=>{
  const s=parse(f.stone,'怪物發射2個額外投射物\n玩家正在持續被時空鎖鏈詛咒\n怪物傷害穿透13%元素抗性')
  assert.equal(s.mods.length,3)
  const id='explicit.stat_1309819744'
  assert.equal(s.mods.find(m=>m.id===id).value,2)
  assert.deepEqual(filters(plan(s,league)),[])
  const job=plan(s,league,{mods:[{id,min:2}]})
  assert.deepEqual(filters(job),[{id,value:{min:2}}])
  assert.equal(job.body.query.filters.map_filters.filters.map_tier.min,15)
  assert.equal(job.body.query.filters.map_filters.filters.map_iir.min,28)
  assert.deepEqual(parse(f.stone,'未鑑定\n怪物發射2個額外投射物').mods,[])
})
test('碑牌固定詞綴與手填次數分離，倉庫書籤可排除危險地圖',()=>{
  const s=parse(f.tablet,'增加20%地圖內的怪物群大小')
  const m=s.supplement.find(m=>m.id==='implicit.stat_3035440454')
  assert.equal(m.value,null)
  const values=filters(plan(s,league,{mods:[{id:m.id}],uses:4}))
  assert.equal(values.find(r=>r.id==='pseudo.pseudo_number_of_uses_remaining').value.min,4)
  const re=stashExpression('額外投射物\n時空鎖鏈','none','',market.mod)
  assert.equal(matchMap(mapSource(f.stone+'\n怪物發射2個額外投射物',2).lines,re).excluded,1)
})
test('國際服英文換界石保留相同詞綴，英文書籤可檢查碑牌',async()=>{
  const intl=await openMarket(2,read,'intl')
  const s=analyze(f.english+'\n--------\nMonsters fire 3 additional Projectiles',intl)
  assert.equal(s.mods[0].id,'explicit.stat_1309819744')
  assert.equal(s.mods[0].value,3)
  assert.equal(mapSource(f.tabletEn,2).type,'Tablets')
  assert.equal(mapSource(f.english+'\nUnidentified',2).unid,true)
  assert.equal(mapSource(f.english,1),null)
})
test('僅已核實的同名神殿代碼合併，譫妄迷霧未能消歧時保留原文',()=>{
  const text='區域中譫妄之霧消散前額外持續4秒'
  const s=parse(f.stone,'地圖內含有額外的一個神殿\n'+text)
  assert.deepEqual(s.mods.map(m=>m.ids),[['explicit.stat_1468737867','explicit.stat_3042527515']])
  assert.deepEqual(s.unmatched,[text])
})
test('台服 T15 掛單的怪物抗性、門檻與負值，不能混入地圖四維',()=>{
  const s=parse(f.stone,'玩家-7%最大抗性\n+31%怪物元素抗性\n增加71%怪物異常狀態門檻\n增加64%怪物的暈眩門檻')
  assert.deepEqual(s.mods.map(m=>[m.id,m.value]),[
    ['explicit.stat_3376488707',-7],['explicit.stat_1054098949',31],
    ['explicit.stat_1994551050',71],['explicit.stat_4101943684',64]])
  assert.equal(s.waystone.values.map_rare_monsters,18)
})
