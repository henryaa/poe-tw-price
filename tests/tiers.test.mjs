import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {analyze,openMarket,allRows,statTiers} from '../docs/analysis.mjs'
import {equipmentData,gearFromText,gearFromListing} from '../docs/equipment.mjs'
import {tierRanges,filterGrade,gradeGroups,rankNumbers,gradeStyle,tradeTier,listingGrade} from '../docs/tiers.mjs'
import {examples} from '../docs/core.mjs'
const read=name=>readFile(new URL('../docs/'+name,import.meta.url))
const db=equipmentData(JSON.parse(await read('data/equipment.json')))
const market=await openMarket(2,read)
const items=JSON.parse(await read('../tests/fixtures/poe2.json'))
const fixture=name=>items.find(it=>it.name.startsWith(name)).text
const gear=(text,game=2)=>gearFromText(text,game,db)
test('台服前綴、後綴、混合與沒有階級的詞綴',()=>{
  assert.equal(tradeTier('P3'),'前綴 T3')
  assert.equal(tradeTier('S9'),'後綴 T9')
  assert.equal(tradeTier('T10'),'T10')
  assert.equal(tradeTier(4),'T4')
  for(const s of ['U1','P0','-1','+4','iLvl82','S1<script>',''])assert.equal(tradeTier(s),'')
  assert.equal(listingGrade({label:'一般',tier:'P1/S3'},'Rare'),'前綴 T1 ＋ 後綴 T3')
  assert.equal(listingGrade({label:'一般'},'Magic'),'階級未知')
  assert.equal(listingGrade({label:'一般'},'Unique'),'')
  assert.equal(listingGrade({label:'固定'},'Rare'),'固定')
  assert.equal(gradeStyle('前綴 T10'),'known')
  assert.equal(gradeStyle('推定 前綴 T1'),'inferred')
})
test('遊戲實際詞綴優先，保留同一數值的不同來源與同一階級的多行',()=>{
  const t=fixture('boots-rare')
  for(const raw of [t,t.replaceAll('階層：','階級: ')]){
    const g=gear(raw)
    assert.equal(g.grades.find(l=>l.text.includes('移動速度')).label,'前綴 T2')
    assert.equal(g.grades.find(l=>l.text.includes('暈眩門檻')).label,'前綴 T3')
    assert.equal(g.grades.find(l=>l.text.includes('閃電和混沌')).label,'後綴 褻瀆 T1')
    assert.ok(!g.grades.some(l=>l.text.includes('rune')))
    const groups=gradeGroups(g.grades)
    assert.equal(groups.length,6)
    assert.equal(groups.filter(x=>x.text.includes('能量護盾')&&x.text.includes('暈眩門檻')).length,1)
    assert.deepEqual(rankNumbers(groups.map(x=>x.label)),['T1','T2','T3'])
    const s=analyze(raw,market)
    assert.ok(allRows(s).some(r=>statTiers(r)==='前綴 T3 ＋ 前綴 工藝 T3'))
    assert.ok(allRows(s).some(r=>statTiers(r)==='後綴 褻瀆 T1'))
  }
})
test('一般複製的戒指僅以對應底材和物等推定，不能借用一代、傳奇或越級',()=>{
  const raw=examples.稀有()
  const g=gear(raw)
  assert.deepEqual(g.grades.map(l=>l.label),['推定 前綴 T3','推定 後綴 T3','推定 後綴 T3'])
  const sheet=analyze(raw,market)
  assert.deepEqual(allRows(sheet).filter(r=>r.tag==='explicit').map(r=>filterGrade(r,sheet,g.grades)).sort(),g.grades.map(l=>l.label).sort())
  assert.ok(gear(raw,1).grades.every(l=>l.label==='階級未知'))
  assert.ok(gear(raw.replace('82','7')).grades.every(l=>l.label==='階級未知'))
  assert.equal(gear(raw.replace('稀有度: 稀有','稀有度: 傳奇')).grades.length,0)
  assert.equal(gear(raw.replace('藍玉戒指','未知戒指')).grades[0].label,'階級未知')
})
test('PoB 匯入排除固定詞綴。異常數值、催化劑與重複詞條維持未知',()=>{
  const raw='Rarity: RARE\nTest Ring\nSapphire Ring\nItem Level: 82\nImplicits: 1\n+20% to Cold Resistance\n+85 to maximum Life\n+27 to Dexterity'
  const g=gear(raw)
  assert.equal(g.grades.length,2)
  assert.equal(g.grades[0].label,'推定 前綴 T3')
  assert.equal(gear(raw.replace('85','5000')).grades[0].label,'階級未知')
  assert.equal(gear(raw.replace('Item Level:','Catalyst: test\nItem Level:')).grades[0].label,'階級未知')
  assert.equal(gear(raw+'\n+12 to Dexterity').grades.at(-1).label,'階級未知')
})
test('單件物品交易階級不從現裝或原本搜尋詞綴複製',()=>{
  const candidate={name:'測試',baseType:'奢華便鞋',rarity:'Rare',ilvl:'78',mods:[
    {label:'一般',text:'增加30%移動速度',tier:'P5'},
    {label:'一般',text:'+27 敏捷',tier:'S3'},
    {label:'合計',text:'+27 敏捷',tier:''}]}
  const g=gearFromListing(candidate,analyze(fixture('boots-rare'),market),db)
  assert.deepEqual(g.grades.map(l=>l.label),['前綴 T5','後綴 T3'])
})

test('進階範例移除階級後逐條回查，可推定者仍須與遊戲標記一致',()=>{
  const clean=s=>s.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g,'')
  let total=0,matched=0
  for(const {name,text} of items){
    const exact=gear(text)
    if(!exact?.grades?.length)continue
    const plain=gear(clean(text.replace(/^\{.*?\}\s*$/gm,'')).replace(/\n\n+/g,'\n'))
    if(!plain)continue
    for(const row of exact.grades){
      if(!/T\d+/.test(row.label))continue
      total++
      const inferred=plain.grades.find(x=>x.text===clean(row.text))
      if(!inferred?.label.startsWith('推定'))continue
      assert.equal(inferred.label.slice(3),row.label.replace(/(工藝|破裂|褻瀆) /,''),name+' '+row.text)
      matched++
    }
  }
  assert.equal(total,23)
  assert.ok(matched>=14)
})

test('選 T 級採用對應部位的完整數值，明確區分前後綴與合計參考',()=>{
  const make=(id,roll={})=>({tradeId:[id],roll})
  const ring=tierRanges(db,market.db.trade,['藍玉戒指'])
  const boots=tierRanges(db,market.db.trade,['Adherent Leggings','Ancient Leggings'])
  const life=make('explicit.stat_3299347043')
  assert.equal(ring(life)[0].min,120)
  assert.equal(boots(life)[0].min,140)
  assert.equal(boots(life)[0].max,159)
  assert.deepEqual(boots(make('pseudo.pseudo_total_life')),boots(life))
  const chaos=ring(make('explicit.stat_2923486259'))
  assert.deepEqual(chaos.map(t=>[t.min,t.max]),[[24,27],[20,23],[16,19],[12,15],[8,11],[4,7]])
  assert.equal(boots(make('pseudo.pseudo_increased_movement_speed'))[0].min,35)
  assert.deepEqual(ring(make('explicit.stat_3917489142')).filter(x=>x.tier==='T1').map(t=>t.kind),['前綴','後綴'])
})
test('缺少可靠階級時不借用其他詞綴或部位',()=>{
  const ring=tierRanges(db,market.db.trade,['藍玉戒指'])
  assert.equal(tierRanges(db,market.db.trade,['無此底材']),null)
  for(const id of ['implicit.stat_2923486259','desecrated.stat_2923486259','property.es','pseudo.pseudo_total_elemental_resistance','explicit.stat_2250533757'])
    assert.equal(ring({tradeId:[id],roll:{}}),undefined)
  assert.equal(ring({tradeId:['explicit.stat_2923486259'],roll:{tradeInvert:true}}),undefined)
})
