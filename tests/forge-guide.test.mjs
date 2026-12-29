import test from 'node:test'
import assert from 'node:assert/strict'
import {startOptions,shopping,nextStep,reassess,protectTransition,logCharge,undoCharge,revealOptions} from '../docs/forge-guide.mjs'
import {validate,eligible,fits} from '../docs/forge-engine.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {readForgeItem} from '../docs/forge-item.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}
const base='憶念之戒',pool=forgePool(data,base,81),goal=pool.find(m=>m.group==='IncreasedMana'&&m.tier===1)
const s={base,level:81,rarity:'rare',mods:[],goals:[goal]}
const item=(lines,level=81)=>readForgeItem('稀有度: 稀有\n星光\n憶念之戒\n--------\n物品等級: '+level+'\n--------\n'+lines,data,special)
test('同側複數標記有獨立身分，重鑄核對排除重複組及低詞等',()=>{
 const r=item('{ 前綴 }\n完美熔爐標記\n{ 前綴 }\n高階熔爐標記')
 assert.deepEqual(r.unknown,[])
 assert.deepEqual(r.mods.map(m=>m.grade),[2,1])
 assert.match(validate({...s,...r}),/重鑄/)
 const first=revealOptions(r,pool,[])
 assert.ok(first.rows.length&&first.rows.every(m=>(m.level>=50||!pool.some(x=>x.group===m.group&&x.level>m.level))&&m.fracture&&m.side==='P'))
 const second=revealOptions(r,pool,[],[first.rows[0]])
 assert.ok(second.rows.length&&second.rows.every(m=>(m.level>=35||!pool.some(x=>x.group===m.group&&x.level>m.level))&&m.group!==first.rows[0].group))
 assert.ok(revealOptions(r,pool,[],[first.rows[0],second.rows[0]]).done)
})
test('升級標記需要可辨識的原詞，缺部位、低物等、衝突與不明資料停算',()=>{
 for(const line of ['高階熔爐標記','{ 後綴 }\n升級熔爐標記','{ 前綴 }\n異常熔爐標記','{ 前綴 }\n熔爐標記'])assert.ok(item(line).unknown.length)
 assert.ok(item('{ 前綴 }\n完美熔爐標記',15).unknown.length)
 assert.ok(item('{ 前綴 }\n完美熔爐標記\n{ 破裂後綴 }\n+32點智慧 (破裂)').unknown.length)
 const low=forgePool(data,base,35),src=low.find(m=>m.side==='P'&&m.tier>1&&low.some(x=>x.group===m.group&&x.tier===m.tier-1))
 const r=item('{ 升級熔爐標記 前綴 }\n'+src.text,35)
 assert.equal(r.mods[0]?.original?.id,src.id)
 assert.ok(revealOptions(r,low,[]).rows.some(m=>m.tier===src.tier-1))
})
test('血鍛詞保留獨立身分與破裂，不放入一般詞池',()=>{
 const r=item('{ 破裂後綴 }\n+1 全部疾風技能寶石等級 (破裂)')
 assert.deepEqual(r.unknown,[])
 const m=r.mods[0]
 assert.ok(m.season&&m.lock&&m.fracture)
 assert.ok(!eligible([{...m,weight:1}],[]).length)
 assert.ok(!fits(m,{...m,season:false}))
 assert.match(validate({...s,goals:[m]}),/賽季/)
})
test('起點與保詞核對不會改寫原實物或把專屬詞列為普通破裂起手',()=>{
 const opts=startOptions({...s,goals:[goal,{...goal,season:true}]},pool)
 assert.equal(opts.length,2);assert.ok(opts[1].share>0&&opts[1].mods[0].fracture)
 assert.ok(!goal.fracture)
 const before={...s,mods:[{...goal,lock:true}]}
 assert.ok(!protectTransition(before,s));assert.ok(protectTransition(before,before))
 assert.deepEqual(reassess(before,s),{lost:[goal.text],gained:[]})
})
test('購料清單按庫存取整，缺價保留，記帳撤銷只回補已扣數量',()=>{
 const st={stock:{甲:3,乙:1},ledger:[]}
 const needs={甲:2.5,乙:2}
 assert.equal(shopping(needs,st.stock).total,null)
 assert.equal(shopping(needs,st.stock,{乙:4}).total,4)
 const fee={label:'試作',needs:{甲:2,乙:2}}
 assert.ok(!logCharge(st,fee,null,''))
 assert.ok(logCharge(st,fee,7,''))
 assert.deepEqual(st.stock,{甲:1,乙:0});undoCharge(st)
 assert.deepEqual(st.stock,{甲:3,乙:1});assert.equal(st.ledger.length,0)
})
test('引導優先處理不明實物、專屬來源、預算和達標停手',()=>{
 const a={label:'甲',reason:'測試',needs:{甲:1}}
 assert.equal(nextStep({...s,block:'未核對'},a,{}).stage,0)
 assert.equal(nextStep({...s,goals:[{...goal,season:true}]},a,{}).page,4)
 assert.equal(nextStep(s,a,{}).stage,1)
 assert.equal(nextStep({...s,budget:4},a,{甲:5}).stage,3)
 assert.equal(nextStep({...s,mods:[goal]},a,{}).stage,4)
})

import {routes,simulate} from '../docs/forge-engine.mjs'
import {planForge} from '../docs/forge-plan.mjs'
import {bloodOptions} from '../docs/forge-item.mjs'
test('半影戒指魔法三前零後，稀有五前一後，單步與模擬遵循相同上限',()=>{
 const a={...s,base:'半影戒指',rarity:'magic'}
 const set=Array.from({length:5},(_,i)=>({...goal,id:'p'+i,group:'p'+i})),suffix={...goal,id:'s',group:'s',side:'S'}
 const state={...a,mods:set.slice(0,2),goals:[set[2]]}
 const rows=[...set.slice(0,3),suffix]
 const action=routes(state,rows).find(a=>a.label==='增幅石')
 assert.equal(action.p,1)
 assert.equal(simulate(state,rows,{增幅石:1},{limit:1,trials:3}).rate,1)
 assert.ok(validate({...a,mods:[suffix]}))
 assert.equal(validate({...a,rarity:'rare',mods:[...set,suffix],goals:set}),'')
 assert.equal(bloodOptions('TowerShield',81).at(0)?.vial,'艾爾德拉的血瓶')
 assert.equal(bloodOptions('TrapTool',81).at(0)?.vial,'科馬凱的血瓶')
})
test('單標記假設需明確開啟，重鑄計入單輪成本與保詞',()=>{
 const st={...s,type:'Ring',mods:[pool.find(m=>m.group===goal.group&&m.tier===3)]}
 const compare=(modelMarks,mods=st.mods)=>planForge({...st,mods},pool,{永恆金錠:7,燦燿金錠:5},{mode:'season',limit:1,trials:100,restart:5,modelMarks}).rows.filter(r=>r.special)
 assert.equal(compare(false).length,0)
 assert.equal(compare(true,[{...st.mods[0],lock:true}]).length,0)
 const rows=compare(true)
 assert.equal(rows.length,2)
 assert.equal(rows.find(r=>r.needs.永恆金錠).spend,7)
})

test('賽季優先不把無關後綴標記或未揭露的血鍛當作完成路線',()=>{
 const state={...s,type:'Ring',mods:[pool.find(m=>m.group==='ManaRegeneration')]}
 const next={...state,mods:bloodOptions('Ring',81)}
 const extra=[{id:'unrevealed',label:'待揭露血瓶',needs:{血瓶:1},next}]
 const r=planForge(state,pool,{}, {mode:'season',modelMarks:true,limit:2,trials:4,extra})
 assert.ok(r.rows.length)
 assert.equal(r.rows.some(x=>x.special),false)
 assert.match(validate(next),/血鍛/)
})
