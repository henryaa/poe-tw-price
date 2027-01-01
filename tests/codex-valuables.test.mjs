import test from 'node:test'
import assert from 'node:assert/strict'
import {priceJob,quoteUnique,currentUnique,priceState,dropKey,priceIndex,expandDrops} from '../docs/codex-valuables.mjs'
import data from '../docs/data/codex.json' with {type:'json'}
import patch from '../docs/data/codex-unique.json' with {type:'json'}
import snap from '../docs/data/codex-tw-prices.json' with {type:'json'}
const all=expandDrops(data,patch),items=all.items.filter(currentUnique),league=snap.league
const item=items.find(x=>x.tw==='魔血')
const row=(seller,amount,currency='divine')=>({seller,amount,currency,units:1,item:{name:item.tw,base:item.base,rarity:'Unique',flags:[]}})
test('台服聯盟與底材分離，只有 10 D 以上且不等於 10 的中位價入選',()=>{
 const list=priceIndex(league,snap)
 assert.equal(items.length,826)
 assert.equal(list.size,826)
 assert.equal(list.size,snap.rows.length)
 assert.ok(snap.rows.every(i=>Number.isFinite(i.time)&&i.time>0))
 assert.ok(snap.rows.filter(i=>priceState(i)==='high').every(i=>i.median>10&&i.sellers>=3&&!i.mixed))
 assert.ok(snap.rows.filter(i=>i.total===0).every(i=>priceState(i)==='unknown'&&i.sellers===0))
 assert.ok(snap.rows.every(q=>items.some(i=>dropKey(i)===dropKey(q))))
 assert.equal(priceIndex('標準模式',snap).size,0)
 assert.equal(priceIndex(league,{...snap,realm:'intl'}).size,0)
 assert.equal(priceState(list.get(dropKey(item))),'high')
 const q=priceJob(item,league).body.query
 assert.equal(q.name,'魔血');assert.equal(q.type,'實用腰帶')
 assert.deepEqual(q.filters.misc_filters.filters,{corrupted:{option:'false'},identified:{option:'true'}})
 assert.equal(priceState(quoteUnique(item,[row(0,10),row(1,10),row(2,12)])),'below')
 assert.equal(priceState(quoteUnique(item,[row(0,10),row(1,10.01),row(2,12)])),'high')
})
test('異底、未鑑定及無賣家編號不採計，同賣家保留最低，稀少樣本不當充分報價',()=>{
 const bad=row(9,99);bad.item.base='錯誤底材'
 const unidentified=row(10,500);unidentified.item.flags=['未鑑定']
 const q=quoteUnique(item,[row(0,21),row(0,11),row(1,15),row(-1,12),unidentified,bad])
 assert.deepEqual([q.low,q.median,q.sellers,q.skipped],[11,13,2,3])
 assert.equal(priceState(q),'candidate')
 assert.equal(priceState(quoteUnique(item,[])),'unknown')
 assert.equal(priceState(quoteUnique(item,[row(0,19),row(1,20),row(2,35),row(3,1,'exalted')])),'candidate')
})
test('同服換匯及本機快照更新，空樣本不沿用舊價',()=>{
 const now=Date.now(),book={readAt:now,prices:new Map([['divine',{unit:'exalted',price:900,volume:11}]])}
 const q=quoteUnique(item,[row(0,9900,'exalted'),row(1,10),row(2,12)],book,now)
 assert.deepEqual([q.low,q.median,q.converted],[10,11,true])
 const empty=quoteUnique(item,[],null,Math.max(...snap.rows.map(m=>m.time))+1)
 assert.equal(priceState(priceIndex(league,snap,{...snap,rows:[empty]}).get(dropKey(item))),'unknown')
})
