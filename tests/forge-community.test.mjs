import test from 'node:test'
import assert from 'node:assert/strict'
import {forgePool,weightScenario,matchForgeMod} from '../docs/forge-pool.mjs'
import {readForgeItem} from '../docs/forge-item.mjs'
import {routes,simulate,eligible} from '../docs/forge-engine.mjs'
import d from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}
const base='憶念之戒',p=forgePool(d,base,81)
const find=key=>p.find(x=>x.id===key)
test('物等 81 普通池與創生來源分離，保留正常回魔，不以整族刪除',()=>{
 for(const [name,normal,genesis] of [[base,200,77],['Heavy Belt',137,78],['Jade Amulet',207,0],['Grasping Mail',328,79]]){
  const r=forgePool(d,name,name==='Grasping Mail'?100:81)
  const a=forgePool(d,name,name==='Grasping Mail'?100:81,true)
  assert.deepEqual([r.length,a.length],[normal,genesis],name)
  assert.ok(r.every(m=>m.weight>1&&!m.genesis))
  assert.ok(a.every(m=>m.genesis&&m.weight==null&&!r.some(t=>t.id===m.id)))
 }
 assert.equal(p.filter(m=>m.group==='ManaRegeneration').length,6)
 assert.equal(p.filter(m=>m.side==='P').length,100)
 assert.equal(p.filter(m=>m.side==='S').length,100)
})
test('版本差異依底材保留，修正 1.0.1 區間與權杖',()=>{
 assert.equal(find('ChaosResist6').weight,250)
 assert.equal(find('AddedLightningDamage9').weight,200)
 assert.equal(find('LifeRegeneration7').weight,800)
 assert.equal(forgePool(d,'Heavy Belt',81).find(m=>m.id==='LifeRegeneration7').weight,1000)
 assert.deepEqual([find('FireDamagePercent1').min,find('FireDamagePercent1').max,find('FireDamagePercent1').weight],[12,14,750])
 assert.equal(forgePool(d,'Jade Amulet',81).find(m=>m.id==='SpellDamage1').min,14)
 const staff=forgePool(d,'Aromatic Sceptre',81).filter(m=>m.id.startsWith('PuppetMasterChance'))
 assert.deepEqual(staff.map(m=>[m.side,m.level,m.weight,m.tier]),[['S',55,500,2],['S',75,500,1]])
})
test('創生實物可讀但一般通貨不能補回，同一物品等權對照亦排除特殊來源',()=>{
 const raw='物品種類: 戒指\n稀有度: 稀有\n星光\n憶念之戒\n--------\n物品等級: 81\n--------\n{ 前綴詞綴 }\n增加 8% 召喚物造成的傷害'
 const x=readForgeItem(raw,d,special)
 assert.equal(x.mods[0]?.id,'MinionDamage1')
 assert.equal(x.mods[0].genesis,true)
 assert.ok(!eligible(p,[],'',0).some(m=>m.id==='MinionDamage1'))
 assert.equal(routes({...x,mods:[],goals:x.mods},p).length,0)
 assert.equal(matchForgeMod(p,'增加 8% 召喚物造成的傷害','P'),null)
})
test('預設依分組和階級加權。舊版等權、自訂情境與社群分母不混用',()=>{
 const goals=['IncreasedMana12','ManaRegeneration6','ItemFoundRarityIncreasePrefix3']
 const s={level:81,mods:[{...find('Intelligence8'),fracture:true},find('ItemFoundRarityIncrease3')],goals:goals.map(find),rarity:'rare'}
 const ex=rows=>routes(s,rows,{崇高石:1}).find(x=>x.label==='崇高石')
 const a=ex(p)
 assert.equal(a.branches[0].draw.rows.length,189)
 assert.equal(a.branches[0].draw.sum,152200)
 assert.equal(a.p,3000/152200)
 assert.equal(ex(weightScenario(p,{IncreasedMana12:2000}).rows).p,4000/153200)
 assert.equal(ex(weightScenario(p,{IncreasedMana12:2000},true).rows).p,3/189)
 assert.equal(find('IncreasedMana12').weight,1000)
})
test('缺值停止推算，明確切換等權才允許抽取',()=>{
 for(const n of ['Golden Shield','Golden Flame','符煉苦難外衣']){
  const rows=forgePool(d,n,81),s={level:81,mods:[],goals:[rows[0]],rarity:'rare'}
  assert.ok(rows.length&&rows.every(m=>m.weight===null))
  assert.deepEqual(routes(s,rows),[])
  assert.match(simulate(s,rows,{}).error,/權重/)
  assert.ok(routes(s,weightScenario(rows,{},true).rows).length)
 }
})
