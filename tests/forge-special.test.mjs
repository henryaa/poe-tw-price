import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forgeSpecial,forgeVeiled} from '../docs/forge-special.mjs'

const load=name=>JSON.parse(readFileSync(new URL('../docs/data/'+name+'.json',import.meta.url),'utf8'))
const data=load('forge-special')
const ring=level=>forgeSpecial(data,'憶念之戒',level)
const mind=rows=>rows.find(r=>r.essence==='完美心智精髓')

test('完美心智精髓使用台服名稱及 ModItem 群組，僅供指定來源',()=>{
  const m=mind(ring(81))
  assert.equal(m.group,'MaximumManaIncreasePercent')
  assert.equal(m.side,'P')
  assert.equal(m.id,'EssenceIncreasedManaPercent1')
  assert.equal(m.mode,'replace')
  assert.deepEqual([m.min,m.max,m.level,m.tier,m.weight],[4,6,72,1,0])
  assert.equal(m.text,'增加4～6%最大魔力')
  assert.equal(m.tradeId,'explicit.stat_2748665614')
  assert.ok(m.tags.includes('mana'))
  assert.deepEqual(m,mind(forgeSpecial(data,'Mnemonic Ring',81)))
  assert.ok(!mind(ring(71)))
  assert.ok(mind(ring('72')))
  assert.ok(!mind(forgeSpecial(data,'粗製弓',81)))
})

test('魔法升稀有與移除新增分流，保留天然同組關係',()=>{
  const normal=ring(81).find(x=>x.essence==='心智精髓')
  assert.equal(normal.mode,'upgrade')
  assert.equal(normal.group,'IncreasedMana')
  assert.deepEqual([normal.min,normal.max],[80,89])
  assert.notEqual(normal.group,mind(ring(81)).group)
  assert.equal(ring(81).find(x=>x.essence==='浮誇精髓').mode,'replace')
  assert.ok(!ring(81).some(x=>x.essence in data.unsupported))
  const light=forgeSpecial(data,'粗製弓',81).find(x=>x.essence==='高階電能精髓')
  assert.ok(light.text.includes('至'))
  const [a,b]=light.parts[0].bounds
  assert.deepEqual([light.min,light.max],[(a[0]+b[0])/2,(a[1]+b[1])/2])
})

test('依底材標籤辨識長杖、細杖及同名異類底材',()=>{
  const attack=base=>forgeSpecial(data,base,81).some(m=>m.essence==='完美戰鬥精髓')
  assert.ok(attack('亙古細杖'))
  assert.ok(!attack('灰燼長杖'))
  assert.deepEqual(forgeSpecial(data,'詛咒之刃',81),[])
  assert.ok(forgeSpecial(data,'詛咒之刃（Cursed Blade）',81).length)
  assert.equal(forgeSpecial(data,'緊繃十字弓',81).length,forgeSpecial(data,'Taut Crossbow',81).length)
  for(const l of [0,-1,100.1,NaN,null,Infinity,101,'12.5'])assert.deepEqual(ring(l),[])
  for(const b of ['wrong','__proto__',null])assert.deepEqual(forgeSpecial(data,b,81),[])
})

test('褻瀆特殊詞無自然權重，名稱解析不借用其他來源的交易碼',()=>{
  const rows=forgeVeiled(data,'憶念之戒',81)
  assert.ok(rows.some(m=>m.text==='13～17%閃電和混沌抗性'))
  assert.ok(rows.every(x=>x.veiled&&x.weight===0&&!x.essence&&x.mode==='reveal'))
  assert.ok(rows.every(x=>!x.tradeId||x.tradeId.startsWith('desecrated.stat_')))
  assert.ok(forgeVeiled(data,'憶念之戒',1).every(m=>m.level<=1))
  assert.deepEqual(forgeVeiled(data,'不存在的部位',81),[])
  assert.ok(!rows.some(x=>x.id.includes('Wand')))
  for(const pool of new Set(Object.values(data.bases).map(b=>b[2]))){
    const base=Object.keys(data.bases).find(b=>data.bases[b][2]===pool)
    for(const m of forgeVeiled(data,base,100)){
      for(const part of m.parts){
        assert.ok(/\p{Script=Han}/u.test(part.text))
        if(part.label.includes('暫譯'))assert.equal(part.tradeId,'')
      }
    }
  }
})

test('所有底材皆可解析，保證詞來源、交易碼和數字均可核對',()=>{
  const tw=load('poe2'),seen=new Set()
  const tradeIds=new Set([...Object.values(tw.stats).flat(),...tw.tradeExtra.map(a=>a[0])])
  for(const [en,[,kind]] of Object.entries(data.bases)){
    const rows=forgeSpecial(data,en,100)
    assert.equal(rows.length,data.classes[kind].length)
    assert.equal(new Set(rows.map(x=>x.id)).size,rows.length)
    for(const x of rows){
      seen.add(x.essence)
      assert.equal(tw.items[x.essence][0],'交換')
      assert.ok(tradeIds.has(x.tradeId))
      assert.ok(x.group&&['P','S'].includes(x.side)&&x.weight===0)
      assert.ok(Number.isFinite(x.min)&&x.min<=x.max)
      assert.ok(!/undefined|#|NaN/.test(x.text))
      assert.ok(/\p{Script=Han}/u.test(x.label))
    }
  }
  assert.equal(seen.size,72)
  const before=mind(ring(81))
  before.tags.push('mutation')
  before.parts[0].bounds[0][0]=999
  assert.ok(!mind(ring(81)).tags.includes('mutation'))
  assert.equal(mind(ring(81)).parts[0].bounds[0][0],4)
})
