import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}
import atlas from '../docs/data/affix-tw.json' with {type:'json'}
import {scoutExample} from '../docs/forge-bench.mjs'
import {scoutCandidates} from '../docs/forge-scout.mjs'
import {fitReport} from '../docs/forge-fit.mjs'
import {forgePool} from '../docs/forge-pool.mjs'

function replay(index){
 const {target,scope}=scoutExample(index,data)
 if(!index){
  // 2026-12-29 17:44:44 拾璞原生驗收 check.txt。僅保留裝備資料。
  scope.rows.push({amount:30,currency:'divine',units:1,item:{
   name:'苦痛 涼靴',base:'沙誓便鞋',baseType:'沙誓便鞋',ilvl:'82',rarity:'Rare',flags:['破裂'],
   mods:[['破裂','無法被冰凍','S1'],['一般','增加35%移動速度','P1'],['一般','+52最大能量護盾','P1'],
    ['一般','+32%閃電抗性','S3'],['一般','+25%混沌抗性','S1'],['褻瀆','增加100%能量護盾','P1']]
    .map(([label,text,tier])=>({label,text,tier}))}})
 }
 const {candidates,review}=scoutCandidates(target,scope,data,special,scope.prices,{atlas},{required:[],level:1})
 assert.deepEqual(review,[])
 return candidates.map(({state,pool,matched})=>{
  const before=structuredClone({state,pool})
  const result=fitReport(state,pool)
  assert.deepEqual({state,pool},before)
  assert.deepEqual(result.goals.map(g=>g.text),state.goals.map(g=>g.text))
  assert.equal(result.goals.filter(g=>g.hit).length,matched)
  return result
 })
}

test('沙誓便鞋 · 兩雙同為 5/6，昏暗能換冰抗，苦痛的免疫冰凍破裂卡住火抗',()=>{
 const [replace,perfect,stuck]=replay(0)
 assert.equal(replace.blocked,false)
 assert.match(replace.summary,/5 \/ 6/)
 const chaos=replace.goals[5]
 assert.equal(chaos.hit,false)
 assert.equal(chaos.actual,'+17%冰冷抗性')
 assert.match(chaos.reason,/後綴剩 0 格.*可.*替換/)
 assert.equal(replace.goals[3].actual,'+42%火焰抗性')
 assert.match(replace.goals[3].reason,/破裂/)
 assert.equal(stuck.blocked,true)
 assert.match(stuck.summary,/5 \/ 6/)
 const fire=stuck.goals[3]
 assert.equal(fire.hit,false)
 assert.equal(fire.blocked,true)
 assert.equal(fire.actual,'無法被冰凍')
 assert.match(fire.reason,/破裂.*無法被冰凍.*占用/)
 assert.equal(stuck.goals.filter(x=>x.blocked).length,1)
 assert.equal(perfect.blocked,false)
 assert.ok(perfect.goals.every(g=>g.hit&&g.actual&&!g.blocked))
})

test('赤紅項鍊與惡毒長袍 · 可移除的褻瀆與冰抗不能誤當永久占位',()=>{
 const [amulet]=replay(1),[robe]=replay(2)
 assert.equal(amulet.blocked,false)
 assert.equal(amulet.goals.find(g=>!g.hit).actual,'增加13%偏斜值')
 assert.equal(robe.blocked,false)
 assert.equal(robe.goals.find(g=>!g.hit).actual,'+24%冰冷抗性')
 assert.match(robe.goals.find(g=>g.text.includes('額外最大能量護盾')).reason,/破裂/)
})

const base='憶念之戒',pool=forgePool(data,base,81)
const pick=(group,tier=1)=>pool.find(m=>m.group===group&&m.tier===tier)
const goal=pick('ChaosResistance'),low={...pick('ChaosResistance',2),actual:'+21%混沌抗性'}
const state=(mods,goals=[goal])=>({base,rarity:'rare',level:81,mods,goals})
test('同組未達標有空格也須替換。只有保詞與破裂構成硬限制',()=>{
 const a=fitReport(state([low]),pool)
 assert.equal(a.blocked,false)
 assert.match(a.goals[0].reason,/後綴剩 2 格.*同組/)
 assert.equal(a.goals[0].actual,low.actual)
 for(const flag of ['lock','fracture']){
  const b=fitReport(state([{...low,[flag]:true}]),pool)
  assert.ok(b.blocked)
  assert.match(b.goals[0].reason,/同組/)
  assert.equal(b.goals[0].actual,low.actual)
 }
 assert.equal(fitReport(state([goal],[low]),pool).goals[0].hit,true)
})

test('缺價、未知權重、空池不等於不可能。已知物等或底材上限不足則要指出',()=>{
 for(const p of [[],[{...goal,weight:null}]]){
  const result=fitReport(state([]),p)
  assert.equal(result.blocked,false)
  assert.match(result.goals[0].reason,/後綴剩 3 格/)
 }
 assert.equal(fitReport({...state([]),level:80},pool).blocked,true)
 const r=fitReport({...state([], [goal,pick('Intelligence')]),base:'半影戒指'},pool)
 assert.ok(r.blocked)
 assert.match(r.goals[0].reason,/上限 1/)
 const two=fitReport(state([{...pick('Intelligence'),lock:true},{...pick('Dexterity'),lock:true}],
  [goal,pick('ColdResistance',2)]),pool)
 assert.ok(two.goals.every(x=>x.blocked))
})

test('受保護的互斥標籤、褻瀆上限、血鍛及升稀有精髓分開說明，單純特殊來源不擋',()=>{
 const p=pick('IncreasedMana')
 const block={...p,grants:['no_fire_spell_mods'],lock:true}
 const guarded={...goal,blocks:['no_fire_spell_mods']}
 assert.match(fitReport(state([block],[guarded]),[guarded]).goals[0].reason,/互斥/)
 assert.equal(fitReport(state([{...block,lock:false}],[guarded]),[guarded]).blocked,false)
 const veil={...goal,veiled:true}
 assert.equal(fitReport(state([{...p,desecrated:true}],[veil]),pool).blocked,false)
 assert.match(fitReport(state([{...p,desecrated:true,lock:true}],[veil]),pool).goals[0].reason,/唯一褻瀆/)
 const blood={...goal,season:true,bloodforged:true}
 assert.match(fitReport(state([{...p,fracture:true}],[blood]),pool).goals[0].reason,/鮮血標記/)
 assert.equal(fitReport(state([],[blood]),pool).blocked,false)
 assert.equal(fitReport(state([],[{...goal,essence:'毀滅精髓',mode:'upgrade'}]),pool).blocked,true)
 assert.equal(fitReport(state([],[{...goal,essence:'完美精髓',mode:'replace'}]),pool).blocked,false)
})
