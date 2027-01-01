import test from 'node:test'
import assert from 'node:assert/strict'
import {otherOdds,branchOdds} from '../docs/forge-odds.mjs'
import {routes} from '../docs/forge-engine.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}

const mod=(group,weight,side='P',tags=[])=>({id:group,group,weight,side,tags,tier:1,level:1})
const a=mod('A',10,'P',['life','mana']),b=mod('B',20,'S',['mana']),c=mod('C',30)
const pool=[a,b,c],s={type:'Ring',base:'憶念之戒',level:81,rarity:'rare',goals:[a],mods:[]}
const near=(p,q)=>assert.ok(Math.abs(p-q)<1e-12,p+' / '+q)
test('雙抽依第一條的同組排除更新分母，同組低階不能再補高階',()=>{
 const low={...a,id:'low',weight:5,tier:2}
 const d=otherOdds(s,[...pool,low],{'大幅提升之兆':3,'崇高石':1}).find(r=>r.kind==='double')
 near(d.p,10/65+20/65*10/45+30/65*10/35)
 assert.equal(d.cost,4)
 assert.equal(d.both,0)
 const two=otherOdds({...s,goals:[a,b]},pool).find(r=>r.kind==='double')
 near(two.p,1)
 near(two.both,10/60*20/50+20/60*10/40)
})
test('雙抽重算前後空位，剩一格不顯示，同類相交兩次只計一次',()=>{
 const mods=['F','G','H','I'].map((id,i)=>mod(id,1,i<2?'P':'S',['mana','life']))
 const rows=otherOdds({...s,mods},pool)
 near(rows.find(x=>x.kind==='double').p,10/60+20/60*10/40)
 assert.equal(rows.find(x=>x.kind==='same').sum,30)
 assert.equal(rows.find(x=>x.needs.左旋提升之兆).p,1)
 assert.ok(!otherOdds({...s,mods:[...mods,b]},pool).some(x=>x.kind==='double'))
 assert.ok(otherOdds({...s,rarity:'magic',mods:mods.slice(0,1)},pool).some(x=>x.needs.均勻加冕之兆))
})
test('移除分支各自計算，破裂與保詞不進危險清位路線',()=>{
 const mods=[mod('X',9),mod('Y',7),mod('Z',8),b]
 const state={...s,mods,goals:[a,b]}
 const clear=otherOdds(state,pool).find(x=>x.kind==='clear')
 near(clear.p,3/6)
 near(clear.risk,3/6)
 near(otherOdds(state,pool).find(x=>x.kind==='fracture').p,1/4)
 const chaos=routes(state,pool).find(x=>x.label==='混沌石')
 const choices=branchOdds(chaos)
 assert.equal(choices.length,4)
 near(choices.reduce((v,r)=>v+r.hitWeight/r.sum,0)/4,chaos.p)
 const protect={...state,mods:mods.map(m=>m===b?{...b,lock:true}:m)}
 assert.ok(!otherOdds(protect,pool).some(x=>x.kind==='clear'))
 const broken={...state,mods:mods.map(m=>m===b?{...b,fracture:true}:m)}
 near(otherOdds(broken,pool).find(x=>x.kind==='clear').p,1)
})
test('未辨識、缺值與取消假設不得出現推測機率',()=>{
 for(const patch of [{unknown:['未辨識']},{block:'無效'},{corrupted:true},{mirrored:true},{unid:true}])
  assert.deepEqual(otherOdds({...s,...patch},pool),[])
 assert.deepEqual(otherOdds(s,[a,b,{...c,weight:null}]),[])
 const list=forgePool(data,s.base,81)
 const state={...s,mods:[list.find(m=>m.group==='Strength')],goals:[list.find(m=>m.group==='Intelligence')]}
 assert.ok(!otherOdds(state,list).some(x=>x.kind==='mark'))
 assert.ok(otherOdds({...state,modelMarks:true},list).some(x=>x.kind==='mark'&&x.p===x.hitWeight/x.sum))
})
