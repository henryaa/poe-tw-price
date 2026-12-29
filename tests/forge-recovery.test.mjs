import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forgePool} from '../docs/forge-pool.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import {fits} from '../docs/forge-engine.mjs'
import {rescueRoutes,cutEstimate} from '../docs/forge-rescue.mjs'
import {recoveryForecast} from '../docs/forge-recovery.mjs'

const load=n=>JSON.parse(readFileSync(new URL('../docs/data/'+n+'.json',import.meta.url)))
const data=load('forge'),special=load('forge-special')
const cut='削切之兆 → 高階混沌石'
const normal='削切之兆 → 混沌石'
const light='光明之兆 → 無效石 → 高階崇高石'
const find=(rows,label,repair='')=>rows.find(r=>r.label===label&&r.repairLabel===repair)
function near(a,b){
 assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),String(a)+' != '+b)
}
function fixture(index){
 const {target,scope}=scoutExample(index,data)
 const s={...listingState(scope.rows[0].item,data,special,target.base),goals:target.goals}
 assert.ok(!s.block)
 const pool=forgePool(data,s.base,s.level)
 const goal=s.goals.find(g=>!s.mods.some(m=>fits(m,g)))
 const prices=scope.prices
 return {s,pool,goal,prices,run:options=>recoveryForecast(s,pool,prices,goal,options)}
}
test('沙誓便鞋：單手與三手、十一手的平均數包含未達標停手分支',()=>{
 const {s,pool,prices,run}=fixture(0)
 const snapshot=structuredClone(s)
 const a=rescueRoutes(s,pool,prices).find(a=>a.label===cut)
 const p=250/28050,q=16400/28050,fee=6.56*799+77
 const direct=find(run({limit:3}),cut)
 assert.equal(direct.firstP,p)
 assert.equal(direct.rate,p)
 assert.equal(direct.steps,1)
 assert.equal(direct.repair,0)
 near(direct.spend,fee)
 assert.match(direct.reason,/26.*冰冷抗性/)
 for(const limit of [2,3,11,100]){
  const row=find(run({limit}),cut,cut)
  const baseline=cutEstimate(a,limit)
  const n=(1-q**limit)/(1-q)
  near(row.canRepair,q)
  near(row.repeat,q)
  near(row.rate,n*p)
  near(row.steps,n)
  near(row.repair,n-1)
  near(row.spend,n*fee)
  near(row.repairSpend,(n-1)*fee)
  near(row.rate,baseline.rate)
  near(row.spend,baseline.spend)
  near(row.materials['削切之兆'],n)
  near(row.materials['高階混沌石'],n)
  assert.match(row.reason,/低於詞等 60/)
 }
 assert.deepEqual(s,snapshot)
 assert.deepEqual(run({limit:3,restart:99999}),run({limit:3,restart:null}))
})
test('赤紅項鍊：光明組合只付一次，後續削切可換級，低於 46 才能追加',()=>{
 const {run}=fixture(1)
 const rows=run({limit:3})
 const single=find(rows,light)
 const row=find(rows,light,normal)
 const first=18*799+351+18.8,fee=6.56*799+30.4,q0=2800/33000,q=32600/62800
 const repair=q0*(1+q)
 near(single.rate,3000/33000)
 near(row.repair,repair)
 near(row.rate,single.rate+repair*(3000/62800))
 near(row.firstCost,first)
 near(row.repairSpend,repair*fee)
 near(row.spend,first+repair*fee)
 near(row.materials['混沌石'],repair)
 near(row.materials['削切之兆'],repair)
 for(const key of ['光明之兆','無效石','高階崇高石'])assert.equal(row.materials[key],1)
 assert.match(row.reason,/低於詞等 46/)
 assert.ok(!rows.some(r=>r.needs['完美崇高石']&&r.repair>0))
 assert.equal(rows.filter(r=>r.needs['完美崇高石']).length,1)
})
test('惡毒長袍：24% 冰抗依表換得 16～19% 混沌抗性，階級已達標即停',()=>{
 const {s,run}=fixture(2)
 const row=find(run({limit:100}),'虛空熔劑')
 assert.equal(row.rate,1)
 assert.equal(row.firstP,1)
 assert.equal(row.steps,1)
 assert.equal(row.repair,0)
 assert.equal(row.repairSpend,0)
 assert.equal(row.spend,83.6)
 assert.deepEqual(row.materials,{'虛空熔劑':1})
 assert.match(row.reason,/24%冰冷抗性.*16～19%混沌抗性/)
 assert.equal(find(run({budget:83.59}),'虛空熔劑').spend,0)
 assert.equal(find(run({budget:83.6}),'虛空熔劑').rate,1)
 s.mods.find(m=>m.group==='ColdResistance').lock=true
 assert.ok(!find(run(),'虛空熔劑'))
})
test('預算先驗算整個組合，剛好足夠、未滿一手及不足下一手',()=>{
 const {run}=fixture(1)
 const first=18*799+351+18.8,fee=6.56*799+77
 const below=find(run({budget:first-.01}),light)
 assert.equal(below.steps,0)
 assert.equal(below.spend,0)
 assert.equal(below.rate,0)
 assert.deepEqual(below.materials,{})
 assert.equal(find(run({budget:first}),light).steps,1)
 assert.ok(!find(run({budget:first+fee-.01}),light,cut))
 const two=find(run({budget:first+fee}),light,cut)
 near(two.rate,3000/33000+2800/33000*3000/33000)
 assert.equal(two.maxRepairs,1)
 assert.equal(find(run({budget:first+fee*2}),light,cut).maxRepairs,2)
 assert.equal(find(run({budget:first+fee*2,limit:2}),light,cut).maxRepairs,1)
 assert.ok(run({limit:1}).every(row=>!row.repair))
})
test('缺價不當作零。無預算上限仍可算機率與數量，有上限則保留未知',()=>{
 const {run,prices}=fixture(1)
 delete prices['高階混沌石']
 const r=find(run({limit:3}),light,cut)
 assert.deepEqual(r.missing,['高階混沌石'])
 assert.equal(r.spend,null)
 assert.equal(r.repairSpend,null)
 assert.ok(r.steps>1&&r.rate>r.firstP)
 assert.ok(r.materials['高階混沌石']>0)
 assert.equal(find(run({budget:1e6}),light,cut).rate,null)
 assert.equal(find(run({budget:1e6}),light).spend,14751.8)
 delete prices['光明之兆']
 const open=find(run(),light)
 assert.equal(open.spend,null)
 assert.equal(open.firstCost,null)
 assert.equal(find(run({budget:1e6}),light).rate,null)
})
test('同級、保詞、其他已中目標與不可信權重不提供削切預測',()=>{
 for(const edit of [{level:60},{level:61},{lock:true},{level:null},{fracture:true}]){
  const {s,run}=fixture(0)
  Object.assign(s.mods.find(m=>m.group==='ColdResistance'),edit)
  assert.ok(!run().some(r=>r.needs['削切之兆']))
 }
 const {s,pool,run}=fixture(0)
 s.equal=true
 assert.deepEqual(run(),[])
 s.equal=false
 pool[0].manual=true
 assert.deepEqual(run(),[])
 pool[0].manual=false
 pool[0].weight=null
 assert.deepEqual(run(),[])
})
test('其他未達標目標不能計為指定詞命中，也不能當作可安全削掉的失誤',()=>{
 const {s,pool,run}=fixture(0)
 const base=find(run({limit:2}),cut,cut)
 // 將其他未命中目標加入；同一組的 T5、T4 冰抗等級 < 60，都須停手。
 const other=pool.find(m=>m.id==='ColdResist4')
 s.goals.push(other)
 const row=find(run({limit:2}),cut,cut)
 assert.equal(base.firstP,row.firstP)
 near(base.repair-row.repair,2000/28050)
 near(base.rate-row.rate,2000/28050*row.firstP)
})
test('全部輸出符合精確單輪介面，不接受非正手數、負預算、未核對或已完成',()=>{
 const {s,run,goal}=fixture(0)
 const rows=run({limit:15})
 assert.ok(rows.length>0)
 for(const row of rows){
  assert.equal(row.method,'exact')
  assert.ok(row.reason&&row.label&&row.warning&&row.needs&&row.materials&&Array.isArray(row.missing))
  near(row.repair,row.steps-1)
  near(row.spend,row.firstCost+row.repairSpend)
  assert.ok(row.firstP>0&&row.firstP<=row.rate&&row.rate<=1)
 }
 for(const opts of [{limit:0},{limit:-2},{limit:1.5},{budget:-1},{budget:NaN}])assert.deepEqual(run(opts),[])
 s.unknown=['不明']
 assert.deepEqual(run(),[])
 s.unknown=[]
 s.mods[3]=goal
 assert.deepEqual(run(),[])
})
