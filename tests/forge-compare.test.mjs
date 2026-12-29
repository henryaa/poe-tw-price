import test from 'node:test'
import assert from 'node:assert/strict'
import {compareStarts} from '../docs/forge-compare.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}

const mod=(id,props={})=>({id,group:id,text:id+' 詞',weight:1,level:1,side:'P',tier:1,...props})
const a=mod('甲'),b=mod('乙'),c=mod('丙',{side:'S'}),other=mod('其他')
const state={base:'憶念之戒',level:30,rarity:'rare',mods:[a],goals:[a,b]}
const item=(id,price,patch={},pool=[a,b],extras=[])=>({id,price,state:{...state,...patch},pool,extras})
const prices={崇高石:1,左旋提升之兆:2,右旋提升之兆:2,無效石:2,混沌石:3,補救:4}
const compare=(x,opts={},p=prices)=>compareStarts([x],p,opts)[0]

test('先按含底成本排序，完整成品與零底價可比較，不更動傳入狀態與索引',()=>{
 const cases=[item(3,10),item(4,0),item(2,4,{mods:[a,b]}),item(6,null)]
 const before=structuredClone(cases)
 const rows=compareStarts(cases,prices,{buy:8})
 assert.deepEqual(rows.map(r=>r.id),[4,2,3,6])
 assert.deepEqual(rows.map(r=>r.total),[1,4,11,null])
 assert.equal(rows[0].matched,1)
 assert.deepEqual(rows[0].missing,['乙 詞'])
 assert.equal(rows[0].first,'崇高石')
 assert.deepEqual(rows[0].needs,{崇高石:1})
 assert.deepEqual(rows[0].materials,{崇高石:1})
 assert.equal(rows[1].mean,0)
 assert.equal(rows[1].rate,1)
 assert.equal(rows[1].saving,4)
 assert.equal(rows[2].saving,-3)
 assert.equal(rows[3].mean,1)
 assert.deepEqual(cases,before)
 assert.deepEqual(structuredClone(rows),rows)
})

test('總預算包含底價，差一點不能試作；底價未知時不視為免費',()=>{
 assert.equal(compare(item(1,5),{budget:6}).total,6)
 const tight=compare(item(2,5),{budget:5.99})
 assert.equal(tight.rate,0)
 assert.equal(tight.mean,null)
 assert.equal(tight.total,null)
 assert.match(tight.message,/預算/)
 assert.match(compare(item(3,6),{budget:5}).message,/底價超出/)
 assert.equal(compare(item(4,null),{budget:5}).rate,null)
 assert.equal(compare(item(5,0),{budget:0}).rate,0)
})

test('缺價保留缺少的材料名，有預算不得估成功率，不能用免費材料補齊',()=>{
 const missing=compare(item(1,3),{},{})
 assert.equal(missing.rate,1)
 assert.equal(missing.total,null)
 assert.equal(missing.mean,null)
 assert.ok(missing.missingPrices.includes('崇高石'))
 assert.equal(compare(item(1,3),{budget:4},{}).rate,null)
})

test('保留已達標詞和破裂，低階佔位時不得直接剝除保留詞，僅列不確定的補救首手',()=>{
 const low=mod('乙低',{tier:2,group:'乙'})
 const rescue={label:'特殊處理',p:.25,needs:{補救:2},cost:8,reason:'依實物核對',warning:'結果未確認'}
 const x=item(1,40,{mods:[a,low]},[a,b,low],[rescue])
 const r=compare(x)
 assert.equal(r.first,'特殊處理')
 assert.equal(r.firstP,.25)
 assert.equal(r.firstCost,8)
 assert.equal(r.rate,null)
 assert.equal(r.total,null)
 assert.equal(r.mean,null)
 assert.match(r.message,/25%.*8 Ex/)
 assert.equal(r.repairOnly,true)
 assert.equal(compare({...x,extras:[]}).first,'')
 assert.equal(compare({...x,extras:[{...rescue,p:null}]}).firstP,null)
 assert.equal(compare({...x,extras:[{...rescue,risk:1}]}).first,'')
})

test('確定補救可計入後續成本，禁止刪保詞、偷換目標或把隨機成功分支當確定',()=>{
 const low=mod('乙低',{tier:2,group:'乙'})
 const x=item(1,4,{mods:[a,low]})
 const fixed={label:'確定清位',p:1,needs:{補救:1},cost:4,next:{...state,goals:[a]}}
 const run=(patch={},options={})=>compare({...x,extras:[{...fixed,...patch}]},options)
 const r=run()
 assert.equal(r.total,9)
 assert.equal(r.mean,5)
 assert.deepEqual(r.materials,{補救:1,崇高石:1})
 assert.equal(run({},{budget:9}).rate,1)
 assert.equal(run({},{budget:8}).rate,0)
 assert.equal(run({p:.5}).total,null)
 assert.equal(run({next:{...state,mods:[]}}).first,'')
 assert.equal(run({next:{...state,level:42}}).first,'')
 assert.equal(run({needs:{},cost:null}).mean,null)
 assert.equal(run({needs:{},cost:6}).total,11)
})

test('補救列依首手成本排列，未確認擲值的 tierNext 不當作完整轉移',()=>{
 const low=mod('乙低',{tier:2,group:'乙'})
 const result={...state,mods:[a,b]}
 const repairs=[
  {label:'其他補救',needs:{補救:2},p:.2,cost:8},
  {label:'轉抗',needs:{補救:1},p:1,cost:4,tierNext:result}
 ]
 const r=compare(item(2,5,{mods:[a,low]},[a,b,low],repairs))
 assert.equal(r.rate,null)
 assert.equal(r.total,null)
 assert.equal(r.firstP,1)
 assert.deepEqual(r.repairs.map(v=>[v.label,v.p,v.cost]),[['轉抗',1,4],['其他補救',.2,8]])
})

test('不完整樣本不得給出完成總額，有限輪次獨立於候選輸入順序',()=>{
 const x=item(9,5,{},[a,b,other])
 const opts={budget:6}
 const first=compare(x,opts)
 assert.ok(first.rate>0&&first.rate<1)
 assert.equal(first.mean,null)
 assert.equal(first.total,null)
 assert.deepEqual(first,compareStarts([item(2,8),x],prices,opts).find(r=>r.id===9))
})

test('未辨識、缺權重、互斥和無目標保留原因，不沿用其他物等結果',()=>{
 const invalid=[item(1,1,{unknown:['待核']}),item(2,2,{},[{...b,weight:null}]),
  item(3,2,{mods:[a,a]}),item(4,8,{goals:[]}),item(5,3,{block:'已汙染'})]
 for(const r of compareStarts(invalid,prices)){
  assert.equal(r.rate,null)
  assert.equal(r.total,null)
  assert.ok(r.message)
 }
})

test('十筆台服社群戒指候選逐筆使用對應物等，固定種子輸出可供 worker 複製',t=>{
 const cases=Array.from({length:10},(_,id)=>{
  const level=81+id%3,pool=forgePool(data,'憶念之戒',level)
  const goals=['Intelligence','ItemFoundRarityIncrease','IncreasedMana'].map(group=>pool.find(m=>m.group===group&&m.tier===1))
  return item(id,20+id,{level,goals,mods:[{...goals[0],fracture:true},goals[1]]},pool)
 })
 // 測效能時採用合成單價，並非台服真實成交行情。
 const p=new Proxy({},{get:()=>1})
 const start=performance.now()
 const rows=compareStarts(cases,p,{budget:300,buy:200})
 t.diagnostic('十筆試算 '+(performance.now()-start).toFixed(1)+' ms')
 assert.equal(rows.length,10)
 assert.equal(new Set(rows.map(r=>r.id)).size,10)
 assert.ok(rows.every(r=>r.matched===2&&r.trials===128&&r.missing.length===1&&Number.isFinite(r.rate)))
 assert.deepEqual(structuredClone(rows),rows)
})
