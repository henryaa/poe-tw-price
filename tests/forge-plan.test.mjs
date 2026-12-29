import test from 'node:test'
import assert from 'node:assert/strict'
import {planForge} from '../docs/forge-plan.mjs'
import {routes,simulate} from '../docs/forge-engine.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}

const mod=(id,weight=1,props={})=>({id,weight,group:id,side:'P',level:1,tier:1,...props})
const a=mod('a',2),b=mod('b',3),c=mod('c',1,{side:'S'})
const s={level:30,rarity:'rare',base:'測試戒指',goals:[a],mods:[]}
const prices={崇高石:1,左旋提升之兆:2,右旋提升之兆:2,無效石:1,混沌石:2,工藝:1}
const settings={seed:615,trials:100,limit:1}
const find=(plan,name='崇高石')=>plan.rows.find(r=>r.first===name)
const extra=(mods,fields={})=>({id:'bonus',label:'特殊工藝',reason:'固定加入',needs:{工藝:1},next:{...s,mods},...fields})

test('同一種子可重現，使用既有引擎實際勝率與含失敗的整輪平均支出推導成本',()=>{
 const opts={...settings,restart:4,spent:7,sale:29}
 const p=planForge(s,[a,b],prices,opts),row=find(p)
 assert.deepEqual(p,planForge(s,[a,b],prices,opts))
 const trial=simulate(s,[a,b],prices,{...settings,first:row.first,...row.policy})
 assert.equal(row.rate,trial.rate)
 assert.ok(row.rate>0&&row.rate<1)
 assert.equal(row.wins+row.timeout,100)
 assert.equal(row.mean,(100+row.timeout*4)/row.wins)
 assert.equal(row.total,row.mean+7)
 assert.equal(row.profit,29-row.total)
 assert.equal(row.materials.崇高石,1)
 assert.equal(find(planForge(s,[a,b],prices,settings)).mean,null)
 assert.equal(find(planForge(s,[a,b],prices,{...settings,restart:0})).mean,100/row.wins)
})

test('剩餘預算逐手核對，首手不夠時不消耗材料，已花費用不重複扣',()=>{
 const plan=(budget)=>find(planForge(s,[a],prices,{...settings,budget,spent:500}))
 assert.deepEqual(plan(0).materials,{})
 assert.equal(plan(.99).over,100)
 assert.equal(plan(.99).rate,0)
 assert.equal(plan(.99).mean,null)
 assert.equal(plan(1).rate,1)
 assert.equal(plan(1).total,501)
 assert.equal(planForge(s,[a],prices,{budget:-1}).rows.length,0)
})

test('缺價不換成零，無預算情境保留單輪勝率，設定預算則停算缺價路線',()=>{
 const partial=find(planForge(s,[a],{},settings))
 assert.equal(partial.rate,1)
 assert.equal(partial.mean,null)
 assert.deepEqual(partial.missing,['崇高石'])
 const budget=find(planForge(s,[a],{},{...settings,budget:10}))
 assert.equal(budget.rate,null)
 assert.equal(budget.mean,null)
 assert.deepEqual(budget.missing,['崇高石'])
})

test('特殊工藝必須有確定下一狀態；估算後續時扣除首手價格和步數，不能偷改目標',()=>{
 const st={...s,goals:[a,b]}
 const opts={...settings,limit:2,mode:'season',extra:[extra([a]),extra([],{label:'抽獎',next:null})]}
 const run=budget=>planForge(st,[a,b],prices,{...opts,budget})
 const plan=run(2)
 const row=plan.rows[0]
 assert.equal(row.first,'特殊工藝')
 assert.equal(row.mean,2)
 assert.equal(row.steps,2)
 assert.deepEqual(row.materials,{工藝:1,崇高石:1})
 assert.equal(plan.omitted,1)
 assert.equal(find(run(1),'特殊工藝').over,100)
 assert.equal(find(planForge(st,[a,b],prices,{...opts,limit:1}),'特殊工藝').timeout,100)
})

test('保詞及破裂不可由特殊工藝繞過，保守模式另保護已達標詞',()=>{
 for(const flag of ['lock','fracture']){
  const st={...s,mods:[{...c,[flag]:true}]}
  const p=planForge(st,[a,b,c],prices,{...settings,extra:[extra([a]),extra([c,a])]})
  assert.equal(p.omitted,flag==='lock'?1:2)
 }
 const st={...s,goals:[a,c],mods:[c]}
 const p=planForge(st,[a,b,c],prices,{...settings,mode:'safe',extra:[extra([a])]})
 assert.equal(p.omitted,1)
 assert.ok(p.rows.length&&p.rows.every(r=>!r.risk))
 assert.deepEqual(st.mods,[c])
})

test('賽季專屬目標需確定的工藝轉移，不能透過一般通貨抽取或無視未辨識詞',()=>{
 const season=mod('season',null,{season:true,lock:true})
 const st={...s,goals:[season]}
 const opts={...settings,mode:'season',extra:[extra([season])]}
 assert.equal(planForge(st,[a],prices,settings).rows.length,0)
 const p=planForge(st,[a],prices,opts)
 assert.equal(p.rows.length,1)
 assert.equal(p.rows[0].first,'特殊工藝')
 assert.equal(p.rows[0].rate,1)
 assert.equal(p.rows[0].mean,1)
 assert.equal(planForge({...st,unknown:['待核對']},[a],prices,opts).rows.length,0)
})

test('失手後重讀實物，原同組低階卡位改走清除再補，鎖定時無解',()=>{
 const low=mod('low',7,{tier:2,group:'a'})
 const st={...s,mods:[low]}
 const opts={...settings,limit:2,budget:2,restart:3}
 const clear=find(planForge(st,[a,low],prices,opts),'無效石')
 assert.ok(clear.rate>0)
 assert.deepEqual(clear.materials,{無效石:1,崇高石:1})
 assert.equal(clear.mean,(200+3*clear.timeout)/clear.wins)
 assert.match(planForge({...st,mods:[{...low,lock:true}]},[a,low],prices,opts).message,/保留詞/)
})

test('缺權重與無合法後續、達標、步數封頂分開；不將失敗判為免費完成',()=>{
 assert.match(planForge(s,[{...a,weight:null}],prices).message,/權重/)
 assert.equal(planForge({...s,mods:[a]},[a],prices).done,true)
 const st={...s,goals:[a,b]}
 const p=planForge(st,[a,b],prices,{...settings,restart:1})
 assert.ok(p.rows.every(r=>r.timeout===100&&r.mean===null))
 assert.match(p.message,/未觀察到/)
 const empty=planForge(s,[c],prices,{...settings,limit:3})
 assert.ok(empty.rows.every(r=>r.rate===0&&r.mean===null))
})

test('台服社群戒指詞池只列引擎支援的首手，五種模式可序列化供 worker 回傳',()=>{
 const pool=forgePool(data,'憶念之戒',81)
 const st={...s,base:'憶念之戒',level:81,goals:[pool.find(m=>m.id==='IncreasedMana12')]}
 const labels=new Set(routes(st,pool,prices).map(r=>r.label))
 for(const mode of ['cheap','safe','fast','merchant','season']){
  const p=planForge(st,pool,prices,{mode,limit:3,trials:8,sale:80})
  assert.ok(p.rows.length>1&&p.jobs>p.rows.length)
  assert.ok(p.rows.every(row=>labels.has(row.first)))
  assert.deepEqual(structuredClone(p),p)
 }
})
