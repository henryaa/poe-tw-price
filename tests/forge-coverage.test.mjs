import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {forgeBases,forgePool,weightScenario} from '../docs/forge-pool.mjs'
import {eligible} from '../docs/forge-engine.mjs'
import data from '../docs/data/forge.json' with {type:'json'}

const unknown=['Ethereal Blade','Fishing Rod','Golden Flame','Golden Shield','Keyblade','符煉苦難外衣']
const total=pool=>pool.reduce((n,m)=>n+m.weight,0)
test('用內部代碼核實兩種能量之刃與現行符煉制裁者外衣，避免同名跨武器套用',()=>{
 const one=forgePool(data,'Energy Blade One Handed',100)
 const two=forgePool(data,'Energy Blade Two Handed',100)
 assert.deepEqual([one.length,total(one),two.length,total(two)],[161,109795,161,109705])
 assert.ok(one.some(m=>m.id==='LocalAddedPhysicalDamage1'))
 assert.ok(!two.some(m=>m.id==='LocalAddedPhysicalDamage1'))
 assert.deepEqual(forgePool(data,'Energy Blade',100),[])
 const jacket=forgePool(data,'符煉制裁者外衣',100)
 assert.deepEqual(jacket,forgePool(data,'Runemastered Reckoner Jacket',100))
 assert.deepEqual([jacket.length,total(jacket)],[152,121500])
 assert.ok(eligible(jacket,[],'P',50).every(m=>m.weight>1&&m.side==='P'))
 assert.ok(forgePool(data,'符煉苦難外衣',100).every(m=>m.weight===null))
})

test('逐一驗證所有底材與完整階級，缺值只限已知例外，不能混入占位權重',()=>{
 const names=forgeBases(data)
 assert.equal(names.length,1778)
 const absent=[]
 let valid=0,all=0
 for(const name of names){
  const pool=forgePool(data,name,100)
  assert.ok(pool.length,name)
  all+=pool.length
  const verified=pool.filter(m=>Number.isSafeInteger(m.weight)&&m.weight>1).length
  valid+=verified
  if(verified!==pool.length){
   absent.push(name)
   assert.ok(pool.every(m=>m.weight===null),name)
   assert.equal(weightScenario(pool).missing,pool.length)
   assert.deepEqual(eligible(pool,[],'',0),[])
  }
 }
 assert.deepEqual(absent.sort(),unknown)
 assert.deepEqual([valid,all],[262196,262845])
})

// 此摘要從經雜湊核對的本機 CoE 1.0.1.1 classmods 直接取得。按池號、詞 ID
// 排序，僅取 influence=6 的前後綴。1 一律轉 null。釣竿沒有對應類別，不列入摘要。
// 只保留摘要，測試不需下載快照，也不依賴私人目錄。
test('所有已對應詞池還原值與社群快照逐條一致，創生來源不進普通分母',()=>{
 assert.equal(data.weightHash,'69a7b9f5ec8d3623cee3132bdb6ea00ee355f71371b97a32686904dbd0537f62')
 const entries=[],allBases=Object.keys(data.bases)
 let extra=0
 for(const i of data.pools.keys()){
  const name=allBases.find(n=>data.bases[n][1]===i&&!data.unverifiedBases.includes(n))
  if(!name){
   assert.equal(i,data.bases['Fishing Rod'][1])
   assert.equal(data.pools[i].length,7)
   continue
  }
  const pool=forgePool(data,name,100),genesis=forgePool(data,name,100,true)
  extra+=genesis.length
  const ids=new Set(pool.map(m=>m.id))
  assert.ok(genesis.every(m=>m.genesis&&m.weight===null&&!ids.has(m.id)),name)
  for(const mod of pool.sort((a,b)=>a.id<b.id?-1:1))entries.push([i,mod.id,mod.weight])
 }
 assert.deepEqual([entries.length,entries.filter(x=>x[2]===null).length,extra],[10429,86,236])
 assert.equal(createHash('sha256').update(JSON.stringify(entries)).digest('hex'),
  '81fee29492487971f072dc59177c587fd61bf1241aa8c098901fe8c38ea562cc')
})

test('常用底材跨物等及通貨門檻保留相同階級權重，定向僅縮小分母',()=>{
 for(const [name,sum] of [['沙誓便鞋',109550],['赤紅項鍊',173700],['憶念之戒',166200]]){
  const full=forgePool(data,name,100)
  assert.equal(total(full),sum)
  for(const level of [35,44,50,70,81,84]){
   const pool=forgePool(data,name,level)
   assert.deepEqual(pool,full.filter(m=>m.level<=level))
   for(const floor of [0,35,44,50,70].filter(x=>x<=level)){
    const all=eligible(pool,[],'',floor),p=eligible(pool,[],'P',floor),s=eligible(pool,[],'S',floor)
    assert.ok(p.length&&s.length)
    assert.equal(total(p)+total(s),total(all))
    assert.deepEqual(p,all.filter(m=>m.side==='P'))
    assert.deepEqual(s,all.filter(m=>m.side==='S'))
   }
  }
 }
})
