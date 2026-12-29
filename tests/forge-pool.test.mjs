import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forgeBases,forgePool,matchForgeMod} from '../docs/forge-pool.mjs'

const data=JSON.parse(readFileSync(new URL('../docs/data/forge.json',import.meta.url)))
const ring=forgePool(data,'憶念之戒',81)
const match=(text,side='S')=>matchForgeMod(ring,text,side)

test('CoE 填入按底材區分的普通詞綴權重，創生特殊詞保留辨識',()=>{
  assert.equal(data.weightMode,'community')
  assert.equal(data.weightVersion,'1.0.1.1')
  assert.equal(data.rows.length,1456)
  assert.equal(data.rows.filter(row=>row[5].length>1).length,206)
  assert.equal(data.rows.filter(row=>row[5].some(x=>!x[1].length)).length,7)
  const seen=new Set()
  for(const [index,bucket] of data.pools.entries()){
    const base=Object.keys(data.bases).find(key=>data.bases[key][1]===index)
    const all=forgePool(data,base,100)
    assert.equal(all.length,bucket.length)
    assert.equal(new Set(all.map(m=>m.id)).size,all.length)
    for(const m of [...all,...forgePool(data,base,100,true)]){
      seen.add(m.id)
      assert.ok((m.weight===null||m.weight>1) && ['P','S'].includes(m.side))
      assert.ok(m.level>=1 && m.tier>0 && m.group && m.label && m.text && m.min<=m.max)
      for(const part of m.parts){
        assert.ok(!part.text.includes('#'))
        assert.equal(part.label.split('#').length-1,part.bounds.length)
      }
    }
  }
  assert.equal(seen.size,data.rows.length)
  assert.ok(forgePool(data,'Fishing Rod',100).some(m=>m.label.includes('Fishing')))
})

test('traditional and English base lookup, no arbitrary same-name pool selection',()=>{
  const names=forgeBases(data)
  assert.equal(new Set(names).size,names.length)
  assert.ok(names.includes('憶念之戒'))
  assert.ok(names.includes('詛咒之刃（Cursed Blade）'))
  assert.equal(forgePool(data,'詛咒之刃',81).length,0)
  assert.deepEqual(forgePool(data,'Mnemonic Ring','81'),ring)
  const scratch=forgePool(data,'憶念之戒',81)
  scratch[0].lock=true
  assert.equal(forgePool(data,'憶念之戒',81)[0].lock,undefined)
  assert.equal(ring.length,200)
  for(const level of [null,0,101,70.5,'+1','81.5',true])assert.deepEqual(forgePool(data,'憶念之戒',level),[])
  for(const name of ['__proto__','不明',''])assert.deepEqual(forgePool(data,name,81),[])
})

test('tier ranks use the whole base before item level cutoffs',()=>{
  const low=forgePool(data,'憶念之戒',74)
  const mana=low.filter(m=>m.group==='IncreasedMana')
  assert.equal(Math.min(...mana.map(m=>m.tier)),2)
  assert.equal(matchForgeMod(low,'+175 最大魔力','P'),null)
  assert.equal(match('＋175（165–179） 最大魔力','P').tier,1)
  assert.equal(match('增加 67% 魔力回復率').tier,1)
  assert.equal(match('增加 53% 魔力回復率').tier,2)
  assert.ok(match('增加 53% 魔力回復率').tags.includes('mana'))
})

test('fracture and advanced lines require unambiguous side, bounds and tier',()=>{
  const intelligence=match('{ 破裂後綴 (階級: 1) }\n+32(31-33) 智慧 (破裂)')
  assert.equal(intelligence.id,'Intelligence8')
  assert.equal(match('+32 to Intelligence (fractured)').id,intelligence.id)
  assert.equal(match('增加 18(15-18)% 物品稀有度').group,'ItemFoundRarityIncrease')
  assert.equal(match('增加 18(16-19)% 找到的物品稀有度','P').group,'ItemFoundRarityIncreasePrefix')
  assert.equal(match('增加 18(16-19)% 物品稀有度'),null)
  assert.equal(match('增加 18% 地圖內找到的物品稀有度'),null)
  for(const text of ['+34 點智慧','{ 前綴 }\n+32 點智慧','{ 後綴 (階級: 2) }\n+32 點智慧',
    '{ 工藝後綴 }\n+32 點智慧','+32 智慧 (精髓)','-32 智慧',''])assert.equal(match(text),null)
  assert.equal(matchForgeMod([...ring,intelligence],'+32 點智慧','S'),null)
})

test('hybrid is one mod, both lines required, order and original bounds respected',()=>{
  const hybrid=match('增加 5% 照亮範圍\n增加 10(8-12)% 魔力回復率')
  assert.equal(hybrid.id,'LightRadiusAndManaRegeneration1')
  assert.equal(hybrid.parts.length,2)
  assert.equal(match('增加 10(8-12)% 魔力回復率'),null)
  assert.equal(match('增加 10% 魔力回復率'),null)
  assert.equal(match('{ 後綴 }\n增加 10(10-19)% 魔力回復率').id,'ManaRegeneration1')
  const bow=forgePool(data,'信徒之弓',81)
  const m=matchForgeMod(bow,'增加 17% 物理傷害\n+18 命中值 (部分)','P')
  assert.equal(m.id,'LocalIncreasedPhysicalDamagePercentAndAccuracyRating1')
  assert.equal(matchForgeMod(bow,m.text,'P'),m)
})

test('two damage rolls are independently bounded, trade average preserves half points',()=>{
  const m=match('攻擊附加 22(21-24) 至 33(32-37) 冰冷傷害','P')
  assert.equal(m.tier,1)
  assert.deepEqual([m.min,m.max],[26.5,30.5])
  assert.equal(m.tradeId,'explicit.stat_4067062424')
  assert.equal(match('攻擊附加 25 至 32 冰冷傷害','P'),null)
})

test('spell families preserve granted and blocking tags separately from mod tags',()=>{
  const pool=forgePool(data,'刺鼻法杖',81)
  const fire=pool.find(m=>m.id==='GlobalFireSpellGemsLevelWeaponPrefix1')
  const cold=pool.find(m=>m.id==='GlobalColdSpellGemsLevelWeaponPrefix1')
  assert.ok(fire.tags.includes('fire') && cold.tags.includes('cold'))
  assert.ok(fire.grants.some(tag=>cold.blocks.includes(tag)))
  assert.ok(cold.grants.some(tag=>fire.blocks.includes(tag)))
})

test('all enabled mod rows round trip from advanced Traditional Chinese rolls on each distinct base pool',()=>{
  let count=0
  for(const index of data.pools.keys()){
    const base=Object.keys(data.bases).find(key=>data.bases[key][1]===index)
    const pool=forgePool(data,base,100)
    for(const m of pool){
      const lines=m.parts.map(part=>{
        let n=0
        return part.label.replace(/#/g,()=>{
          const [lo,hi]=part.bounds[n++]
          return lo===hi?String(lo):lo+'('+lo+'-'+hi+')'
        })
      })
      const text=['{ '+(m.side==='P'?'前綴':'後綴')+' }',...lines].join('\n')
      assert.equal(matchForgeMod(pool,text,m.side)?.id,m.id,base+' '+text)
      count++
    }
  }
  assert.equal(count,10436)
})
