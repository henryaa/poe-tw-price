import test from 'node:test'
import assert from 'node:assert/strict'
import {repeatForecast} from '../docs/forge-repeat.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import {fits,routes} from '../docs/forge-engine.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}

const mod=(group,side='S',weight=1,level=60,tier=1)=>({group,id:group+tier,side,weight,level,tier})
const goal=mod('抗性'),bad=mod('抗性','S',3,30,2),kept=mod('護盾','P')
const pool=[goal,bad]
const s={base:'沙誓便鞋',level:82,rarity:'rare',mods:[{...kept,lock:true}],goals:[goal]}
const prices={崇高石:1,高階崇高石:2,完美崇高石:4,無效石:2,右旋廢止之兆:3,右旋抺除之兆:7,混沌石:1,右旋提升之兆:2}
const fix='右旋廢止之兆 → 無效石 → 崇高石',swap='右旋抺除之兆 → 混沌石'
const pick=(rows,label,repairLabel='')=>rows.find(r=>r.label===label&&r.repairLabel===repairLabel)
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-12*Math.max(1,Math.abs(y)),x+' ≠ '+y)

test('崇高失手後唯一後綴可安全無效，整組補救計一手，重買不計入',()=>{
 const row=pick(repeatForecast(s,pool,prices,goal,{limit:3,restart:100}),'崇高石',fix)
 assert.equal(row.method,'exact')
 assert.equal(row.firstP,.25)
 assert.equal(row.firstCost,1)
 close(row.rate,1-.75**3)
 close(row.repair,.75+.75**2)
 close(row.steps,1+row.repair)
 close(row.repairSpend,6*row.repair)
 close(row.spend,1+row.repairSpend)
 assert.deepEqual(row.materials,{崇高石:row.steps,無效石:row.repair,右旋廢止之兆:row.repair})
 const best=pick(repeatForecast(s,pool,prices,goal,{limit:2}),'崇高石','右旋廢止之兆 → 無效石 → 完美崇高石')
 assert.equal(best.rate,1)
 close(best.spend,1+.75*9)
})

test('預算在整組操作前檢查，缺價不當零，沒有補救額度時只留首手',()=>{
 const calc=(budget,p=prices)=>repeatForecast(s,pool,p,goal,{budget,limit:4})
 assert.equal(pick(calc(.99),'崇高石').steps,0)
 assert.equal(pick(calc(.99),'崇高石').spend,0)
 assert.equal(pick(calc(6.99),'崇高石',fix),undefined)
 close(pick(calc(7),'崇高石',fix).steps,1.75)
 close(pick(calc(13),'崇高石',fix).steps,2.3125)
 const missing=pick(calc(null,{...prices,無效石:0}),'崇高石',fix)
 assert.deepEqual(missing.missing,['無效石'])
 assert.equal(missing.spend,null)
 assert.equal(missing.repairSpend,null)
 close(missing.rate,1-.75**4)
 assert.equal(pick(calc(12,{...prices,無效石:null}),'崇高石',fix).rate,null)
 assert.equal(pick(calc(12,{}),'崇高石').rate,null)
})

test('混沌定向只控制移除，跨側和命中另一目標即停，分母含所有可能結果',()=>{
 const other=mod('體力','S',2),prefix=mod('閃避','P',2)
 const state={...s,mods:[kept,bad],goals:[goal,kept,other]}
 const rows=repeatForecast(state,[goal,bad,other,prefix,kept],prices,goal,{limit:3})
 const r=pick(rows,swap,swap)
 assert.equal(r.firstP,1/8)
 close(r.repair,3/8+(3/8)**2)
 close(r.rate,r.steps/8)
 close(r.spend,8*r.steps)
 assert.ok(!rows.some(r=>r.label==='混沌石'||r.label.includes('左旋抺除')))
 const aimed=pick(rows,'右旋廢止之兆 → 無效石 → 右旋提升之兆 → 崇高石',swap)
 close(aimed.firstP,1/6)
 close(aimed.repair,.5*(1+3/8))
 close(aimed.rate,1/6+aimed.repair/8)
})

test('保詞只約束操作，不能從隨機抽取中扣掉。破裂則確實排除',()=>{
 const protect=mod('火抗')
 for(const m of [{...protect,lock:true},protect]){
  const rows=repeatForecast({...s,mods:[...s.mods,m],goals:[goal,protect]},pool,prices,goal)
  assert.ok(rows.length)
  assert.ok(rows.every(r=>r.steps===1&&r.repair===0))
 }
 const fractured={...s,mods:[{...protect,fracture:true}]}
 const r=pick(repeatForecast(fractured,pool,prices,goal,{limit:2}),'崇高石','無效石 → 崇高石')
 assert.equal(r.repair,.75)
 assert.equal(r.spend,3.25)
 assert.equal(repeatForecast({...s,mods:[...s.mods,protect,bad],goals:[goal,protect]},pool,prices,goal).length,0)
})

test('普通升魔法後改用增幅，魔法升稀有後改用崇高，依物等套用各階門檻',()=>{
 const white={...s,rarity:'normal',mods:[]}
 const rows=repeatForecast(white,pool,{},goal,{limit:2})
 assert.equal(pick(rows,'蛻變石','無效石 → 增幅石').repair,.75)
 assert.equal(pick(rows,'完美蛻變石').firstP,1)
 const blue={...s,rarity:'magic'}
 const b=repeatForecast(blue,pool,{},goal,{limit:2})
 assert.equal(pick(b,'右旋加冕之兆 → 富豪石',fix).repair,.75)
 assert.equal(pick(b,'增幅石','右旋廢止之兆 → 無效石 → 增幅石').repair,.75)
 const low=mod('低等','S',1,20)
 const l=repeatForecast({...white,level:40,goals:[low]},[low],{},low)
 assert.deepEqual(l.map(r=>r.label),['蛻變石'])
})

test('缺權重、未知實物、特殊詞或對照樣本不發出精確路線',()=>{
 for(const state of [{...s,equal:true},{...s,unknown:['未知']},{...s,corrupted:true},{...s,mods:[goal]}])
  assert.deepEqual(repeatForecast(state,pool,prices,goal),[])
 for(const m of [{...bad,weight:null},{...bad,weight:0},{...bad,manual:true}])
  assert.deepEqual(repeatForecast(s,[goal,m],prices,goal),[])
 assert.deepEqual(repeatForecast(s,pool,prices,{...goal,genesis:true}),[])
 const r=pick(repeatForecast(s,[...pool,{...bad,genesis:true,weight:null}],prices,goal,{limit:1000}),'崇高石',fix)
 assert.ok(r.rate<1&&r.rate>.999999)
})

test('台服實物，符紋隱袍兩條破裂可定向換冰抗，昏暗涼靴須保電抗而不能如此重抽',()=>{
 for(const i of [0,2]){
  const {target,scope}=scoutExample(i,data)
  const state={...target,...listingState(scope.rows[0].item,data,special,target.base)}
  const g=state.goals.find(g=>!state.mods.some(m=>fits(m,g)))
  const p=forgePool(data,state.base,state.level)
  const rows=repeatForecast(state,p,scope.prices,g,{limit:3})
  if(!i){assert.deepEqual(rows,[]);continue}
  const a=routes(state,p,scope.prices).find(a=>a.label===swap)
  const row=pick(rows,swap,swap)
  close(row.firstP,a.p)
  close(row.rate,1-(1-a.p)**3)
  close(row.spend,a.cost*row.steps)
  assert.match(row.reason,/冰冷抗性/)
 }
})
