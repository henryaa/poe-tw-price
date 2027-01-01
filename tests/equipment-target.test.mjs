import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openMarket,analyze} from '../docs/analysis.mjs'
import {finderIndex,finderStats,findQuery} from '../docs/finder.mjs'
import {equipmentTarget,canSocket} from '../docs/equipment-target.mjs'
import data from '../docs/data/finder.json' with {type:'json'}
import poe1 from './fixtures/poe1.json' with {type:'json'}
import poe2 from './fixtures/poe2.json' with {type:'json'}

const read=f=>readFileSync(new URL('../docs/'+f,import.meta.url))
const markets={},indices={}
for(const game of [1,2]){
  const tw=await openMarket(game,read)
  const intl=await openMarket(game,read,'intl')
  markets[game]={tw,intl}
  indices[game]=finderIndex(game,data,tw.db.trade)
}
const resolve=(game,text,realm='tw')=>equipmentTarget(indices[game],analyze(text,markets[game][realm]))
const clip=(category,rarity,title)=>'Item Class: '+category+'\nRarity: '+rarity+'\n'+title+'\n--------\nItem Level: 82'
const fixture=(game,name)=>[null,poe1,poe2][game].find(x=>x.name===name).text

for(const [game,samples] of [[1,poe1],[2,poe2]]){
  const index=indices[game]
  test('PoE '+game+' 實物剪貼簿逐件匹配，稀有詞名不代替底材',()=>{
    let ok=0
    for(const {name,text} of samples){
      const sheet=analyze(text,markets[game].tw)
      const t=equipmentTarget(index,sheet)
      if(!/^(?:boots|amulet|belt|body|crossbow|focus|helmet|jewel|ring|spear|wand)-/.test(name)||name.includes('unid')){
        assert.equal(t,null,name)
        continue
      }
      assert.ok(t,name)
      assert.equal(t,index.targets[t.id])
      assert.equal(t.kind,sheet.unique?'unique':'base')
      assert.equal(t.base,sheet.base)
      assert.equal(t.name,sheet.unique?sheet.name:'')
      assert.equal(t.slot.type,sheet.item.category)
      const q=findQuery(index,'標準模式',t).body.query
      assert.equal(q.type,t.base)
      assert.equal(q.name,t.name||undefined)
      assert.equal(equipmentTarget(indices[3-game],sheet),null)
      ok++
    }
    assert.equal(ok,game===1?3:15)
  })

  test('PoE '+game+' 台服、國際服簡名與完整英文裝備使用同一索引物件',()=>{
    const base=game===1?'Leather Belt':'Heavy Belt'
    const hh=resolve(game,'獵首')
    assert.equal(hh.base,game===1?'皮革腰帶':'重革腰帶')
    assert.equal(resolve(game,'Headhunter','intl'),hh)
    assert.equal(resolve(game,clip('Belts','Unique','Headhunter\n'+base),'intl'),hh)
    const ring=resolve(game,'藍玉戒指')
    assert.equal(ring.kind,'base')
    for(const raw of ['Sapphire Ring',clip('Rings','Normal','Sapphire Ring'),clip('Rings','Rare','Hate Twirl\nSapphire Ring')]){
      assert.equal(resolve(game,raw,'intl'),ring)
    }
    assert.equal(resolve(game,'物品種類: 戒指\n稀有度: 魔法\n鐵的 藍玉戒指 之鷹\n--------\n物品等級: 82'),ring)
    assert.equal(resolve(game,'神聖石'),null)
    assert.equal(resolve(game,'Divine Orb','intl'),null)
  })

  test('PoE '+game+' 每個部位的符文插槽適用性與 finderStats 一致',()=>{
    for(const slot of index.slots.values()){
      const expected=finderStats(index,slot.target).byId.has('property.rune_sockets')
      assert.equal(canSocket(slot.target,game),expected)
      for(const t of index.targets.filter(x=>x.slot===slot))assert.equal(canSocket(t,game),expected,slot.code)
    }
  })
}

test('傳奇按底材保留符鍛版本與三色珠寶。簡名僅能用明確的同名全底材選項',()=>{
  const all=resolve(2,'岡姆的壯志')
  assert.equal(all.kind,'unique')
  assert.equal(all.base,'')
  assert.equal(resolve(2,"Kaom's Heart",'intl'),all)
  for(const [en,tw] of [['Conqueror Plate','征服者鎧甲'],['Runeforged Conqueror Plate','符鍛征服者鎧甲']]){
    const t=resolve(2,clip('Body Armours','Unique',"Kaom's Heart\n"+en),'intl')
    assert.equal(t.base,tw)
    assert.equal(t,resolve(2,'物品種類: 胸甲\n稀有度: 傳奇\n岡姆的壯志\n'+tw+'\n--------\n物品等級: 82'))
  }
  for(const [en,tw] of [['Ruby','紅寶石'],['Emerald','綠寶石'],['Sapphire','藍寶石']]){
    const t=resolve(2,clip('Jewels','Unique','Grand Spectrum\n'+en),'intl')
    assert.equal(t.base,tw)
    assert.equal(t.name,'巨光譜')
  }
  assert.equal(resolve(1,clip('Boots','Unique','Skyforth\nSorcerer Boots'),'intl').name,'空向')
})
test('跨部位同名時不猜測；英文原名與完整實物可消歧',()=>{
  assert.equal(resolve(2,'死亡之聲'),null)
  assert.equal(resolve(2,'Death Articulated','intl').base,'華麗護手')
  assert.equal(resolve(2,'Deathrattle','intl'),null)
  assert.equal(resolve(2,fixture(2,'focus-unique-deaths-knell-01')).ref,'Deathrattle')
  assert.equal(resolve(2,'詛咒之刃'),null)
  for(const [en,category,code] of [['Cursed Blade','雙手劍','weapon.twosword'],['Hexed Blade','匕首','weapon.dagger']]){
    const t=resolve(2,en,'intl')
    assert.equal(t.slot.code,code)
    assert.equal(resolve(2,'物品種類: '+category+'\n稀有度: 普通\n詛咒之刃\n--------\n物品等級: 82'),t)
  }
})
test('無法證實的底材、候選未鑑定物與非裝備不退回同名或同部位',()=>{
  const idx=indices[2],s=analyze(fixture(2,'jewel-unique-grand-spectrum-01'),markets[2].tw)
  const unid=fixture(2,'jewel-unique-unid-ruby-01')
  const candidate=analyze(unid,markets[2].tw).variants[0].refName
  assert.equal(equipmentTarget(idx,analyze(unid,markets[2].tw,{candidate})),null)
  for(const flags of [{base:'未知寶石'},{base:'紅寶石'},{base:''},{known:false},{unid:true},{bulk:true},{gem:true},
                      {tablet:true},{waystone:true},{map:true},{game:1},{kind:'通貨'}]){
    assert.equal(equipmentTarget(idx,{...s,...flags}),null)
  }
  assert.equal(resolve(2,clip('Belts','Unique','Headhunter\nLeather Belt'),'intl'),null)
  assert.equal(resolve(2,clip('Tablets','Unique','Anoint in Blood\nIrradiated Tablet'),'intl'),null)
  assert.equal(resolve(2,'未完成'),null)
  assert.equal(equipmentTarget(idx,null),null)
  assert.equal(equipmentTarget(null,s),null)
  assert.equal(canSocket(null,2),false)
})

test('台服同譯名底材依類別核對，國際服缺少對應英文目標時不假借另一種底材',()=>{
  const raw='物品種類: 十字弓\n稀有度: 普通\n緊繃十字弓\n--------\n物品等級: 83'
  assert.equal(resolve(2,raw).base,'緊繃十字弓')
  assert.equal(resolve(2,'Taut Crossbow','intl'),null)
  assert.equal(resolve(2,'Tense Crossbow','intl').ref,'Tense Crossbow')
  assert.equal(resolve(2,'緊繃十字弓','intl'),null)
  assert.equal(resolve(2,'雷霆步伐'),null)
})
