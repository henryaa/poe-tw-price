import test from 'node:test'
import assert from 'node:assert/strict'
import {forgePool} from '../docs/forge-pool.mjs'
import {forgeSpecial} from '../docs/forge-special.mjs'
import {readForgeItem,bloodOptions} from '../docs/forge-item.mjs'
import {simulate,step,routes,finance,fits,expense,eligible,validate} from '../docs/forge-engine.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}
const ring='憶念之戒',pool=forgePool(data,ring,81)
const mod=(group,tier=1)=>pool.find(m=>m.group===group&&m.tier===tier)
const int=mod('Intelligence'),regen=mod('ManaRegeneration'),mana=mod('IncreasedMana'),suffix=mod('ItemFoundRarityIncrease'),prefix=mod('ItemFoundRarityIncreasePrefix')
const mind=forgeSpecial(special,ring,81).find(m=>m.essence==='完美心智精髓')
const s={base:ring,level:81,rarity:'rare',mods:[{...int,fracture:true},suffix],goals:[int,regen,suffix,prefix,mana,mind]}
const item=(lines,quality='')=>readForgeItem('物品種類: 戒指\n稀有度: 稀有\n星光\n憶念之戒\n--------\n'+quality+'物品等級: 81\n--------\n'+lines,data,special)
test('相同 ID 需要確認精髓來源，T2 接受 T1',()=>{
 assert.ok(fits(regen,mod('ManaRegeneration',2)))
 assert.equal(fits(mod('ManaRegeneration',2),regen),false)
 assert.equal(fits(regen,{...regen,essence:'浮誇精髓'}),false)
 assert.equal(fits(mind,mind),true)
})
test('前後稀有度分開，三詞滿時不可再加同側',()=>{
 const full=[int,regen,suffix]
 const p=eligible(pool,full,'',0)
 assert.ok(p.includes(prefix));assert.equal(p.some(m=>m.side==='S'),false)
 assert.match(validate({...s,mods:[...full,mod('Strength')]}),/上限/)
})
test('指定加權與互斥',()=>{
 const a=routes({...s,mods:[],goals:[mana]},[{...mana,weight:3},{...prefix,weight:1}]).find(a=>a.label==='崇高石')
 assert.equal(a.p,.75)
 assert.equal(eligible([{...mana,blocks:['x']}],[{...int,grants:['x']}],'',0).length,0)
 assert.equal(eligible(pool,[mana],'',0).some(x=>x.group===mana.group),false)
})
test('破裂字樣出現在詞綴名稱不視為機制',()=>{
 const x=item('{ 後綴詞綴「破裂之」 (階級: 1) }\n+32 點智慧')
 assert.equal(x.mods[0].fracture,false)
 assert.ok(item('{ 破裂後綴詞綴 (階級: 1) }\n+32 點智慧').mods[0].fracture)
})
test('品質加成無階級時保留未知，不能把 50% 回魔當作 T1',()=>{
 const x=item('{ 後綴詞綴 }\n增加 60% 魔力回復率','品質 (魔力調節): +20%\n--------\n')
 assert.equal(x.mods.length,0);assert.equal(x.unknown.length,1)
})
test('汙染、鏡像與未鑑定拒絕',()=>{
 for(const t of ['已汙染','已鏡像','未鑑定'])assert.throws(()=>item(t))
})
test('破裂與保詞不可當作可移除條目；機率合計',()=>{
 const st={...s,mods:[s.mods[0],{...suffix,lock:true},mod('FireDamage')]}
 const list=routes(st,pool,{崇高石:1})
 assert.ok(list.length)
 for(const a of list){
  assert.ok(a.p>=0&&a.p<=1)
  for(const b of a.branches)assert.ok(!b.remove?.lock&&!b.remove?.fracture)
  for(const m of st.mods.slice(0,2))assert.ok(step(st,a,()=>.2).mods.includes(m))
 }
})
test('目標詞擋位顯示原因',()=>{
 const x={...s,mods:[{...mod('ManaRegeneration',2),lock:true}]}
 assert.match(validate(x),/保留詞/)
 assert.deepEqual(routes(x,pool),[])
})
test('命中率與失詞率分列，定向精髓保留後綴',()=>{
 const st={...s,mods:[...s.mods,mod('ManaRegeneration',2)]}
 const acts=routes(st,pool)
 const material={...s,mods:[...s.mods,mod('FireDamage')]}
 const a=routes(material,pool).find(a=>a.label==='左旋結晶之兆 → 完美心智精髓')
 assert.equal(a.risk,0);assert.equal(a.p,1)
 assert.ok(step(material,a).mods.includes(mind))
 const b=acts.find(a=>a.label==='無效石')
 assert.equal(b.risk,.5);assert.equal(b.p,.5)
})
test('不把缺價計為免費，缺價時停止給預算率',()=>{
 assert.equal(expense({a:1},{}),null)
 const x=simulate({...s,mods:[],goals:[mana]},[mana],{},{trials:5,budget:99})
 assert.match(x.error,/缺少/)
})
test('固定種子可重現，預算不足與剛好足夠',()=>{
 const x={...s,mods:[],goals:[mana]},a={trials:50,budget:1,directed:false}
 assert.deepEqual(simulate(x,[mana,prefix],{崇高石:1},a),simulate(x,[mana,prefix],{崇高石:1},a))
 assert.equal(simulate(x,[mana],{崇高石:1},a).rate,1)
 assert.equal(simulate(x,[mana],{崇高石:1},{...a,budget:.99}).over,50)
})
test('一般升魔法、魔法升稀有、稀有可調整品質假設',()=>{
 const x={...s,mods:[],goals:[mana]}
 assert.equal(routes({...x,rarity:'normal'},pool)[0].to,'magic')
 assert.ok(routes({...x,rarity:'magic',mods:[int]},pool).some(a=>a.to==='rare'))
 const r=routes({...x,catalyst:{tag:'mana',name:'神經催化劑'},quality:7,mult:5},pool)
 assert.ok(r.find(a=>a.cat&&a.needs['神經催化劑']===13))
})
test('第六詞褻瀆假設只用於符合的實物',()=>{
 const x={...s,mods:[...s.mods,regen,mind,mana],bone:'古老的鎖骨',revealChance:100}
 assert.equal(simulate(x,pool,{'古老的鎖骨':8},{trials:8,limit:1}).mean,8)
 assert.notEqual(simulate({...x,revealChance:0},pool,{'古老的鎖骨':8},{trials:8,limit:1}).mean,8)
})
test('鮮血標記同組互斥且一定保留',()=>{
 assert.equal(bloodOptions('Ring',64).length,0)
 const m=item('{ 後綴詞綴 }\n瑞瑟瓦的鮮血標記').mods[0]
 assert.ok(m.lock)
 assert.match(validate({...s,goals:[m],mods:[]}),/血鍛/)
 assert.match(validate({...s,goals:bloodOptions('Amulet',81),mods:bloodOptions('Amulet',81)}),/互斥/)
})
test('已花金額計入毛利，停損只比較剩餘支出',()=>{
 const x=finance({spent:10,baseCost:15,sale:55,remaining:16,buy:22,resale:10})
 assert.deepEqual([x.total,x.profit,x.switchCost],[41,14,12])
 assert.match(x.message,/賣出/)
 assert.equal(finance({spent:2,remaining:null}).profit,null)
})
