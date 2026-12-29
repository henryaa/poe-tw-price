import test from 'node:test'
import assert from 'node:assert/strict'
import {repeatForecast} from '../docs/forge-repeat.mjs'
import {recoveryForecast} from '../docs/forge-recovery.mjs'
import {fits} from '../docs/forge-engine.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}

const sum=rows=>rows.reduce((n,x)=>n+x.p,0)
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-11,a+' ≠ '+b)
const pick=(rows,label,again='')=>rows.find(r=>r.label===label&&r.repairLabel===again)
const mod=(group,side='S',weight=1,level=60,tier=1)=>({id:group+tier,group,side,weight,level,tier})
const goal=mod('混抗'),low=mod('混抗','S',3,30,2),other=mod('火抗','S',2),cross=mod('生命','P',2)
const kept=mod('護盾','P'),pool=[goal,low,other,cross,kept]
const state={base:'沙誓便鞋',level:82,mods:[kept,low],goals:[goal,other,kept],rarity:'rare'}
const chaos='右旋抺除之兆 → 混沌石'
const prices={混沌石:1,右旋抺除之兆:2,崇高石:1,無效石:2}
function check(rows,g,p){
 assert.ok(rows.length)
 for(const r of rows){
  const {first,again}=r.outcomes
  near(sum(first),1-r.firstP)
  for(const x of [...first,...again]){
   assert.ok(p.includes(x.mod)&&!fits(x.mod,g)&&x.p>0)
   assert.equal(typeof x.retry,'boolean')
  }
  if(!r.repairLabel){
   assert.equal(r.maxRepairs,0)
   assert.deepEqual(again,[])
   assert.ok(first.every(x=>!x.retry))
  }else{
   near(sum(first.filter(x=>x.retry)),r.canRepair)
   if(r.repeat!=null)near(sum(again.filter(x=>x.retry)),r.repeat)
   if(r.rate!=null)near(r.rate,r.firstP+r.repair*(1-sum(again)))
  }
 }
}

test('混沌重抽保留完整新詞、原始權重與被移除後的剩餘詞，跨側及其他目標停手',()=>{
 const rows=repeatForecast(state,pool,prices,goal,{limit:5,budget:9,outcomes:true})
 check(rows,goal,pool)
 const row=pick(rows,chaos,chaos)
 assert.equal(row.maxRepairs,2)
 assert.deepEqual(row.outcomes.left,[kept])
 assert.equal(row.outcomes.rarity,'rare')
 assert.deepEqual(row.outcomes.first,[{mod:low,p:3/8,retry:true},{mod:other,p:2/8,retry:false},{mod:cross,p:2/8,retry:false}])
 assert.deepEqual(row.outcomes.again,row.outcomes.first)
 assert.equal(pick(rows,chaos).outcomes.first[0].retry,false)
 const missing=pick(repeatForecast(state,pool,{},goal,{outcomes:true,budget:9}),chaos,chaos)
 assert.equal(missing.maxRepairs,null)
 assert.equal(missing.rate,null)
})

test('稀有度依首手結果，連抽與有限上限分開，未開啟明細不輸出分支',()=>{
 const blue={...state,mods:[kept],goals:[goal,kept],rarity:'magic'}
 const rows=repeatForecast(blue,pool,prices,goal,{outcomes:true,continuous:true,limit:4})
 check(rows,goal,pool)
 assert.equal(pick(rows,'增幅石').outcomes.rarity,'magic')
 assert.equal(pick(rows,'富豪石').outcomes.rarity,'rare')
 assert.equal(rows.find(x=>x.continuous).maxRepairs,null)
 assert.equal(rows.find(x=>!x.continuous&&x.repairLabel).maxRepairs,3)
 const white={...blue,mods:[],rarity:'normal'}
 const r=pick(repeatForecast(white,pool,prices,goal,{outcomes:true,limit:1}),'蛻變石')
 assert.equal(r.outcomes.rarity,'magic')
 assert.deepEqual(r.outcomes.left,[])
 const plain=repeatForecast(blue,pool,prices,goal,{continuous:true,limit:4})
 assert.deepEqual(rows.map(({outcomes,...rest})=>rest),plain)
})

function fixture(i){
 const {target,scope}=scoutExample(i,data)
 const s={...listingState(scope.rows[0].item,data,special,target.base),goals:target.goals}
 const g=s.goals.find(g=>!s.mods.some(m=>fits(m,g)))
 const p=forgePool(data,s.base,s.level)
 return {s,g,p,run:opts=>recoveryForecast(s,p,scope.prices,g,opts)}
}
test('沙誓便鞋削切失手，最低詞等並列、其他目標都不能再削，單手也保留分支',()=>{
 const {s,g,p,run}=fixture(0)
 s.goals.push(p.find(m=>m.id==='ColdResist4'))
 const opts={limit:3,outcomes:true}
 const rows=run(opts)
 check(rows,g,p)
 const cut='削切之兆 → 高階混沌石'
 const row=pick(rows,cut,cut)
 assert.deepEqual(row.outcomes.left,s.mods.filter(m=>m.group!=='ColdResistance'))
 near(sum(row.outcomes.first.filter(x=>x.retry)),14400/28050)
 assert.ok(row.outcomes.first.some(x=>x.mod.level===60&&!x.retry))
 assert.equal(row.outcomes.first.find(x=>x.mod.id==='ColdResist4').retry,false)
 check(run({...opts,limit:1}),g,p)
 assert.deepEqual(rows.map(({outcomes,...rest})=>rest),run({limit:3}))
})

test('赤紅項鍊光明首手、普通削切補救各用自身分母，惡毒長袍確定轉抗沒有失誤',()=>{
 const {s,g,p,run}=fixture(1)
 const rows=run({limit:3,outcomes:true})
 check(rows,g,p)
 const row=pick(rows,'光明之兆 → 無效石 → 高階崇高石','削切之兆 → 混沌石')
 assert.deepEqual(row.outcomes.left,s.mods.filter(m=>!m.desecrated&&!m.veiled))
 near(sum(row.outcomes.first),1-3000/33000)
 near(sum(row.outcomes.again),1-3000/62800)
 near(sum(row.outcomes.again.filter(x=>x.retry)),32600/62800)
 const robe=fixture(2)
 const all=robe.run({limit:1,outcomes:true})
 check(all,robe.g,robe.p)
 assert.deepEqual(pick(all,'虛空熔劑').outcomes,{left:robe.s.mods.filter(m=>m.group!=='ColdResistance'),rarity:'rare',first:[],again:[]})
})
