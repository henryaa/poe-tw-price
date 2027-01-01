import test from 'node:test'
import assert from 'node:assert/strict'
import {catalystModel,ringReveal,methodRules,methodLinks} from '../docs/forge-methods.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {forgeSpecial,forgeVeiled} from '../docs/forge-special.mjs'
import {seasonActions} from '../docs/forge-season.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import extra from '../docs/data/forge-special.json' with {type:'json'}

const base='憶念之戒',pool=forgePool(data,base,81)
const group=k=>pool.find(m=>m.group===k)
const mods=['Strength','Dexterity','IncreasedMana','IncreasedLife','EvasionRating'].map(group)
const goal=pool.find(m=>m.group==='ChaosResistance'&&m.tier===1)
const s={base,type:'Ring',level:81,rarity:'rare',mods,goals:[goal]}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b)

test('戒指最後一詞按同側樣本與同組不重複計算，迴響只套一次',()=>{
 const r=ringReveal(s,pool,goal),echo=ringReveal({...s,echo:true},pool,goal)
 assert.equal(r.sample,327)
 assert.equal(r.method,'model')
 near(echo.p,r.p+(1-r.p)*r.p)
 near(echo.percent,echo.p*100)
 assert.equal(echo.needs.深淵迴響之兆,1)
 const toy=[goal,{...goal,tier:2,id:'低階',weight:goal.weight},{...goal,group:'另組',id:'其他',weight:goal.weight}]
 const sample=ringReveal(s,toy,goal)
 near(sample.p,(41/3+282*(1/3+1/3*1/2))/327)
 const mana=pool.find(m=>m.group==='IncreasedMana'&&m.tier===1)
 const swapped={...s,mods:[mods[0],mods[1],group('Intelligence'),mods[3],mods[4]],goals:[mana]}
 assert.equal(ringReveal(swapped,pool,mana,{bone:'保存良好的鎖骨'}).sample,236)
})
test('等權、缺值、其他部位、已有褻瀆或特殊池均不借用戒指平均',()=>{
 for(const change of [{equal:true},{type:'Amulet'},{corrupted:true},{bone:'畸變的鎖骨'},{mods:mods.slice(1)},
  {mods:[{...mods[0],desecrated:true},...mods.slice(1)]}])assert.equal(ringReveal({...s,...change},pool,goal),null)
 assert.equal(ringReveal(s,[...pool,{...goal,weight:null}],goal),null)
 const g=forgeVeiled(extra,base,81).find(x=>x.side==='S')
 assert.equal(methodRules({...s,goals:[g]},pool)[0].p,null)
})
test('催化倍率重算分母，未選催化不改原狀態',()=>{
 assert.equal(catalystModel(20).mult,5)
 assert.equal(catalystModel(5).mult,2)
 for(const q of [0,-1,40,NaN,1.1])assert.equal(catalystModel(q),null)
 const item={...s,quality:12,catalyst:{tag:'chaos',name:'夏烏拉的催化劑'}}
 const result=methodRules(item,pool).find(r=>r.id==='catalyst'&&r.needs.崇高石)
 const choices=pool.filter(m=>m.side==='S'&&!mods.some(x=>x.group===m.group))
 near(result.p,goal.weight*5/choices.reduce((a,m)=>a+m.weight*(m.tags.includes('chaos')?5:1),0))
 assert.equal(result.needs.夏烏拉的催化劑,8)
 assert.equal(item.quality,12)
 assert.equal(item.mult,undefined)
 assert.ok(!methodRules(s,pool).some(m=>m.id==='catalyst'))
 assert.ok(methodLinks.every(l=>new URL(l.url).protocol==='https:'))
})
test('完美精髓固定新增與損失既有目標分開，不套用等機率',()=>{
 const g=forgeSpecial(extra,base,81).find(m=>m.essence==='完美心智精髓')
 const list=methodRules({...s,mods:mods.slice(0,3),goals:[mods[0],g]},pool)
 const plain=list.find(m=>m.label===g.essence)
 assert.equal(plain.p,1)
 assert.equal(plain.safeP,null)
 assert.equal(list.find(m=>m.needs.左旋結晶之兆).safeP,1)
 assert.ok(!methodRules({...s,mods:[{...mods[0],lock:true}],goals:[g]},pool).length)
})
test('一般單標記可列情境，血鍛與多標記拒絕等分，升階只在已核對時保證',()=>{
 const state={...s,mods:[mods[0],mods[2]]}
 const mark=(st,n)=>seasonActions(st,pool).find(a=>a.needs[n])?.next
 const one=mark(state,'永恆金錠')
 const m=methodRules(one,pool)[0]
 assert.equal(m.method,'model')
 near(m.p,m.hit/m.total)
 for(const st of [mark(state,'瑞瑟瓦的血瓶'),mark(one,'永恆金錠')])assert.equal(methodRules(st,pool)[0].p,null)
 const low=mark({...state,level:35},'腥紅潤油')
 assert.equal(methodRules(low,pool)[0].p,1)
})
