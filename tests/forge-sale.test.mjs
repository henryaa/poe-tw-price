import test from 'node:test'
import assert from 'node:assert/strict'
import {saleQuery,saleQuote,coreReference} from '../docs/forge-sale.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}
import atlas from '../docs/data/affix-tw.json' with {type:'json'}

// 全部時刻、賣家及價格為合成案例，測試僅使用本機台服詞庫。
const league='瓦爾克拉斯征服者',time=Date.parse('2026-12-29T20:00:00+08:00'),hour=3600000
const line=(tier,text,label='一般')=>({tier,text,label})
const base='憶念之戒'
const int=line('S1','+32點智慧','破裂'),mana=line('P1','+170最大魔力')
const item={base,baseType:base,ilvl:81,rarity:'Rare',mods:[int,mana]}
const parse=i=>listingState(i,data,special,i.base)
const s=parse(item)
const row=(seller,amount,age=0,fields={})=>({
 seller,amount,units:1,currency:'exalted',indexed:new Date(time-age).toISOString(),item,...fields
})
const quote=(rows,state=s,prices={},batch={})=>saleQuote(state,{league,time,rows,...batch},data,special,prices)

test('只送失誤後實物的可查詞，使用正確機制、稀有、物等、未汙染與價格升序',()=>{
 const state={...s,account:'私人資料',goals:[{text:'無關目標'}],notes:'私人備註',mods:s.mods.map(m=>({...m,actual:'玩家文字'}))}
 const before=structuredClone(state)
 const {job,fields,omitted}=saleQuery(state,league,{atlas})
 assert.deepEqual(state,before)
 assert.equal(job.op,'search')
 assert.equal(job.game,2)
 assert.equal(job.league,league)
 assert.deepEqual(job.body.sort,{price:'asc'})
 const q=job.body.query
 assert.equal(q.type,base)
 assert.equal(q.filters.type_filters.filters.rarity.option,'rare')
 assert.equal(q.filters.type_filters.filters.ilvl.min,81)
 assert.equal(q.filters.misc_filters.filters.corrupted.option,'false')
 assert.deepEqual(q.stats,[{type:'and',filters:[
  {id:'fractured.stat_328541901',value:{min:31}},{id:'explicit.stat_1050105434',value:{min:165}}
 ]}])
 assert.equal(fields.length,2)
 assert.deepEqual(omitted,[])
 assert.doesNotMatch(decodeURIComponent(JSON.stringify(job)),/私人|玩家文字|無關目標/)
 assert.deepEqual(JSON.parse(new URL(job.url).searchParams.get('q')),job.body)
})

test('同碼前後綴合計後仍須逐組比對，複合詞和缺碼不偽造交易條件',()=>{
 const both=parse({...item,mods:[line('P1/S2','增加30%找到的物品稀有度')]})
 const {fields}=saleQuery(both,league,{atlas})
 assert.equal(fields.length,1)
 assert.equal(fields[0].min,both.mods.reduce((sum,m)=>sum+m.min,0))
 const complex={...s.mods[1],parts:[{},{}],text:'複合效果'}
 const x=saleQuery({...s,mods:[...s.mods,complex]},league,{atlas:{...atlas,entries:{'explicit.stat_1050105434':[]}}})
 assert.equal(x.fields.length,1)
 assert.deepEqual(x.omitted,[s.mods[0].text,'複合效果'])
 assert.throws(()=>saleQuery({...s,mods:[complex]},league,{atlas}),/單詞/)
 assert.throws(()=>saleQuery(s,league,{atlas,international:true}),/台服/)
 for(const patch of [{rarity:'magic'},{level:0},{unknown:['未知']},{corrupted:true},{mods:[]}]){
  assert.throws(()=>saleQuery({...s,...patch},league,{atlas}))
 }
})

test('0 和 24 小時含，三位新賣家只採新單，每人最低價，帶時區可跨日比對',()=>{
 const list=[row(0,10),row(1,40,24*hour),row(2,25,0,{indexed:'2026-12-29T19:45:00+08:00'}),
  row(2,20,100),row(3,1,72*hour),row(2,1,100*hour)]
 const result=quote(list)
 assert.deepEqual([result.price,result.low,result.high,result.count,result.fresh,result.old,result.excluded],[20,10,40,3,3,0,0])
 assert.deepEqual(quote(list.slice().reverse()),result)
 assert.match(result.reason,/非成交價/)
})

test('未滿三位新賣家才補滿 72 小時的九折舊單，同人優先取新單，偶數取兩中間均值',()=>{
 const r=quote([row(0,20,72*hour),row(1,80,hour),row(2,50),row(1,2,73*hour),row(3,30,80*hour),row(3,40,90*hour)])
 assert.deepEqual([r.price,r.low,r.high,r.count,r.fresh,r.old,r.excluded],[38.5,18,80,4,2,2,0])
 const old=quote([row(0,10,72*hour),row(1,20,73*hour),row(2,30,76*hour)])
 assert.deepEqual([old.price,old.old,old.fresh],[18,3,0])
})

test('24 和 72 小時前後一毫秒對應正確時段，明細和中位數同步',()=>{
 for(const [age,percent] of [[24*hour-1,100],[24*hour,100],[24*hour+1,95],[72*hour-1,95],[72*hour,90],[72*hour+1,90]]){
  const r=quote([0,1,2].map(id=>row(id,100,age)))
  assert.equal(r.price,percent)
  assert.equal(r.excluded,0)
  assert.ok(r.samples.every(x=>x.percent===percent&&x.price===percent&&x.raw===100))
 }
})
test('三段逐級補樣，同一人選最新時段最低價，九五折已補足時不取舊單',()=>{
 const rows=[row(1,50,3*hour),row(1,1,40*hour),row(2,100,26*hour),row(2,80,42*hour),row(2,2,72*hour),row(3,40,80*hour)]
 const a=quote(rows)
 assert.deepEqual([a.fresh,a.middle,a.old,a.low,a.price,a.high],[1,1,1,36,50,76])
 const b=quote([...rows,row(4,60,54*hour)])
 assert.deepEqual([b.fresh,b.middle,b.old,b.low,b.price,b.high],[1,2,0,50,57,76])
})
test('未來、無時區、非日期與缺批次時刻皆排除',()=>{
 const invalid=[row(3,30,-1),
  ...[null,'','2026-12-29T12:00:00','2026-02-30T12:00:00Z','無資料',time].map((indexed,i)=>row(10+i,1,0,{indexed}))]
 const r=quote([...invalid,row(0,1),row(1,50,72*hour)])
 assert.equal(r.excluded,invalid.length)
 assert.deepEqual([r.price,r.count,r.low,r.high,r.fresh,r.old],[null,2,1,45,1,1])
 assert.match(r.reason,/不足/)
 const missing=quote([row(1,1),row(2,2),row(3,3)],s,{},{time:null})
 assert.deepEqual([missing.price,missing.excluded],[null,3])
})

test('先逐件比對實物，再計賣家數，底材、階級、來源、空位或狀態錯誤不混入',()=>{
 const rejects=[{baseType:'藍玉戒指'},{ilvl:80},{rarity:'Magic'},{corrupted:true},{mirrored:true},
  {mods:[line('S1','+32點智慧'),mana]},{mods:[int,line('P1','+170最大魔力','褻瀆')]},
  {mods:[int,line('P2','+152最大魔力')]},{mods:[int,mana,line('S1','+32點力量')]},
  {mods:[int]},{mods:[int,line('','不明效果')]}]
 const invalid=rejects.map((patch,i)=>row(10+i,1,0,{item:{...item,...patch}}))
 const peer={...item,ilvl:82,mods:[line('P1','+166最大魔力'),line('S1','+31點智慧','破裂')]}
 const r=quote([...invalid,row(1,30),row(2,40,0,{item:peer}),row(3,20,72*hour)])
 assert.deepEqual([r.price,r.count,r.fresh,r.old],[30,3,2,1])
 const weaker={...s,mods:[s.mods[0],forgePool(data,base,81).find(m=>m.group==='IncreasedMana'&&m.tier===2)]}
 assert.equal(quote([row(0,1),row(1,2),row(2,3)],weaker).count,0)
})

test('先依單價折 Ex 再依賣家取最低，未知換算、未知賣家與整疊資料不計',()=>{
 const list=[row(0,200),row(0,1,0,{currency:'divine'}),row(1,1,72*hour,{currency:'divine'}),
  row(2,70),row(-1,1),row(null,1),row(3,1,0,{units:2}),row(4,1,0,{stock:0}),row(5,1,0,{currency:'chaos'})]
 const r=quote(list,s,{神聖石:100})
 assert.deepEqual([r.count,r.price,r.low,r.high],[3,90,70,100])
 assert.equal(quote(list).price,null)
 assert.equal(quote(list,s,{},{prices:{神聖石:{price:100}}}).price,90)
 for(const bad of [{realm:'intl'},{game:1},{league:'標準模式'},{error:'429'},{sample:true}]){
  assert.equal(quote(list,{...s,league},{神聖石:100},bad).price,null)
 }
})

test('既有台服高價實物樣本只借用結構，血鍛、褻瀆複合詞與一般詞分開核對',()=>{
 const {scope}=scoutExample(2,data)
 const robe=scope.rows[0].item,state=parse(robe)
 assert.equal(state.mods.length,6)
 assert.ok(state.mods.some(m=>m.bloodforged))
 assert.ok(state.mods.some(m=>m.desecrated&&m.parts.length===2))
 const {fields,omitted}=saleQuery(state,league,{atlas})
 assert.ok(fields.length>0)
 assert.ok(omitted.length>0)
 assert.equal(saleQuote(state,scope,data,special).price,null)
 const ordinary={...robe,mods:robe.mods.map(m=>m.label==='褻瀆'?{...m,label:'一般',source:'explicit'}:m)}
 const rows=[1,2,3].map(i=>row(i,10*i,0,{item:robe}))
 const q=quote([...rows,row(4,1,0,{item:ordinary})],state)
 assert.deepEqual([q.price,q.count],[20,3])
})

// 識寶使用合成掛價，不連線交易站。所有測試先核對回傳的採樣範圍與賣家數。
const offers=(amounts,offset=0,gear=item,age=0)=>amounts.map((n,i)=>row(i+offset,n,age,{item:gear}))
const manaRoll=(n,q)=>({...item,mods:[int,line('P1','+'+n+'最大魔力')],properties:q?[q]:[]})

test('上下離群價在賣家去重之後剔除，回傳範圍及樣本只含採用的掛單',()=>{
 const rows=[...offers([1,95,100,105,110,15000]),row(1,999999)]
 const q=quote(rows)
 assert.deepEqual([q.count,q.low,q.high,q.price,q.outliers,q.confidence],[4,95,110,102.5,2,'中'])
 assert.deepEqual(q.samples.map(r=>r.price),[95,100,105,110])
 assert.match(q.reason,/離群掛價 2 筆/)
 assert.equal(q.excluded,0)
 assert.deepEqual(quote(rows.slice().reverse()),q)
})

test('小樣本離群後不足三人、兩群價格分裂與無回覆均不自動估價',()=>{
 for(const xs of [[1,100,101],[99,100,5000]]){
  const q=quote(offers(xs))
  assert.deepEqual([q.price,q.count,q.outliers,q.confidence],[null,2,1,'不足'])
 }
 const split=quote(offers([1,2,2000,3000]))
 assert.equal(split.price,null)
 assert.match(split.reason,/分歧/)
 const conflicted=quote([...offers([1,2,2000,3000]),...offers([50,51,52,53,54],4,item,73*hour)])
 assert.deepEqual([conflicted.price,conflicted.fresh,conflicted.old],[null,4,0])
 for(const q of [split,quote([]),coreReference({...s,mods:[s.mods[0]]},{},data,special)]){
  assert.equal(q.confidence,'不足')
  assert.ok(q.precision)
  assert.ok(Number.isInteger(q.outliers))
 }
})

test('新單剔除異常後才補九五折，再次達標便不加舊單；同賣家不可跨時段重用',()=>{
 const q=quote([...offers([100,105,10000]),row(2,120,30*hour),row(3,120,30*hour),row(4,120,90*hour)])
 assert.deepEqual([q.fresh,q.middle,q.old,q.outliers,q.price,q.high],[2,1,0,1,105,114])
 assert.equal(q.confidence,'低')
 assert.equal(quote(offers([95,96,97,98,99,100])).confidence,'高')
 assert.equal(quote(offers([95,96,97,98,99,100],0,item,90*hour)).confidence,'低')
})

test('同階頂值與同品質的實際掛價優先，不把品質種類不同或同賣家低規掛單當作同款',()=>{
 const target=manaRoll(179,'品質 (魔力調節): +20%')
 const state=parse(target)
 state.mods.find(m=>m.side==='P').actual='+179(165-179) 最大魔力'
 const matching=manaRoll(179,'品質（魔力調節）　+20%')
 const rows=[...offers([40,41,42],0,matching),...offers([10,11,12],3,manaRoll(176,'品質（魔力調節） +20%')),
  ...offers([20,21,22],6,manaRoll(179,'品質（生命調節） +20%')),row(1,1,0,{item})]
 const q=quote(rows,state)
 assert.deepEqual([q.price,q.count,q.outliers],[41,3,0])
 assert.match(q.precision,/頂值.*品質/)
 assert.equal(q.samples.length,3)
 assert.ok(q.reason.includes(q.precision))
})

test('只有部分詞為頂值可比時保留真實頂值掛單，原始數值未提供則回到寬階',()=>{
 const target=manaRoll(179),sameTop=n=>({...target,mods:[line('S1','+'+n+'點智慧','破裂'),target.mods[1]]})
 const rows=[...offers([30,31],0,sameTop(31)),...offers([32],2,sameTop(33)),...offers([8,9,10],3)]
 const known=quote(rows,parse(target))
 assert.deepEqual([known.count,known.price],[3,31])
 assert.match(known.precision,/同頂值/)
 const model={...s,mods:s.mods.map(m=>({...m,actual:undefined}))}
 const broad=quote(rows,model)
 assert.equal(broad.price,20)
 assert.match(broad.precision,/寬階/)
 assert.match(broad.reason,/不加估/)
})

test('優先時段有足夠寬階掛單，不以更老的同頂值掛單取代；同品質可單獨縮小樣本',()=>{
 const high=manaRoll(179,'品質 +20%')
 const rows=[...offers([10,11,12]),...offers([70,71,72],3,high,48*hour)]
 const q=quote(rows,parse(high))
 assert.deepEqual([q.fresh,q.middle,q.price],[3,0,11])
 assert.match(q.precision,/寬階/)
 const other=quote([...offers([20,21,22],3,manaRoll(176,'品質 +20%')),...offers([10,11,12])],parse(high))
 assert.deepEqual([other.price,other.count],[21,3])
 assert.match(other.precision,/同品質.*寬階/)
})

test('核心詞回傳同樣的離群統計與精度，維持僅供參考且不標成整件高可信',()=>{
 const rows=offers([1,100,101,102,103,104,105],0,{...item,mods:[...item.mods,line('S1','+32點力量')]})
 const q=coreReference(s,{time,league,rows},data,special)
 assert.deepEqual([q.price,q.outliers,q.count,q.confidence],[102.5,1,6,'中'])
 assert.match(q.precision,/核心詞/)
 assert.match(q.reason,/僅供參考/)
 assert.equal(quote(rows).price,null)
})
