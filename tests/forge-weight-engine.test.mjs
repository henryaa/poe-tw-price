import test from 'node:test'
import assert from 'node:assert/strict'
import {eligible,routes,simulate,step} from '../docs/forge-engine.mjs'

const mod=(group,weight,extra={})=>({id:group,group,side:'P',tier:1,level:40,weight,...extra})
const state=(goals,mods=[])=>({level:81,rarity:'rare',mods,goals})
const prices={崇高石:1,高階崇高石:2,完美崇高石:4,左旋提升之兆:1,右旋提升之兆:1,
 神經催化劑:.2,催化喜悅之兆:1,混沌石:2,左旋抺除之兆:1}
const trials=30000,seed=309771
const settings={trials,seed,limit:1}
const near=(observed,expected,n=trials)=>{
 const band=5*Math.sqrt(expected*(1-expected)/n)+1/n
 assert.ok(Math.abs(observed-expected)<band,`實測 ${observed} 未落在 ${expected} ± ${band}`)
}
const a=mod('A',2,{tags:['mana']}),b=mod('B',3),c=mod('C',5,{side:'S'})
const low=mod('A',11,{id:'A2',level:10,tier:2})
const lock=mod('L',1000000,{lock:true}),fracture=mod('F',500000,{fracture:true,side:'S'})
const s=state([a],[lock,fracture])
const pool=[a,b,c,low,lock,fracture,mod('X',90000,{level:82})]
const action=(s,pool,label)=>routes(s,pool,prices).find(r=>r.label===label)

test('完整詞池先檢查權重，定向、互斥、物等及指定第一手都不能掩蓋缺值',()=>{
 for(const weight of [null,undefined,0,-1,NaN,Infinity,'10']){
  const missing=[a,{...fracture,weight}]
  assert.deepEqual(eligible(missing,s.mods,'P',0),[])
  assert.deepEqual(routes(s,missing),[])
  assert.match(simulate(s,missing,prices,{first:'崇高石'}).error,/權重/)
 }
 assert.match(simulate(s,[],prices).error,/權重/)
 assert.equal(action(s,[a,{...fracture,weight:1}],'崇高石').p,1)
})

test('已佔用的高權重詞組與超物等詞不得擠占分母，低階目標接受高階',()=>{
 const normal=action(s,pool,'崇高石')
 assert.equal(normal.p,2/21)
 assert.equal(normal.branches[0].draw.sum,21)
 assert.equal(action(state([low],s.mods),pool,'崇高石').p,13/21)
 assert.equal(action(s,pool,'左旋提升之兆 → 崇高石').p,2/16)
 assert.equal(action(s,pool,'高階崇高石').p,2/10)
 assert.equal(routes(s,pool).some(r=>r.branches.some(br=>br.remove)),false)
 near(simulate(s,pool,prices,{...settings,directed:false}).rate,normal.p)
})

test('保詞、破裂、定向預兆及高階門檻同時生效，單步和連續策略抽樣均重現',()=>{
 const r=action(s,pool,'左旋提升之兆 → 高階崇高石')
 assert.equal(r.p,2/5)
 assert.equal(r.risk,0)
 assert.equal(r.cost,3)
 assert.deepEqual(r.branches[0].draw.rows,[a,b])
 for(const p of [.1,.4,.9])assert.deepEqual(step(s,r,()=>p).mods.slice(0,2),s.mods)
 const options={...settings,grade:1,directed:true}
 const sim=simulate(s,pool,prices,options)
 near(sim.rate,r.p)
 assert.deepEqual(sim,simulate(s,pool,prices,options))
 near(simulate(s,pool,prices,{...settings,first:r.label}).rate,r.p)
 assert.equal(sim.mean,3)
})

test('催化倍率只改指定標籤，逐步抽樣及解析式分母一致',()=>{
 const boosted={...s,catalyst:{tag:'mana',name:'神經催化劑'},mult:3,quality:15}
 const r=routes(boosted,pool,prices).find(r=>r.cat&&r.needs.左旋提升之兆&&r.needs.高階崇高石)
 assert.equal(r.p,6/9)
 assert.equal(r.cost,5)
 const sim=simulate(boosted,pool,prices,{...settings,grade:1})
 near(sim.rate,r.p)
 assert.equal(sim.materials.神經催化劑,5)
})

test('封鎖高階後，最高可用的同階條目都留在該組分母',()=>{
 const blocked={...a,level:65,weight:900,blocks:['blocked']}
 const existing={...lock,grants:['blocked']}
 const same={...low,id:'A2-alt',weight:4}
 const p=[blocked,low,same,b]
 const st=state([low],[existing])
 const r=action(st,p,'左旋提升之兆 → 高階崇高石')
 assert.equal(r.p,15/18)
 near(simulate(st,p,prices,{...settings,grade:1}).rate,r.p)
})

test('定向混沌只控制移除端，各分支先算權重機率再平均，保詞不移除',()=>{
 const goal=mod('target',4)
 const keep={...lock,side:'S'},fixed={...fracture,side:'P'}
 const st=state([goal],[a,b,keep,fixed])
 const p=[a,b,goal,keep,fixed]
 const r=action(st,p,'左旋抺除之兆 → 混沌石')
 assert.deepEqual(r.branches.map(x=>x.draw.sum),[6,7])
 assert.equal(r.p,(4/6+4/7)/2)
 assert.equal(r.risk,0)
 near(simulate(st,p,prices,{...settings,chaos:true}).rate,r.p)
})

test('兩手達標要分別移除已命中的詞組權重，與兩種成功次序的機率和相符',()=>{
 const p=[a,b,mod('miss',5),c]
 const st=state([a,b])
 const expected=2/10*3/8+3/10*2/7
 const sim=simulate(st,p,prices,{...settings,limit:2,directed:true})
 near(sim.rate,expected)
 assert.equal(sim.wins+sim.timeout,sim.trials)
 assert.equal(sim.materials.左旋提升之兆,2)
 assert.equal(sim.mean,4)
})

test('魔法增幅受單側上限及完美門檻限制，移除低階時仍保留整組最高可用階',()=>{
 const high={...a,level:75,weight:0.5}
 const st={...state([high],[fracture]),rarity:'magic'}
 const p=[high,low,{...b,weight:1.5},{...c,weight:800}]
 const r=action(st,p,'完美增幅石')
 assert.equal(r.p,.25)
 assert.equal(r.branches[0].draw.sum,2)
 const sim=simulate(st,p,{完美增幅石:3},{...settings,grade:2})
 near(sim.rate,r.p)
 assert.equal(sim.mean,3)
 assert.equal(sim.materials.完美增幅石,1)
})
