import test from 'node:test'
import assert from 'node:assert/strict'
import {liveBatch,makeWatch,needsWatchName,repairWatchName,restoreWatch,watchJob,watchTarget,snapshot,pushSample} from '../docs/watch.mjs'
const query={game:2,league:'測試聯盟',op:'search',body:{query:{status:{option:'available'},name:'獵首',type:'重革腰帶',
  stats:[{type:'and',filters:[{id:'explicit.stat_1',value:{min:27}},{id:'explicit.stat_2',disabled:true}]}],
  filters:{trade_filters:{filters:{indexed:{option:'1day'},price:{option:'chaos'}}},misc_filters:{filters:{corrupted:{option:'false'}}}}}}}
const inputs={title:'測試腰帶',coin:'divine',limit:'4.5',category:'腰帶',summary:['力量 ≥ 27']}
const offer=(amount,seller,currency='divine')=>({seller,amount,units:1,currency})
test('保存當下勾選詞綴、汙染與時間，不改動查價頁的條件',()=>{
 const w=makeWatch(query,inputs)
 const live=watchJob(w)
 const q=live.body.query
 assert.equal(q.stats[0].filters.length,1)
 assert.equal(query.body.query.stats[0].filters.length,2)
 assert.equal(q.filters.misc_filters.filters.corrupted.option,'false')
 assert.equal(q.filters.trade_filters.filters.indexed.option,'1day')
 assert.deepEqual(q.filters.trade_filters.filters.price,{option:'divine',max:4.5})
 assert.deepEqual(watchJob(w,false).body.query.filters.trade_filters.filters.price,{option:'divine'})
 assert.equal(query.body.query.filters.trade_filters.filters.price.option,'chaos')
 assert.equal(new URL(live.url).origin,'https://pathofexile.tw')
 assert.deepEqual(JSON.parse(new URL(live.url).searchParams.get('q')),live.body)
 assert.deepEqual(restoreWatch(JSON.parse(JSON.stringify(w))),w)
})
test('限定底材、版本、通貨與單價範圍',()=>{
 const w=makeWatch({...query,game:1},{...inputs,exactBase:'皮革腰帶'})
 assert.match(watchJob(w).url,/\/trade\/search\//)
 assert.equal(w.body.query.type,'皮革腰帶')
 for(const amount of ['-1',0,Infinity,1e14,NaN,'xyz'])assert.throws(()=>makeWatch(query,{...inputs,limit:amount}))
 assert.throws(()=>makeWatch({...query,op:'exchange'},inputs))
 assert.throws(()=>makeWatch({...query,league:'../a'},inputs))
 assert.throws(()=>makeWatch(query,{...inputs,coin:'all'}))
})
test('即時上限另外取樣，同一賣家去重，其他幣別不混算',()=>{
 const w=makeWatch(query,inputs)
 const rows=[offer(9,1),offer(8,1),offer(12,2),offer(1,3,'chaos')]
 const a=snapshot(w,rows,1)
 assert.equal(a.count,2)
 assert.equal(a.median,10)
 assert.equal(a.min,8)
 assert.equal(pushSample(w,a).met,false)
 const none=snapshot(w,rows,2,true)
 assert.equal(none.min,null)
 assert.equal(pushSample(w,none).delta,null)
 const lower=pushSample(w,snapshot(w,[offer(4.5,1)],3,true))
 assert.deepEqual(lower,{label:'首次降到目標內',met:true,delta:-3.5})
 assert.equal(pushSample(w,snapshot(w,[offer(3,3)])).delta,-1.5)
 assert.ok(!JSON.stringify(w).includes('seller'))
})
test('只保留最近 32 筆、更換通貨重開歷史、調整門檻可保留價格',()=>{
 const w=makeWatch(query,inputs)
 for(let i=0;i<40;i++)pushSample(w,snapshot(w,[offer(i+1,5)],i))
 assert.equal(w.history.length,32)
 assert.equal(makeWatch(query,{...inputs,limit:5,prior:w}).history.length,32)
 assert.equal(makeWatch(query,{...inputs,coin:'chaos',prior:w}).history.length,0)
})

const quiver='灌注箭袋',unique='卡迪羅的詭計'
const find={game:2,finder:true,league:'瓦爾克拉斯征服者',op:'search',
  body:{query:{status:{option:'available'},type:quiver,stats:[{type:'and',filters:[]}],
    filters:{type_filters:{filters:{rarity:{option:'unique'}}}}}}}
const uniqueRow={name:unique,baseType:quiver,rarity:'Unique'}
const budget={title:unique,coin:'divine',limit:8}
test('從傳奇掛單追價帶入真名與底材，改標題、重開或改預算都不改條件',()=>{
 const target=watchTarget(find,uniqueRow)
 const w=restoreWatch(JSON.parse(JSON.stringify(makeWatch(target,{...budget,title:'我的箭袋'}))))
 const q=watchJob(w).body.query
 assert.equal(q.name,unique)
 assert.equal(q.type,quiver)
 assert.equal(watchJob(w,false).body.query.name,unique)
 assert.equal(find.body.query.name,undefined)
 assert.equal(watchTarget(find,null,{unique:true,name:unique,base:quiver}).body.query.name,unique)
 assert.equal(watchTarget(find,{...uniqueRow,rarity:'Rare'}).body.query.name,undefined)
 assert.equal(watchTarget(find,{...uniqueRow,flags:['未鑑定']}).body.query.name,undefined)
 assert.equal(watchTarget(find,null,{unique:false,name:unique,base:quiver}).body.query.name,undefined)
 assert.equal(watchJob(makeWatch(target,{...budget,limit:5,prior:w})).body.query.name,unique)
})
test('舊卡只補資料庫完全吻合的傳奇，保留暫停、預算和舊樣本，改名不重綁',()=>{
 const catalog={2:[['armour.quiver','箭袋','Quiver',[[quiver,unique,'']]]]}
 const fresh=makeWatch(find,budget)
 assert.equal(needsWatchName(fresh),false)
 const raw={...fresh,paused:true,history:[{at:1,min:8,count:1}]}
 delete raw.identity
 const old=restoreWatch(raw)
 assert.equal(needsWatchName(old),true)
 assert.equal(repairWatchName({...old,title:'我的箭袋'},catalog).body.query.name,undefined)
 assert.equal(repairWatchName({...old,game:1},catalog).body.query.name,undefined)
 assert.equal(repairWatchName(old,{2:[['','','',[['其他',unique]]]]}).body.query.name,undefined)
 const w=restoreWatch(repairWatchName(old,catalog))
 assert.equal(w.key,old.key)
 assert.equal(w.limit,old.limit)
 assert.equal(w.paused,true)
 assert.equal(watchJob(w).body.query.name,unique)
 assert.equal(w.history[0].baseOnly,true)
 assert.equal(pushSample(w,{at:3,min:7,count:1,ceiling:8}).delta,null)
 assert.equal(old.body.query.name,undefined)
})
const tagged=(id,amount,account=id,currency='divine')=>({...offer(amount,0,currency),item:uniqueRow,watchId:id,watchSeller:'s-'+account,locate:'loc-'+id})
const page=(rows,keys=rows.map(r=>r.watchId))=>({rows,watchIds:keys,sample:rows.length,total:keys.length})
test('先顯示現有掛單，再從最新一批更新，排除非目標、超額與其他通貨，重排並保留定位',()=>{
 const w=makeWatch(watchTarget(find,uniqueRow),budget)
 const a=liveBatch(w,page([tagged('b',8),tagged('a',7),tagged('c',9),tagged('d',1,'d','chaos'),
   {...tagged('wrong',1),item:{...uniqueRow,name:'別的傳奇'}}]),null,1)
 assert.deepEqual(a.offers.map(r=>r.price),[7,8])
 const b=liveBatch(w,page([tagged('e',6),tagged('b',5),tagged('f',7,'b')],['e','b','f','a']),a,2)
 assert.deepEqual(b.offers.map(r=>[r.price,r.change,r.locate]),[[5,'降價','loc-b'],[6,'新增','loc-e'],[7,undefined,'loc-a']])
 const c=liveBatch(w,page([tagged('e',6)]),b,3)
 assert.deepEqual(c.offers.map(r=>r.price),[6])
 assert.equal(liveBatch(w,page([]),c,4).offers.length,0)
 assert.equal(JSON.stringify(w).includes('loc-'),false)
})
test('超過一頁仍看得到較貴新單，單次查詢重用賣家序號不會吃掉別人的掛單',()=>{
 const w=makeWatch(watchTarget(find,uniqueRow),budget)
 const low=Array.from({length:10},(_,i)=>tagged('item'+i,1+i/2))
 const a=liveBatch(w,page(low),null,10)
 const rows=[tagged('new',8),...low.slice(1)]
 const b=liveBatch(w,page(rows,[...rows.map(r=>r.watchId),'item0']),a,20)
 assert.equal(b.offers.length,11)
 assert.equal(b.offers[0].price,1)
 assert.equal(b.offers[10].price,8)
 assert.equal(b.offers[10].change,'新增')
 const c=liveBatch(w,page(rows,[...rows.map(r=>r.watchId),'item0']),b,21)
 assert.equal(c.offers.filter(x=>x.change).length,0)
 assert.equal(liveBatch(w,page(rows,[...rows.map(r=>r.watchId),'item0']),c,900020).offers.length,10)
})

test('原本超過預算的同件掛單降到目標內，和全新刊登分開標示',()=>{
 const w=makeWatch(watchTarget(find,uniqueRow),budget)
 const old=liveBatch(w,page([tagged('high',9)]),null,10)
 assert.equal(old.offers.length,0)
 const next=liveBatch(w,page([tagged('high',7),tagged('new',8)]),old,20)
 assert.deepEqual(next.offers.map(row=>row.change),['降價','新增'])
})

test('同一賣家換件時標示新增，原件更新掛單代號時正確辨識降價',()=>{
 const w=makeWatch(watchTarget(find,uniqueRow),budget)
 const offerA={...tagged('first',7,'one'),watchItem:'item1'}
 const offerB={...tagged('second',6,'one'),watchItem:'item2'}
 const old=liveBatch(w,page([offerA]),null,1)
 const next=liveBatch(w,page([offerB]),old,2)
 assert.equal(next.offers[0].change,'新增')
 const listed={...tagged('third',5,'one'),watchItem:'item2'}
 const current=liveBatch(w,{...page([listed]),total:150},next,3)
 assert.equal(current.rows.length,1)
 assert.equal(current.offers[0].change,'降價')
 assert.equal(current.offers[0].locate,'loc-third')
})
