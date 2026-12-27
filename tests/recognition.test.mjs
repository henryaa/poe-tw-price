import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,analyze,allRows,plan,formatQueryBody} from '../docs/analysis.mjs'

const read=p=>readFile(new URL('../docs/'+p,import.meta.url))
const f=JSON.parse(await readFile(new URL('fixtures/precision.json',import.meta.url)))
const tw=await openMarket(2,read),intl=await openMarket(2,read,'intl')
const parse=(line,m=tw,base=f.gear)=>analyze(base+'\n--------\n'+line,m)
const filters=(sheet,options)=>formatQueryBody(plan(sheet,sheet.global?'Standard':'標準模式',options)).query.stats.flatMap(g=>g.filters)

test('新詞綴、增幅與授予技能進入原生查價列，保留真實數值與固定數字',()=>{
  for(const [text,id,v] of [
    ['增加20%傀儡大師的效果','explicit.stat_2692607668',20],
    ['每損失10%魔力，增加12%你身上的秘能波動效果','explicit.stat_4075649078',12],
    ['命定: 增加25%能量護盾充能率 (rune)','rune.stat_2863421619',25],
    ['賦予技能: 等級 12 動能過載','skill.kinetic_overload',12]
  ]){
    const s=parse(text),r=allRows(s).find(x=>x.tradeId.includes(id))
    assert.ok(r,text)
    assert.equal(r.roll.value,v)
    r.disabled=false
    assert.equal(filters(s).filter(x=>x.id===id).length,1)
    assert.ok(!s.supplement?.some(x=>x.id===id))
  }
})
test('技能選項 ID 與附魔定值不混用，命中後不重列未辨識',()=>{
  assert.deepEqual(filters(parse('全部靈魂抽取技能3等級')).map(f=>f.id),['explicit.stat_448592698|245'])
  const s=parse('在偷取額外火焰傷害時，會改為被一個隨機的阿茲莫里魂靈附身，持續20秒 (enchant)')
  const r=allRows(s).find(x=>x.tag==='enchant')
  r.disabled=false
  assert.deepEqual(filters(s),[{id:'enchant.stat_4029996157',disabled:false,value:{min:1,max:1}}])
  assert.deepEqual(s.unmatched,[])
})
test('台服只顯示國際服專屬詞原文，未知詞仍獨立，切換後重新按市場驗證',async()=>{
  const line='攻擊獲得等同於傷害15%的額外混沌傷害',id='explicit.stat_1288439911'
  const fallback=await openMarket(2,p=>p.includes('affix-tw')?Promise.reject(Error()):read(p))
  for(const market of [tw,fallback]){
    const s=parse(line,market)
    assert.deepEqual(s.recognizedOnly,[line])
    assert.ok(!allRows(s).some(r=>r.tradeId?.includes(id)))
    assert.ok(!JSON.stringify(plan(s,'標準模式').body).includes(id))
    assert.throws(()=>filters(s,{mods:[{id}]}),/台服交易代碼/)
  }
  const mixed=parse('你不受中毒影響\n增加20%傀儡大師的效果\n未來的未知詞綴5%')
  assert.deepEqual(mixed.recognizedOnly,['你不受中毒影響'])
  assert.deepEqual(mixed.unmatched,['未來的未知詞綴5%'])
  assert.ok(allRows(mixed).some(r=>r.tradeId.includes('explicit.stat_2692607668')))
  const global=parse(line,intl),r=allRows(global).find(x=>x.tradeId?.includes(id))
  r.disabled=false
  assert.equal(filters(global)[0].id,id)
  const valid=parse('增加20%傀儡大師的效果')
  const row=allRows(valid).find(r=>r.tag==='explicit')
  row.tradeId=[id];row.disabled=false
  assert.throws(()=>filters(valid),/台服交易代碼/)
})
test('舊複合疾風敘述不冒用點燃條件，兩行舊版腐化之血不套用過時數字',()=>{
  for(const text of ['可以被元素地面強化的疾風技能有7%機率\n視為受到感電地面強化',
    '可以被元素地面強化的疾風技能有：\n7%機率視為受到點燃地面強化、\n8%機率視為受到感電地面強化、\n9%機率視為受到冰緩地面強化']){
    const s=parse(text)
    assert.equal(s.recognizedOnly.length,1)
    assert.deepEqual(s.unmatched,[])
    assert.ok(!filters(s).some(r=>r.id==='explicit.stat_1555892157'))
  }
  const old='以此武器造成的暴擊會於擊中時\n施加等同於15%造成傷害的腐化之血'
  assert.equal(parse(old).recognizedOnly.length,1)
  const row=parse(old,intl).supplement[0]
  assert.equal(row.id,'explicit.stat_3731939127')
  assert.equal(row.value,null)
})
test('換界石國際服限定效果不混入台服，未知行保留',()=>{
  const line='Map contains a Bloodbound Feeder'
  const s=parse(line+'\n未知地圖效果5%',tw,f.stone)
  assert.deepEqual(s.recognizedOnly,[line])
  assert.deepEqual(s.unmatched,['未知地圖效果5%'])
  assert.deepEqual(filters(s),[])
  assert.equal(parse(line,intl,f.stone).mods[0].id,'explicit.stat_856054164')
})
test('國際服英文兩行天賦保留完整選項，國際服專屬工藝代碼不回流台服',()=>{
  const gear='Item Class: Boots\nRarity: Rare\nDusk Trail\nLuxurious Slippers\n--------\nItem Level: 80'
  const s=parse('Passives in Radius of Indomitable Will can be Allocated\nwithout being connected to your tree',intl,gear)
  assert.equal(s.supplement[0].id,'explicit.stat_2422708892|16498')
  const id='crafted.stat_2954116742|23537'
  assert.ok(intl.db.trade.validStat(id))
  assert.ok(!tw.db.trade.validStat(id))
})
