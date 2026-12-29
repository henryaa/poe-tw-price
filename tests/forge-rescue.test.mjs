import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forgePool} from '../docs/forge-pool.mjs'
import {forgeVeiled} from '../docs/forge-special.mjs'
import {fits,satisfied} from '../docs/forge-engine.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import {rescueRoutes,rescueLinks} from '../docs/forge-rescue.mjs'

const load=name=>JSON.parse(readFileSync(new URL('../docs/data/'+name+'.json',import.meta.url)))
const data=load('forge'),special=load('forge-special')
const prices={'削切之兆':6.56*799,'混沌石':30.4,'高階混沌石':77,'完美混沌石':6.05*799,
 '光明之兆':18*799,'無效石':351,'崇高石':1,'高階崇高石':18.8,'完美崇高石':4.27*799,'虛空熔劑':83.6}
function fixture(base,type,level=82){
 const pool=forgePool(data,base,level)
 const mod=(id,fields={})=>{
  const m=pool.find(x=>x.id===id)
  assert.ok(m,id)
  return {...m,...fields}
 }
 const s={base,type,level,rarity:'rare',mods:[],goals:[],unknown:[],ledger:[{note:'不應改寫'}]}
 return {s,pool,mod}
}
function shoe(){
 const f=fixture('沙誓便鞋','Boots'),{s,mod}=f
 s.mods=[
  mod('LocalIncreasedEnergyShield6',{fracture:true,actual:'+43最大能量護盾'}),
  mod('FireResist8',{fracture:true,actual:'+42%火焰抗性'}),
  mod('MovementVelocity6',{actual:'增加35%移動速度'}),
  mod('ColdResist3',{actual:'+17%冰冷抗性'}),
  mod('LightningResist6',{actual:'+34%閃電抗性'}),
  mod('LocalIncreasedEnergyShieldPercent6',{desecrated:true,actual:'增加91%能量護盾'})
 ]
 s.goals=['MovementVelocity6','LocalIncreasedEnergyShield6','LocalIncreasedEnergyShieldPercent6',
  'FireResist7','LightningResist6','ChaosResist6'].map(id=>mod(id))
 return f
}
const uses=(rows,name)=>rows.filter(r=>Object.hasOwn(r.needs,name))

test('20 D 沙誓便鞋保留兩破裂、已達標電抗與褻瀆能盾，削切只換詞等 26 冰抗',()=>{
 const {s,pool}=shoe(),before=structuredClone(s)
 assert.equal(satisfied(s.mods,s.goals).length,5)
 const rows=rescueRoutes(s,pool,prices)
 const cuts=uses(rows,'削切之兆')
 assert.equal(cuts.length,3)
 assert.deepEqual(cuts.map(x=>x.p),[250/49550,250/28050,250/18450])
 const greater=cuts.find(x=>x.needs['高階混沌石'])
 assert.equal(greater.cost,6.56*799+77)
 assert.match(greater.reason,/26.*17%冰冷抗性.*後綴.*250 \/ 28050/)
 assert.match(greater.warning,/高亮.*60/)
 assert.ok(rows.every(a=>!a.next&&!a.tierNext))
 assert.equal(uses(rows,'光明之兆').length,0)
 assert.equal(uses(rows,'虛空熔劑').length,0)
 assert.deepEqual(s,before)
 for(const m of s.mods)if(m.group!=='ColdResistance')m.lock=true
 assert.equal(uses(rescueRoutes(s,pool,prices),'削切之兆').length,3)
})

test('最低詞撞級、達標、保詞、未知或褻瀆詞有風險時停手',()=>{
 for(const change of [{level:60},{level:61},{level:null},{lock:true},{fracture:true}]){
  const {s,pool}=shoe()
  Object.assign(s.mods[3],change)
  assert.equal(uses(rescueRoutes(s,pool,prices),'削切之兆').length,0)
 }
 const {s,pool}=shoe()
 s.mods[5].level=26
 assert.equal(uses(rescueRoutes(s,pool,prices),'削切之兆').length,0)
 s.mods[5].level=20
 assert.equal(uses(rescueRoutes(s,pool,prices),'削切之兆').length,0)
})

test('10 D 赤紅項鍊只清唯一未達標褻瀆，普通、高階、完美崇高各依詞等過濾',()=>{
 const {s,pool,mod}=fixture('赤紅項鍊','Amulet')
 const veil=forgeVeiled(special,s.base,s.level).find(x=>x.group==='GlobalDeflectionRating')
 s.mods=['GlobalSpellGemsLevel3','IncreasedSpirit4','IncreasedEnergyShieldPercent7','Strength8','Dexterity7'].map(id=>mod(id))
 s.mods.push({...veil,actual:'增加13%偏斜值'})
 s.goals=[...s.mods.slice(0,3),mod('SpellDamage4')]
 const light=uses(rescueRoutes(s,pool,prices),'光明之兆')
 assert.deepEqual(light.map(x=>x.p),[3000/62800,3000/33000,2000/23400])
 assert.deepEqual(light[1].needs,{'光明之兆':1,'無效石':1,'高階崇高石':1})
 assert.equal(light[1].cost,18*799+351+18.8)
 assert.match(light[1].reason,/偏斜.*前綴/)
 assert.ok(light.every(x=>!x.next&&!x.tierNext))
 s.mods.at(-1).lock=true
 assert.equal(uses(rescueRoutes(s,pool,prices),'光明之兆').length,0)
 s.mods.at(-1).lock=false
 s.mods[0].desecrated=true
 assert.deepEqual(rescueRoutes(s,pool,prices),[])
})

test('20 D 惡毒長袍的 24% 冰抗映射為 16～19% 混抗，僅提供階級後繼狀態',()=>{
 const {s,pool,mod}=fixture('惡毒長袍','Body Armour',80)
 s.mods=[mod('ColdResist4',{actual:'+24%冰冷抗性'}),mod('FireResist6',{fracture:true})]
 s.goals=[mod('ChaosResist4')]
 const row=uses(rescueRoutes(s,pool,prices),'虛空熔劑')[0]
 assert.match(row.reason,/24%冰冷抗性.*16～19%混沌抗性/)
 assert.equal(row.cost,83.6)
 assert.equal(row.p,1)
 assert.equal(row.next,undefined)
 assert.equal(row.tierNext.mods[0].id,'ChaosResist4')
 assert.equal(row.tierNext.mods[0].actual,undefined)
 assert.equal(row.tierNext.mods[0].text,'16～19%混沌抗性')
 assert.equal(satisfied(row.tierNext.mods,s.goals).length,1)
 assert.equal(row.tierNext.mods[1].fracture,true)
 assert.equal(s.mods[0].actual,'+24%冰冷抗性')
 s.goals=[mod('ChaosResist5')]
 assert.equal(uses(rescueRoutes(s,pool,prices),'虛空熔劑').length,0)
})

test('八個單抗階級對應六個混抗階級，三種元素互轉保持相同區間',()=>{
 const {s,pool,mod}=shoe()
 for(const [i,t] of [1,2,3,4,4,5,5,6].entries()){
  s.mods=[mod('ColdResist'+(i+1))]
  s.goals=[mod('ChaosResist1')]
  const [row]=uses(rescueRoutes(s,pool,prices),'虛空熔劑')
  assert.equal(row.tierNext.mods[0].id,'ChaosResist'+t)
 }
 for(const [name,src,dst] of [['烈火熔劑','Cold','Fire'],['冰寒熔劑','Lightning','Cold'],['碎雷熔劑','Fire','Lightning']]){
  s.mods=[mod(src+'Resist4')]
  s.goals=[mod(dst+'Resist4')]
  const [r]=uses(rescueRoutes(s,pool,{}),name)
  assert.equal(r.tierNext.mods[0].id,dst+'Resist4')
  assert.equal(r.p,1)
  assert.equal(r.cost,null)
 }
})

test('熔劑多候選不假設等機率，已達標或鎖定的候選不得略過',()=>{
 const {s,pool,mod}=shoe()
 s.mods=[mod('FireResist8'),mod('ColdResist4')]
 s.goals=[mod('ChaosResist6')]
 const [r]=uses(rescueRoutes(s,pool,prices),'虛空熔劑')
 assert.equal(r.p,null)
 assert.equal(r.tierNext,undefined)
 assert.equal(r.next,undefined)
 s.mods[1].lock=true
 assert.equal(uses(rescueRoutes(s,pool,prices),'虛空熔劑').length,0)
 s.mods[1].lock=false
 s.goals.push(mod('ColdResist4'))
 assert.equal(uses(rescueRoutes(s,pool,prices),'虛空熔劑').length,0)
})

test('不以零代替缺價或權重，無法解析、已完成或禁止加工時不給補救',()=>{
 const {s,pool}=shoe()
 const rows=uses(rescueRoutes(s,pool.map((m,i)=>i===0?{...m,weight:null}:m)),'削切之兆')
 assert.equal(rows.length,3)
 assert.ok(rows.every(x=>x.p===null&&x.cost===null))
 for(const change of [{unknown:['?']},{corrupted:true},{sanctified:true},{mirrored:true},{unid:true},
  {block:'未核對'},{goals:[]},{goals:s.goals.slice(0,5)},{level:0},{rarity:'unique'}])
  assert.deepEqual(rescueRoutes({...s,...change},pool,prices),[])
 assert.ok(rescueLinks.some(link=>link.url==='https://poe2db.tw/tw/Void_Flux'))
})

test('拾璞示範掛單原文經 listingState 還原，對應三件半成品的補救結果',()=>{
 for(const [i,material,p] of [[0,'高階混沌石',250/28050],[1,'高階崇高石',3000/33000],[2,'虛空熔劑',1]]){
  const {target,scope}=scoutExample(i,data)
  const s={...listingState(scope.rows[0].item,data,special,target.base),goals:target.goals}
  assert.deepEqual(s.unknown,[])
  s.mods=s.mods.map(m=>s.goals.some(g=>fits(m,g))?{...m,lock:true}:m)
  const rows=rescueRoutes(s,forgePool(data,s.base,s.level),scope.prices)
  const [row]=uses(rows,material)
  assert.equal(row.p,p)
  assert.equal(row.next,undefined)
  if(i===0){
   const es=s.mods.find(m=>m.desecrated)
   assert.equal(es.level,60)
   assert.equal(es.lock,true)
   assert.equal(uses(rows,'光明之兆').length,0)
  }
  if(i===2){
   assert.equal(row.tierNext.mods.filter(m=>m.fracture).length,2)
   assert.equal(satisfied(row.tierNext.mods,s.goals).length,s.goals.length)
  }
 }
})
