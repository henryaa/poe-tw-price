import test from 'node:test'
import assert from 'node:assert/strict'
import {forecast,completion} from '../docs/forge-forecast.mjs'
import {chainForecast} from '../docs/forge-chain.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {forgeSpecial} from '../docs/forge-special.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import sp from '../docs/data/forge-special.json' with {type:'json'}

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,String(a)+' ≠ '+b)
const input=(i,j=0)=>{
 const {target,scope}=scoutExample(i,data),item=scope.rows[j]
 const state={...target,...listingState(item.item,data,sp,target.base)}
 const baseCost=item.amount*scope.prices.神聖石
 return [state,forgePool(data,state.base,state.level),scope.prices,{restart:baseCost,baseCost}]
}
test('已知 1/4 首手，最多續做一次，失敗和重買均入帳且不重扣第一次',()=>{
 // 第一手花10，1/4成功、1/2補救、1/4停手。補救花4，成功率1/2。
 const r=completion({single:true,method:'exact',firstP:.25,firstCost:10,rate:.5,spend:12,steps:1.5,repair:.5,repairSpend:2,materials:{甲:1,乙:.5}},
   {restart:8,baseCost:11,spent:3,buy:50})
 assert.deepEqual([r.mean,r.total,r.saving,r.repairs,r.repairCost,r.resets,r.starts,r.confidence],[32,46,4,1,4,1,2,4])
 assert.deepEqual(r.materialsTotal,{甲:2,乙:1})
 near(r.afterMiss.cost,(32-10)/.75)
 near(r.afterMiss.itemRepairs,2/3)
 near(r.afterMiss.repairs,4/3)
 near(r.afterMiss.resets,4/3)
})
test('重買未定不估總價，不把小樣本、缺價與零成功換成零成本',()=>{
 const row={rate:.1,spend:1,method:'exact'}
 assert.equal(completion(row).mean,null)
 assert.equal(completion(row,{restart:0}).mean,10)
 for(const patch of [{rate:0},{spend:null},{method:'sample',wins:24}])assert.equal(completion({...row,...patch},{restart:1}).mean,null)
 assert.equal(completion({...row,rate:1}).mean,1)
 assert.equal(completion({...row,rate:1}).total,null)
})
test('昏暗涼靴的第一手、失手後與反覆重買的成本分母各自正確',()=>{
 const args=input(0),saved=structuredClone(args)
 const result=forecast(...args),r=result.rows[0]
 assert.equal(r.label,'削切之兆 → 高階混沌石')
 assert.equal(r.repairLabel,r.label)
 near(r.firstP,250/28050)
 near(r.rate,1/46.6)
 near(r.repairs,65.6)
 near(r.resets,45.6)
 near(r.total/799,1678.8447659574467)
 near(r.afterMiss.cost/799,1667.0462048063674)
 near(r.afterMiss.itemRepairs,65.6/46.6/(1-r.firstP))
 near(r.mean,r.firstCost+(1-r.firstP)*r.afterMiss.cost)
 near(r.mean,r.supplies+r.replacement)
 near(r.repairCost,r.repairs*r.repairUnitCost)
 assert.ok(result.rows.every(x=>x.mean==null||x.mean>=r.mean))
 assert.deepEqual(args,saved)
})
test('低預算確實停手，補救不把超額費用計入，單輪與重買費分開',()=>{
 const [s,p,q,o]=input(0)
 const unaffordable=forecast(s,p,q,{...o,budget:0})
 assert.ok(unaffordable.rows.every(r=>r.mean==null&&r.steps===0))
 const one=forecast(s,p,q,{...o,budget:5500}).rows[0]
 assert.equal(one.repair,0)
 assert.ok(one.mean>5500)
 const missing=forecast(s,p,{},o)
 assert.ok(missing.missing.includes('削切之兆'))
 assert.equal(missing.comparable,0)
})
test('赤紅項鍊先去唯一褻瀆，光明之兆只計首手；惡毒長袍一次熔劑不計補救',()=>{
 const r=forecast(...input(1)).rows[0]
 assert.equal(r.label,'光明之兆 → 無效石 → 高階崇高石')
 near(r.firstP,1/11);near(r.total/799,292.73841969128074)
 assert.equal(r.materials.光明之兆,1)
 assert.equal(r.repairLabel,'削切之兆 → 高階混沌石')
 const x=forecast(...input(2)).rows[0]
 assert.equal(x.label,'虛空熔劑')
 assert.deepEqual([x.mean,x.total,x.repairs,x.resets,x.afterMiss],[83.6,16063.6,0,0,null])
})
test('未確認權重及已被破裂卡住的目標不可宣稱最優',()=>{
 const [s,p,q,o]=input(0)
 assert.ok(forecast({...s,equal:true},p,q,o).error)
 assert.ok(forecast(s,[{...p[0],weight:null},...p.slice(1)],q,o).error)
 assert.ok(forecast(...input(0,2)).error)
 assert.ok(forecast(...input(0,1)).done)
})
const mod=(name,w)=>({id:name,group:name,text:name,tier:1,level:1,weight:w,side:'P'})
test('多詞依所有命中次序加總，第二次排除已佔詞組，失敗消耗保留',()=>{
 const a=mod('甲',2),b=mod('乙',3),c=mod('丙',5)
 const s={base:'憶念之戒',mods:[],goals:[a,b],level:20,rarity:'rare'}
 const [r]=chainForecast(s,[a,b,c],{崇高石:1},{limit:2})
 near(r.rate,.2*3/8+.3*2/7);near(r.spend,1.5);near(r.materials.崇高石,1.5)
 const capped=chainForecast(s,[a,b,c],{崇高石:1},{limit:2,budget:1})
 assert.equal(capped.length,0)
})
test('六詞戒指可以保留兩條已中目標後分別指定某詞或估整件，不混用兩個分母',()=>{
 const base='憶念之戒',pool=forgePool(data,base,81)
 const goals=['IncreasedMana','ItemFoundRarityIncreasePrefix','Intelligence','ItemFoundRarityIncrease','ManaRegeneration'].map(group=>pool.find(m=>m.group===group&&m.tier===1))
 goals.push(forgeSpecial(sp,base,81).find(x=>x.essence==='完美心智精髓'))
 const s={base,level:81,rarity:'rare',goals,mods:[{...goals[2],fracture:true},goals[3]]}
 const prices={...scoutExample(0,data).scope.prices,完美心智精髓:13.2,左旋結晶之兆:130,右旋結晶之兆:226}
 const o={baseCost:100,restart:100}
 const all=forecast(s,pool,prices,o)
 const single=forecast(s,pool,prices,{...o,target:0})
 near(all.rows.find(x=>x.label==='崇高石'&&x.method==='exact').firstP,3000/152200)
 near(single.rows.find(x=>x.label==='崇高石'&&x.method==='exact').firstP,1000/152200)
 assert.ok(all.rows[0].total>single.rows[0].total)
 assert.ok(all.rows[0].materials.完美心智精髓>0)
 const sampled=single.rows.find(r=>r.method==='sample'&&r.afterMiss?.sample>=25)
 assert.ok(sampled&&sampled.afterMiss.itemRepairs>0)
 assert.equal(forecast(s,pool,prices,{...o,target:2}).done,true)
})

test('所有失手均能還原時另算無上限均值，手動給預算或次數就停用',()=>{
 const a=mod('甲',1),b=mod('乙',3)
 const s={base:'憶念之戒',mods:[],goals:[a],level:20,rarity:'rare'}
 const calc=options=>forecast(s,[a,b],{崇高石:1,無效石:2,混沌石:5},options)
 const top=calc({}).rows[0]
 assert.equal(top.continuous,true)
 assert.equal(top.firstP,.25)
 near(top.repairs,3)
 near(top.mean,10)
 near(top.repairCost,9)
 near(top.resets,0)
 near(top.afterMiss.itemRepairs,4)
 near(top.afterMiss.itemSpend,12)
 assert.ok(calc({budget:200}).rows.every(r=>!r.continuous))
 assert.ok(calc({limit:2}).rows.every(r=>!r.continuous))
 assert.ok(forecast(...input(0)).rows.every(r=>!r.continuous))
})
