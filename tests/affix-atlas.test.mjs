import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,analyze,formatQueryBody,plan} from '../docs/analysis.mjs'
import {affixIndex,findAffixes,scopedAffixes,extraRow,equivalentKinds} from '../docs/affixes.mjs'
import {examples} from '../docs/core.mjs'
import {tierRanges} from '../docs/tiers.mjs'
import {equipmentData} from '../docs/equipment.mjs'
const read=p=>readFile(new URL('../docs/'+p,import.meta.url))
const tw=await openMarket(2,read),idx=affixIndex(tw.db.trade)
const item=id=>idx.byId.get(id),league='標準模式'
const resist='explicit.stat_2923486259'
const job=(raw,id)=>plan(analyze(raw,tw),league,{custom:[extraRow(item(id))]})
test('詞譜與台服完整 ID 相符，增幅使用 rune，無其他市場或一代的專用代碼',async()=>{
  assert.deepEqual([...idx.byId.keys()].sort(),Object.keys(idx.atlas.entries).sort())
  assert.equal(idx.atlas.topics.length,54)
  assert.equal(idx.byId.size,7152)
  assert.equal(idx.kinds.length,10)
  assert.ok(!idx.kinds.includes('augment'))
  for(const realm of ['cn','tencent','zh-CN']){
    let reads=0
    await assert.rejects(openMarket(2,()=>{reads++},realm),/無法確認交易市場/)
    assert.equal(reads,0)
  }
  const intl=await openMarket(2,read,'intl')
  const foreign=affixIndex(intl.db.trade)
  assert.ok(!foreign.atlas)
  assert.ok(!affixIndex((await openMarket(1,read)).db.trade).atlas)
  const other=foreign.rows.find(r=>!item(r.id))
  assert.throws(()=>plan(analyze('藍玉戒指',tw),league,{custom:[extraRow(other)]}),/台服交易代碼/)
  assert.ok(!foreign.byId.has('fractured.stat_2954116742|14777'))
  assert.throws(()=>analyze('Rarity: Rare\nRuby',tw),/國際服/)
})
test('混沌抗性可切換五種已知機制，碼、語義、查價目標分開核對',()=>{
  const variants=equivalentKinds(idx,resist)
  assert.deepEqual(variants.map(v=>v.kind),['explicit','fractured','crafted','rune','desecrated'])
  for(const r of variants){
    assert.deepEqual(r.topics,['混沌','抗性'])
    assert.equal(findAffixes(idx,r.id)[0],r)
    assert.ok(findAffixes(idx,'Chaos Resistance',r.kind).includes(r))
    const q=job('藍玉戒指',r.id)
    assert.equal(new URL(q.url).host,'pathofexile.tw')
    assert.equal(new URL(q.url).pathname.split('/')[1],'trade2')
    assert.deepEqual(formatQueryBody(q).query.stats[0].filters.map(f=>f.id),[r.id])
  }
  assert.deepEqual(equivalentKinds(idx,'pseudo.pseudo_total_life'),[])
})
test('複合詞以多標籤保留同一筆條件，同名未證實等價者不合併',()=>{
  const r=item('explicit.stat_3032590688')
  for(const t of ['攻擊','物理','傷害'])assert.ok(r.topics.includes(t))
  assert.ok(!r.topics.includes('法術'))
  assert.equal(r.ids.length,1)
  const duplicates=findAffixes(idx,'霸體').filter(x=>x.ambiguous)
  assert.ok(duplicates.length>=2)
  for(const row of duplicates)assert.deepEqual(row.ids,[row.id])
  assert.ok(scopedAffixes(idx.rows,'未知','').every(r=>r.topics.length===0))
})
test('戒指階級僅標示一般詞綴，無底材或偽屬性不推前後綴',async()=>{
  const db=equipmentData(JSON.parse(await read('data/equipment.json')))
  const ranges=tierRanges(db,tw.db.trade,['藍玉戒指'])
  const list=[item(resist),item('pseudo.pseudo_total_chaos_resistance'),item('fractured.stat_2923486259')]
  assert.deepEqual(scopedAffixes(list,'抗性','後綴',ranges),[item(resist)])
  assert.deepEqual(scopedAffixes(list,'抗性','前綴',ranges),[])
  assert.deepEqual(scopedAffixes(list,'','後綴',null),[])
})
test('引路石與珠寶只依台服對應查價，無碼原文可查閱且不送出',()=>{
  const raw='物品種類: 引路石\n稀有度: 稀有\n星隕\n引路石（階級 15）\n--------\n怪物發射2個額外投射物\n增加17%未知詞庫效果'
  const sheet=analyze(raw,tw)
  assert.equal(sheet.waystone.tier,15)
  assert.deepEqual(sheet.unmatched,['增加17%未知詞庫效果'])
  assert.ok(sheet.mods.length)
  assert.ok(!JSON.stringify(formatQueryBody(plan(sheet,league))).includes('未知'))
  const jewel=analyze('物品種類: 珠寶\n稀有度: 稀有\n無名\n紅寶石\n--------\n擊殺時恢復3%魔力（珠寶）',tw)
  assert.equal(jewel.base,'紅寶石')
  assert.ok(item('explicit.stat_1604736568').topics.includes('珠寶'))
  const gear=analyze(examples.稀有()+'\n+14 未來的未知屬性',tw)
  assert.ok(gear.unmatched.includes('+14 未來的未知屬性'))
  assert.ok(!JSON.stringify(formatQueryBody(plan(gear,league))).includes('未知'))
})
test('表缺失時退回原詞庫，仍可查原台服底材',async()=>{
  const market=await openMarket(2,p=>p.includes('affix-tw')?Promise.reject(Error()):read(p))
  assert.equal(affixIndex(market.db.trade).byId.size,7152)
  assert.equal(new URL(plan(analyze('粗製弓',market),league).url).hostname,'pathofexile.tw')
})

test('全量台服詞條均有主題，保留高位分類與獨立機制，三筆不完整資料僅供查閱',()=>{
  assert.equal(idx.rows.length,7122)
  assert.deepEqual(idx.atlas.pending,[])
  assert.equal(scopedAffixes(idx.rows,'未知','').length,0)
  for(const key of idx.atlas.topics)assert.ok(scopedAffixes(idx.rows,key,'').length,key)
  const sheet=analyze('藍玉戒指',tw)
  let review=0
  for(const r of idx.rows){
    assert.ok(r.topics.length,r.id)
    assert.ok(!r.noChinese||r.note?.hint,r.id)
    assert.ok(r.english||r.note?.reference,r.id)
    const build=()=>plan(sheet,league,{custom:[extraRow(r)]})
    if(r.note?.review){
      assert.throws(build,/僅供查閱/)
      review++
    }else{
      const q=formatQueryBody(build()).query
      assert.deepEqual(q.stats.flatMap(g=>g.filters.map(f=>f.id)),r.ids)
    }
  }
  assert.equal(review,3)
  const ruby=item('fractured.stat_264262054|9')
  assert.deepEqual(scopedAffixes(findAffixes(idx,'紅玉之遺','fractured'),'遺產',''),[ruby])
  assert.deepEqual(ruby.topics,['遺產'])
  assert.equal(item('pseudo.pseudo_number_of_empty_prefix_mods').topics.includes('詞綴與製作'),true)
  assert.ok(findAffixes(idx,'命定 盛怒','rune').some(r=>r.id==='rune.stat_10502714'))
})
test('譯名提示和跨機制英文參照能查找，不能作為同 ID 雙語佐證',()=>{
  const hint=findAffixes(idx,'緋紅密林')[0]
  assert.equal(hint.id,'explicit.stat_2862642443')
  assert.equal(hint.bilingual,false)
  const ref=findAffixes(idx,'Allocates Bravado','fractured')[0]
  assert.equal(ref.id,'fractured.stat_2954116742|14777')
  assert.equal(ref.english,'')
  assert.equal(ref.bilingual,false)
  for(const [id,text] of idx.atlas.aliases)assert.ok(findAffixes(idx,text).includes(item(id)),id)
})
