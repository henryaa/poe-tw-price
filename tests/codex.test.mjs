import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {damage,findAffinity,searchDrops,selectedTalents} from '../docs/codex.mjs'
const data=JSON.parse(readFileSync(new URL('../docs/data/codex.json',import.meta.url),'utf8'))
test('掉落圖鑑保留同名紀錄，區分機率基準、文字保底和未提供',()=>{
  assert.equal(data.items.length,1221)
  assert.equal(new Set(data.items.map(i=>i.en)).size,1205)
  assert.equal(data.groups.length,13)
  assert.equal(searchDrops(data,{mode:'numeric'}).length,27)
  assert.equal(searchDrops(data,{mode:'guarantee'}).length,3)
  const t=searchDrops(data,{query:'時空之物'})[0]
  assert.equal(t.mode,'guarantee')
  assert.equal(t.rate,null)
  assert.match(t.source,/Last Flame/)
  const item=searchDrops(data,{query:'蒼白王諭'})[0]
  assert.equal(item.rate,14)
  assert.equal(item.mode,'pool')
  assert.equal(item.tw,'蒼白君主的號令')
  assert.equal(searchDrops(data,{query:'Headhunter',mode:'unknown'})[0].rate,null)
  assert.match(searchDrops(data,{query:'Bloodvial of Sevira'})[0].source,/聖物室/)
  assert.ok(data.items.every(i=>!['price','d','e'].some(k=>k in i)))
})
test('親和依完整詞綴 ID 或名稱對應並標註數字差異',()=>{
  const rows=data.affinities
  assert.equal(data.meta.affinityVersion,'1.2.0')
  assert.equal(new Set(rows.map(a=>a.id)).size,97)
  for(const a of rows){
    assert.equal(a.steps.length,{lesser:3,moderate:5,greater:7}[a.tier])
    assert.equal(a.stepsEn.length,a.steps.length)
    assert.ok(a.steps.every(s=>s.length>0))
    assert.equal(findAffinity(rows,a.id),a)
    assert.equal(findAffinity(rows,null,'賦予'+a.name),a)
  }
  assert.equal(findAffinity(rows,'explicit.stat_1867001943'),undefined)
  assert.equal(findAffinity(rows,'explicit.stat_1867001943|2').tag,'冰冷')
  assert.deepEqual(findAffinity(rows,null,'Moderate Flow Affinity').revised,[3,4])
})
test('乘區與條件逐列計算，未符合者保留理由',()=>{
  const mods=[
    ['all',[],'increased',60],['elemental',[],'increased',30],['cold',['spell'],'more',20],
    ['all',[],'less',10],['all',[],'reduced',15],['cold',['attack'],'more',20],['physical',[],'more',300]
  ]
  const r=damage(100,'cold',['spell'],mods)
  assert.equal(r.increased,75)
  assert.ok(Math.abs(r.total-189)<1e-8)
  assert.equal(r.rows[6].matches,false)
  assert.deepEqual(r.rows[5].missing,['attack'])
  assert.equal(damage(100,'physical',[],[['all',[],'reduced',130]]).total,0)
  assert.equal(damage(0,'physical',[],[]).total,0)
  assert.equal(damage(100,'physical',[],[['all',[],'less',110]]),null)
  assert.equal(damage(NaN,'physical',[],[]),null)
})
test('讀取 1_0 節點，捨棄異版、覆寫與非現用武器組，不異動角色資料',()=>{
  const profile={tree:'1_0',weapon:'I',nodes:['2645','12799','59372','2645']}
  const before=structuredClone(profile)
  const spec={localName:'Spec',getElementsByTagName(k){
    if(k==='WeaponSet2')return [{getAttribute:()=> '12799'}]
    if(k==='Override')return [{getAttribute:()=> '59372'}]
    return []
  }}
  assert.deepEqual(selectedTalents(data,profile,spec),['2645'])
  assert.deepEqual(profile,before)
  assert.equal(selectedTalents(data,{...profile,tree:'0_5'},spec),null)
  assert.equal(selectedTalents(data,profile,null),null)
  const stats=data.talents['2645'][1]
  assert.equal(damage(100,'physical',['mace'],stats).total,100)
  assert.equal(damage(100,'physical',['mace','stunned'],stats).total,120)
})
