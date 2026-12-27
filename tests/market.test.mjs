import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {analyze,openMarket,plan,allRows,markStat,statTiers,publicLink} from '../docs/analysis.mjs'
import {examples} from '../docs/core.mjs'
const db={}, clips={}
const read=name=>readFile(new URL('../docs/'+name,import.meta.url))
for(const game of [1,2]){
  const fixtures=JSON.parse(await readFile(new URL('./fixtures/poe'+game+'.json',import.meta.url)))
  db[game]=await openMarket(game,read)
  assert.equal(fixtures.length,game===1?12:17)
  for(const {name,text,expected} of fixtures){
    clips[name]=text
    test('PoE '+game+' 原版查詢 · '+name,()=>{
      const s=analyze(text,db[game])
      assert.ok(s && !s.simple)
      const q=plan(s,'標準模式')
      // 舊快照把國際服專用頭盔增幅列為停用。台服現在保留辨識文字，不輸出該列。
      if(game===2&&name==='helmet-rare-kamasan-tiara-01'){
        const group=expected.request.query.stats[0]
        const id='rune.stat_995044379'
        assert.equal(group.filters.find(r=>r.id===id).disabled,true)
        assert.equal(Object.hasOwn(db[2].db.trade.atlas.entries,id),false)
        assert.ok(s.recognizedOnly.some(t=>t.includes('裝備的頭盔每有3物品護甲')))
        group.filters=group.filters.filter(r=>r.id!==id)
      }
      assert.deepEqual(JSON.parse(JSON.stringify({api:q.op==='search'?'trade':'bulk',request:q.body})),expected)
      assert.equal(new URL(publicLink(q)).host,'pathofexile.tw')
    })
  }
  test('PoE '+game+' 物品查價切換藍金，預設、傳奇與通貨維持原條件',()=>{
    for(const clip of ['藍玉戒指',examples.稀有(game),examples.傳奇(game),examples.通貨(game)]){
      const sheet=analyze(clip,db[game])
      const query=rarity=>plan(sheet,'標準模式',{rarity})
      const original=query().body
      for(const rarity of ['magic','rare','magic']){
        const job=query(rarity)
        if(sheet.bulk||sheet.unique){assert.deepEqual(job.body,original);continue}
        const target=job.body.query.filters.type_filters.filters.rarity
        assert.equal(target.option,rarity)
        assert.deepEqual(JSON.parse(new URL(publicLink(job)).searchParams.get('q')).query.filters.type_filters.filters.rarity,target)
      }
      assert.deepEqual(query('').body,original)
    }
  })
  test('PoE '+game+' 直接輸入傳奇名稱只在唯一底材時帶入底材',async()=>{
    const rows=JSON.parse(await read('data/finder.json'))[game].flatMap(group=>group[3])
    const names=new Map()
    for(const [base,name] of rows)if(name){
      if(!names.has(name))names.set(name,new Set())
      names.get(name).add(base)
    }
    for(const [name,bases] of names){
      const sheet=analyze(name,db[game])
      const job=plan(sheet,'標準模式')
      const q=job.body.query
      assert.equal(q.name,name)
      if(bases.size>1){
        assert.equal(sheet.base,'',name)
        assert.equal(q.type,undefined,name)
        assert.equal(JSON.parse(new URL(publicLink(job)).searchParams.get('q')).query.type,undefined,name)
      }
    }
    assert.equal(plan(analyze('獵首',db[game]),'標準模式').body.query.type,game===2?'重革腰帶':'皮革腰帶')
  })
  test('PoE '+game+' 手動貼上與通貨交換',()=>{
    const s=analyze(examples.通貨(game),db[game])
    assert.equal(s.stack,3)
    assert.deepEqual(plan(s,'標準模式').body.query.want,['divine'])
    const multi=plan(s,'標準模式',{currency:'multi'})
    assert.deepEqual(multi.body.query.have,game===2?['exalted','chaos']:['chaos'])
    assert.deepEqual(JSON.parse(new URL(multi.url).searchParams.get('q')).exchange,multi.body.query)
    assert.throws(()=>plan(s,'標準模式',{currency:'divine'}))
    assert.equal(analyze('獵首',db[game]).base,game===1?'皮革腰帶':'重革腰帶')
    assert.throws(()=>analyze('私人文字\n這是第二行',db[game]))
    assert.throws(()=>analyze(examples.傳奇(game)+'\n'+examples.通貨(game),db[game]))
  })
}
const case2=(name,opts)=>analyze(clips[name],db[2],opts)
test('固定底材、類別切換及自訂容差',()=>{
  const s=case2('boots-rare-luxurious-slippers-01')
  assert.equal(plan(s,'標準模式').body.query.filters.type_filters.filters.category.option,'armour.boots')
  s.preset.filters.searchRelaxed.disabled=true
  assert.equal(plan(s,'標準模式').body.query.type,'奢華便鞋')
  const wide=case2('boots-rare-luxurious-slippers-01',{tolerance:25})
  const min=v=>plan(v,'標準模式').body.query.stats[0].filters.find(x=>x.id.includes('pseudo_total_elemental_resistance')).value.min
  assert.ok(min(wide)<min(s))
})
test('雙重汙染、褻瀆階級、插槽和能量護盾',()=>{
  const s=case2('helmet-rare-kamasan-tiara-01')
  assert.equal(s.corrupted,true)
  assert.ok(s.isDouble)
  const eq=plan(s,'標準模式').body.query.filters.equipment_filters.filters
  assert.equal(eq.es.min,475)
  assert.equal(eq.rune_sockets.min,3)
  assert.ok(allRows(s).some(r=>statTiers(r).includes('褻瀆 T1')))
  const stat=allRows(s).find(x=>s.mod.mechanismOptions(x,s.item).includes('desecrated'))
  markStat(s,stat,'desecrated')
  assert.equal(stat.disabled,false)
  assert.ok(plan(s,'標準模式').body.query.stats.some(group=>group.filters.some(f=>!f.disabled && f.id?.startsWith('desecrated.'))))
})
test('未鑑定候選保持未鑑定，不能把不相干的文字變為品名',()=>{
  const name='jewel-unique-unid-sapphire-01'
  const s=case2(name)
  assert.deepEqual(s.variants.map(v=>v.name),['巨光譜','嗓音'])
  const chosen=case2(name,{candidate:s.variants[0].refName})
  const q=plan(chosen,'標準模式')
  assert.equal(q.body.query.name,'巨光譜')
  assert.equal(q.body.query.type,'藍寶石')
  assert.equal(q.body.query.filters.misc_filters.filters.identified.option,'false')
  assert.equal(plan(case2(name,{candidate:'任意輸入'}),'標準模式').body.query.name,undefined)
})
test('雙幣與上架時間、隱私和範圍驗證',()=>{
  const s=case2('spear-rare-soaring-spear-01')
  const result=plan(s,'標準模式',{currency:'divine_exalted',listed:'1day',status:'available'})
  assert.deepEqual(result.coins,['divine','exalted'])
  assert.equal(result.body.query.filters.trade_filters.filters.indexed.option,'1day')
  assert.equal(result.body.query.filters.equipment_filters.filters.pdps.min,319)
  assert.equal(result.body.query.status.option,'available')
  assert.ok(!publicLink(result).includes('disabled%22%3Atrue'))
  assert.throws(()=>plan(s,'../../foo'))
  const row=allRows(s).find(s=>!s.disabled&&s.roll)
  row.roll.min=30;row.roll.max=20
  assert.throws(()=>plan(s,'標準模式'))
})
test('二代一般複製文字的生命及屬性',()=>{
  const s=analyze(examples.稀有(2),db[2])
  assert.ok(allRows(s).some(r=>r.tradeId.includes('pseudo.pseudo_total_life')))
  assert.ok(allRows(s).some(r=>r.tradeId.includes('pseudo.pseudo_total_dexterity')))
})

test('只輸入名稱含一般與符鍛，貼完整傳奇各自保留指定版本',()=>{
  for(const base of ['征服者鎧甲','符鍛征服者鎧甲']){
    const text='物品種類: 胸甲\n稀有度: 傳奇\n岡姆的壯志\n'+base+'\n--------\n物品等級: 80'
    const q=plan(analyze(text,db[2]),'標準模式').body.query
    assert.equal(q.name,'岡姆的壯志')
    assert.equal(q.type,base)
  }
  assert.equal(analyze('雷霆步伐',db[2]).base,'鉚釘長靴')
  assert.equal(analyze('永恆鬥爭',db[1]).base,'')
})
