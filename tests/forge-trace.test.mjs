import test from 'node:test'
import assert from 'node:assert/strict'
import {simulate,routes} from '../docs/forge-engine.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}

// 採用可手算的合成詞池和單價，所有金額為 Ex。權重來自參數，不代表官方掉率。
const a={id:'A',group:'A',side:'P',tier:1,weight:1,level:30}
const low={...a,id:'A2',tier:2,level:1}
const b={...a,id:'B',group:'B'}
const s={base:'憶念之戒',level:81,rarity:'rare',mods:[],goals:[a]}
const prices={崇高石:1,無效石:3,混沌石:2,左旋提升之兆:1,高階崇高石:4,蛻變石:1,富豪石:1}
const cfg={seed:1,trials:1,limit:8,directed:false}
function check(state,pool,money,opts){
 const base=simulate(state,pool,money,opts)
 const {trace,...result}=simulate(state,pool,money,{...opts,trace:true})
 assert.equal(Object.hasOwn(base,'trace'),false)
 assert.deepEqual(result,base)
 assert.ok(trace)
 assert.deepEqual(trace,structuredClone(trace))
 return {trace,...base}
}
const run=(opts={},p=prices,pool=[low,a])=>check(s,pool,p,{...cfg,...opts})

test('一次失手後清位、重抽都算補救；命中當手仍計費，觸發當手排除',()=>{
 const {trace:t,spend}=run()
 assert.deepEqual(t.example.map(e=>[e.label,e.miss,e.clear,e.repair,e.hit]),[
  ['崇高石',true,false,false,0],['無效石',false,true,true,0],['崇高石',false,false,true,1]])
 assert.deepEqual(t.example[1].removed,['A2'])
 assert.deepEqual(t.example[2].gained,['A'])
 assert.deepEqual([t.repair,t.repairSpend,t.misses,t.losses,spend],[2,4,1,0,5])
 assert.equal(t.firstP,.5)
 assert.equal(t.firstCost,1)
 assert.deepEqual(t.firstNeeds,{崇高石:1})
})

test('連續失手不重疊加總，步數封頂與未完成輪次不被排除',()=>{
 const {trace:t}=run({seed:2})
 assert.deepEqual([t.repair,t.repairSpend,t.misses,t.losses],[4,8,2,0])
 const {trace:u,timeout,steps}=run({trials:8,limit:9},prices,[low])
 assert.deepEqual([timeout,steps,u.exampleSteps,u.example.length],[8,9,9,6])
 assert.deepEqual([u.misses,u.repair,u.repairSpend],[5,8,16])
 const mixed=run({trials:120,limit:3})
 assert.ok(mixed.wins>0&&mixed.timeout>0)
 assert.ok(Math.abs(mixed.trace.repair-(mixed.steps-1))<1e-12)
 assert.ok(Math.abs(mixed.trace.repairSpend-(mixed.spend-1))<1e-12)
})

test('選定混沌石時即使命中新詞，失去原達標詞後下一手仍算補救',()=>{
 const result=check({...s,mods:[a],goals:[a,b]},[b,a],prices,{...cfg,first:'混沌石'})
 const t=result.trace
 assert.deepEqual([t.firstLabel,t.firstP,t.firstCost],['混沌石',.5,2])
 assert.deepEqual(t.firstNeeds,{混沌石:1})
 assert.deepEqual(t.example[0].lostGoals,['A'])
 assert.deepEqual(t.example[0].gained,['B'])
 assert.deepEqual([t.example[0].before,t.example[0].after,t.example[1].repair],[1,1,true])
 assert.deepEqual([t.losses,t.misses,t.repair,t.repairSpend,result.wins],[1,0,1,1,1])
})

test('必要升階、已達標與單獨清位不會憑空產生抽詞失誤',()=>{
 const t=check({...s,rarity:'normal'},[b],prices,{...cfg,limit:1}).trace
 assert.ok(t.example[0].transition)
 assert.equal(t.misses,0)
 const clear=check({...s,mods:[low]},[a,low],prices,{...cfg,first:'無效石',limit:1}).trace
 assert.deepEqual([clear.firstP,clear.firstClearP,clear.firstKind,clear.misses,clear.repair],[0,1,'clear',0,0])
 const done=check({...s,mods:[a]},[a],prices,cfg).trace
 assert.deepEqual([done.firstP,done.firstCost,done.firstLabel,done.example],[null,null,'',[]])
})

test('自動定向首手與明選首手都採原始分母，單輪模擬結果不能充當首手機率',()=>{
 const pool=[a,{...b,weight:3}]
 const first='左旋提升之兆 → 高階崇高石'
 const action=routes(s,pool,prices).find(r=>r.label===first)
 for(const choice of [{directed:true,grade:1},{first},{opening:action}]){
  const {trace:t,rate}=run({...choice,limit:1},prices,pool)
  assert.equal(t.firstLabel,first)
  assert.equal(t.firstP,1/4)
  assert.notEqual(t.firstP,rate)
  assert.equal(t.firstCost,5)
  assert.deepEqual(t.firstNeeds,action.needs)
 }
})

test('預算拒絕的手不計入紀錄，缺補救單價不顯示免費',()=>{
 const limited=run({budget:1})
 assert.equal(limited.over,1)
 assert.deepEqual([limited.trace.example.length,limited.trace.repair,limited.trace.repairSpend],[1,0,0])
 const partial=run({},{崇高石:1})
 assert.equal(partial.trace.repairSpend,null)
 assert.equal(partial.trace.example[1].cost,null)
 assert.equal(partial.trace.firstCost,1)
 const noFunds=run({budget:0})
 assert.equal(noFunds.trace.firstCost,1)
 assert.deepEqual(noFunds.trace.example,[])
})

test('揭露的玩家情境與失敗清位費不冒充已驗證首手機率或固定費用',()=>{
 const mods=Array.from({length:5},(_,i)=>({...a,id:'m'+i,group:'m'+i,side:i<2?'P':'S'}))
 const x=check({...s,mods,bone:'古老的鎖骨',echo:true,revealChance:10},[a],
  {...prices,古老的鎖骨:5,深淵迴響之兆:1,光明之兆:2},{...cfg,limit:1})
 assert.equal(x.trace.firstP,null)
 assert.deepEqual(x.trace.firstNeeds,{古老的鎖骨:1,深淵迴響之兆:1})
 assert.equal(x.trace.firstCost,6)
 assert.equal(x.trace.example[0].cost,11)
})

test('社群戒指 500 輪 × 300 手，開關追蹤不影響勝負、開銷、材料和種子',t=>{
 const pool=forgePool(data,s.base,s.level)
 const goals=['Intelligence','ItemFoundRarityIncrease','IncreasedMana','ManaRegeneration','ItemFoundRarityIncreasePrefix']
  .map(group=>pool.find(m=>m.group===group&&m.tier===1))
 const state={...s,goals,mods:[{...goals[0],fracture:true},goals[1]]}
 const opts={grade:1,directed:true,seed:1789,limit:300,trials:500}
 const money=new Proxy({},{get:()=>1})
 const start=performance.now()
 const base=simulate(state,pool,money,opts)
 const split=performance.now()
 const {trace,...actual}=simulate(state,pool,money,{...opts,trace:true})
 t.diagnostic('一般 '+(split-start).toFixed(1)+' ms，含追蹤 '+(performance.now()-split).toFixed(1)+' ms')
 assert.deepEqual(actual,base)
 assert.ok(trace.repair>0&&trace.repair<=base.steps)
 assert.ok(trace.repairSpend>0&&trace.repairSpend<=base.spend)
 assert.ok(trace.example.length<=6)
 assert.deepEqual(trace,simulate(state,pool,money,{...opts,trace:true}).trace)
})
