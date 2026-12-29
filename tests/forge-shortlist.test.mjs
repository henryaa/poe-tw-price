import test from 'node:test'
import assert from 'node:assert/strict'
import {shortlist,marketReference} from '../docs/forge-shortlist.mjs'
import {compareStarts} from '../docs/forge-compare.mjs'

const ready=(id,seller,price,page=1)=>({id,seller,price,page,hardBlocked:false,matched:3,missing:[],
 first:'已達標',total:price,mean:0,rate:1})
const sample=[
 ready(12,0,15),
 {...ready(4,1,7),matched:2,missing:['生命'],first:'崇高石',mean:4,total:11,blocked:0},
 {...ready(6,2,1),matched:1,missing:['生命','智慧'],first:'',rate:null,total:null,hardBlocked:true},
 {...ready(7,null,null),matched:0,missing:['生命','智慧','敏捷'],first:'',rate:null},
 ready(15,0,12,2),
 {...ready(2,null,5,2),matched:2,missing:['生命'],first:'削切之兆',firstP:1,rate:null,total:null,repairOnly:true},
 {...ready(3,4,1,2),matched:1,missing:['生命','智慧'],first:'混沌石',rate:0,total:null,blocked:128}
]
const ids=(opts,rows=sample)=>shortlist(rows,opts).rows.map(r=>r.id)

test('全批分類互斥，試算卡住的輪數不冒充硬卡位；補救及全勝半成品仍是可打造',()=>{
 const expected={ready:[12,15],craft:[4,2,3],blocked:[6],uncertain:[7]}
 for(const [filter,want] of Object.entries(expected)){
  const x=shortlist(sample,{filter})
  assert.deepEqual(x.counts,{all:7,ready:2,craft:3,blocked:1,uncertain:1})
  assert.deepEqual(x.rows.map(r=>r.id),want)
  assert.match(x.summary,new RegExp('顯示 '+want.length+' 件'))
 }
})

test('排序穩定、保留原始索引及頁碼；零完成率優先於未知，不套用補救命中率',()=>{
 const original=structuredClone(sample)
 assert.deepEqual(ids({sort:'rank'}),[12,4,6,7,15,2,3])
 assert.deepEqual(ids({sort:'price'}),[6,3,2,4,15,12,7])
 assert.deepEqual(ids({sort:'matched'}),[12,15,4,2,6,3,7])
 assert.deepEqual(ids({sort:'total'}),[4,15,12,6,7,2,3])
 assert.deepEqual(ids({sort:'rate'}),[12,4,15,3,6,7,2])
 assert.deepEqual(sample,original)
 assert.equal(shortlist(sample,{sort:'price'}).rows[1].page,2)
})

test('底價上限、最低達標數、含底總額採包含邊界；預算未指定時不猜',()=>{
 assert.deepEqual(ids({maxPrice:7,minMatched:2}),[4,2])
 assert.deepEqual(ids({withinBudget:true,budget:11}),[4])
 assert.deepEqual(ids({withinBudget:true,budget:10}),[])
 assert.deepEqual(ids({withinBudget:true,budget:12,minMatched:3}),[15])
 assert.deepEqual(ids({withinBudget:true,budget:null}),[])
 assert.match(shortlist(sample,{withinBudget:true}).summary,/填寫含底總預算/)
 assert.match(shortlist(sample,{withinBudget:true,budget:12}).summary,/含底總額可估/)
 assert.deepEqual(ids({maxPrice:0,withinBudget:true,budget:0},[ready(0,1,0),ready(1,2,null)]),[0])
 assert.deepEqual(ids({withinBudget:true,budget:20},[...sample,{...ready(20,4,17),total:null}]),[12,4,15])
})

test('同賣家跨頁取篩選排序後第一筆，匿名零號有效，未知賣家不互相合併',()=>{
 assert.deepEqual(ids({onePerSeller:true}),[12,4,6,7,2,3])
 assert.deepEqual(ids({onePerSeller:true,sort:'price'}),[6,3,2,4,15,7])
 assert.deepEqual(ids({onePerSeller:true,maxPrice:13,filter:'ready'}),[15])
 const unknown=[ready(0,-1,4),ready(1,-1,3),ready(2,null,5)]
 assert.deepEqual(ids({onePerSeller:true},unknown),[0,1,2])
 assert.match(shortlist(unknown,{onePerSeller:true}).summary,/未知賣家分列/)
})

test('只採可去重的成品實際掛價，跨頁每位取最低後計算奇偶中位數',()=>{
 const rows=[...sample,ready(20,9,24),ready(21,9,28,2)]
 assert.deepEqual(marketReference(sample),{count:1,min:12,median:12})
 assert.deepEqual(marketReference(rows),{count:2,min:12,median:18})
 assert.deepEqual(marketReference([...rows,ready(22,10,6)]),{count:3,min:6,median:12})
 assert.deepEqual(marketReference([...rows].reverse()),marketReference(rows))
})

test('無有效成品樣本回傳 null，缺價、非法賣家與試算完成價不得充當樣本',()=>{
 const rows=[ready(1,null,5),ready(2,-1,5),ready(3,5,null),ready(4,6,NaN),ready(5,7,0),
  {...ready(6,1,5),hardBlocked:true},{...ready(7,2,5),matched:0},{...ready(9,4,5),first:'',message:'實物仍有未辨識詞綴'},
  {...ready(8,8,1),missing:['敏捷'],first:'轉抗',direct:true,total:3}]
 assert.equal(marketReference(rows),null)
 assert.equal(marketReference([]),null)
 assert.deepEqual(shortlist([]).counts,{all:0,ready:0,craft:0,blocked:0,uncertain:0})
})

test('接上拾璞實際回傳，低價可打造不會拉低成品樣本',()=>{
 const a={id:'A',group:'A',side:'P',weight:1,level:1,tier:1,text:'生命'}
 const state={base:'憶念之戒',rarity:'rare',level:30,mods:[],goals:[a]}
 const rows=compareStarts([
  {id:0,price:2,state,pool:[a]},
  {id:1,price:20,state:{...state,mods:[a]},pool:[a]}
 ],{崇高石:1,左旋提升之兆:2}).map(r=>({...r,page:1,seller:r.id,hardBlocked:false}))
 assert.deepEqual(ids({filter:'craft'},rows),[0])
 assert.deepEqual(ids({filter:'ready'},rows),[1])
 assert.deepEqual(marketReference(rows),{count:1,min:20,median:20})
})
