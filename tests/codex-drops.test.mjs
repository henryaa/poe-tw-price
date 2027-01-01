import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog} from '../docs/core.mjs'
import {priceCatalog,withDrops,traded,inKind} from '../docs/codex-drops.mjs'
import {dropKey,expandDrops,priceJob,priceState,quoteUnique,priceIndex} from '../docs/codex-valuables.mjs'
import {exchangeBook} from '../docs/exchange.mjs'
const read=f=>JSON.parse(readFileSync(new URL('../docs/data/'+f+'.json',import.meta.url)))
const db=catalog(read('poe2')),snap=read('codex-extra-prices'),league=snap.league
const data=withDrops(expandDrops(read('codex'),read('codex-unique')),read('codex-gems'),db,snap.market)
const items=priceCatalog(data,db),find=tw=>items.find(i=>i.tw===tw)
const gem=find('沃拉娜的圍攻')
test('台服寶石完整收錄，保留傳奇異底與未切割等級，族裔輔助皆可查來源',()=>{
 const gems=items.filter(i=>['support','gem','skill'].includes(i.category))
 assert.deepEqual(new Set(gems.map(i=>i.tw)),new Set([...db.names].filter(([,v])=>v[0]==='寶石').map(([tw])=>tw)))
 assert.equal(gems.length,995)
 assert.equal(items.filter(i=>i.category==='unique').length,826)
 assert.equal(items.filter(i=>inKind(i,'lineage')).length,88)
 assert.equal(items.filter(i=>inKind(i,'uncut')).length,42)
 assert.equal(items.filter(i=>inKind(i,'gems')).length,1037)
 assert.equal(new Set(items.map(dropKey)).size,items.length)
 assert.ok(items.every(i=>i.group==='world'||data.groups.some(g=>g.key===i.group)))
})
test('查價工作分開送出寶石、傳奇和通貨查詢，無法跨聯盟套用成交快照',()=>{
 const q=priceJob(gem,league).body.query
 assert.equal(q.type,gem.tw)
 assert.equal(q.name,undefined)
 assert.deepEqual(q.filters.misc_filters.filters,{corrupted:{option:'false'}})
 assert.equal(priceJob(find('卡蘭德的魔鏡'),league).op,'exchange')
 assert.equal(priceIndex('標準模式',snap).size,0)
 assert.equal(priceIndex(league,snap).size,snap.rows.length)
 assert.ok(snap.rows.every(q=>items.some(i=>dropKey(i)===dropKey(q))))
 assert.equal(snap.rows.filter(q=>q.kind==='exchange'&&priceState(q)==='high').length,19)
 assert.equal(priceState(priceIndex(league,snap).get(dropKey(gem))),'candidate')
})
test('過濾異名、汙染及同賣家，嚴格高於門檻，更新空樣本不殘留高價',()=>{
 const row=(seller,amount,base=gem.tw,flags=[])=>({seller,amount,item:{base,flags},currency:'divine',units:1})
 const q=quoteUnique(gem,[row(1,500),row(1,12),row(2,25),row(3,14),row(4,28,'異名'),row(5,45,gem.tw,['已汙染'])])
 assert.deepEqual([q.median,q.low,q.sellers,q.skipped],[14,12,3,2])
 assert.equal(priceState(q,14),'below')
 assert.equal(priceState(q,13.999),'high')
 const empty=quoteUnique(gem,[],null,q.time+1)
 assert.equal(priceState(priceIndex(league,{...snap,rows:[q,empty]}).get(dropKey(gem))),'unknown')
})
test('交換價以每件折 D，拒絕過期成交表、零成交量及無庫存掛單',()=>{
 const item=find('光明之兆'),now=Date.now()
 const book=exchangeBook({readAt:now,day:[{tag:item.tag,unit:'exalted',price:22000,volume:88},{tag:'divine',unit:'exalted',price:1000,volume:250}]})
 const q=traded(item,book,now)
 assert.equal(q.median,22)
 assert.equal(priceState(q),'high')
 assert.equal(priceState({...q,volume:0}),'unknown')
 assert.equal(traded(item,book,now+3600001),null)
 const row={seller:0,amount:25,units:2,currency:'divine',stock:2}
 const bulk=quoteUnique(item,[row,{...row,stock:0,seller:1}])
 assert.equal(bulk.median,12.5)
 assert.equal(bulk.sellers,1)
})
test('圖示按底材區分，完整核對族裔輔助與傳奇以及兩個 HTTPS 來源',()=>{
 const icons=read('drop-icons').icons
 assert.ok(items.filter(i=>inKind(i,'lineage')||i.category==='unique').every(i=>icons[dropKey(i)]||icons[i.tw]))
 assert.equal(new Set(items.filter(i=>i.tw==='巨光譜').map(i=>icons[dropKey(i)])).size,3)
 assert.ok(Object.values(icons).every(u=>['https://web.poecdn.com','https://cdn.poe2db.tw'].includes(new URL(u).origin)))
})
