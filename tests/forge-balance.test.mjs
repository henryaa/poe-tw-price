import test from 'node:test'
import assert from 'node:assert/strict'
import {chainForecast} from '../docs/forge-chain.mjs'
import {balance,budgetOdds,merchant,rankNet,keyFor,missedItem} from '../docs/forge-balance.mjs'
import {forgePool} from '../docs/forge-pool.mjs';import d from '../docs/data/forge.json' with {type:'json'};
import {forecast} from '../docs/forge-forecast.mjs';import {scoutExample} from '../docs/forge-bench.mjs';import {listingState} from '../docs/forge-listing.mjs';import sp from '../docs/data/forge-special.json' with {type:'json'};
function sample(i=0){const {target:t,scope:b}=scoutExample(i,d);const s={...t,...listingState(b.rows[0].item,d,sp,t.base)};const pool=forgePool(d,s.base,s.level);const baseCost=b.rows[0].amount*799;const opt={restart:baseCost,baseCost,limit:300,outcomes:true};const report={...forecast(s,pool,b.prices,opt),options:opt};return {s,report,opt,top:report.rows[0]}}
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-7,a+' ≠ '+b)
const miss=(id,p,retry=false)=>({mod:{id},p,retry})
const r={method:'exact',steps:1.5,spend:12,firstCost:10,firstP:.25,rate:.5,repairUnitCost:4,maxRepairs:1,
 outcomes:{left:[],rarity:'rare',first:[miss('A',.5,true),miss('B',.25)],again:[miss('C',.5,true)]}}
const opts={baseCost:11,spent:3,gross:8,restart:1}
test('按失敗終點回收，不對繼續補救的歪詞重複入帳',()=>{
 const v=balance(r,opts,new Map([['A',1],['B',10],['C',2]]))
 near(v.credit,3);near(v.recovery,6);near(v.gross,32);near(v.net,26);near(v.total,40)
 near(v.coverage,1);near(v.repair,.5)
 const z=merchant(v,48)
 near(z.cost,26);near(z.revenue,27);near(z.profit,1);near(z.roi,1/26);near(z.loss,.5);near(z.breakEven,46)
})
test('已填重買淨額卻缺原價，不能再扣殘值。缺底價不產生利潤',()=>{
 const v=balance(r,{restart:1,floor:120},new Map([['B',90]]))
 near(v.net,25);near(v.recovery,0);assert.equal(v.total,null)
 assert.equal(merchant(v,100),null)
 const no=balance(r,{})
 assert.equal(no.net,null);assert.equal(budgetOdds(no,[100]).single,true)
 assert.equal(balance({...r,spend:null}),null)
})
test('高價可重試詞能觸發提前出售，超額收益不截成零',()=>{
 const v=balance(r,opts,new Map([['A',40]]))
 assert.equal(v.cut,40);near(v.repair,0);near(v.rate,.25)
 near(v.gross,64);near(v.recovery,80);near(v.net,-16)
 near(merchant(v,48).loss,.25)
})
test('不同歪詞價值改變排名，原價輸入按整件隔離',()=>{
 const s={base:'沙誓便鞋',level:82,mods:[]},o=r.outcomes
 const alt={...r,firstCost:11,spend:13,outcomes:{...o,left:[{id:'額外'}]}}
 const key=keyFor(missedItem(s,alt.outcomes,{id:'B'}))
 const book={gross:8,entries:new Map()},plan={rows:[r,alt],options:opts}
 assert.equal(rankNet(s,plan,book).best.index,0)
 book.entries.set(key,{manual:12})
 const result=rankNet(s,plan,book)
 assert.equal(result.best.index,1);near(result.best.net,28);near(result.rows[1].net,32)
})
test('本金機率按實際支出合併，不能預支失敗品回收，含重買與補救',()=>{
 const v=balance(r,opts,new Map([['B',10]]))
 const o=budgetOdds(v,[9,10,13,14,27,28,32,36])
 assert.equal(o.trials,0)
 assert.deepEqual(o.rates,[0,.25,.25,.5,.5,.5625,.6875,.75])
})
test('安全連抽幾何分布、預算及單件虧損率',()=>{
 const x={...r,firstP:.25,firstCost:1,rate:1,continuous:true,repairUnitCost:3,spend:10,
  outcomes:{first:[miss('a',.75,true)],again:[miss('a',.75,true)]}}
 const v=balance(x,{baseCost:10})
 near(v.net,10);near(v.repair,3)
 assert.deepEqual(budgetOdds(v,[0,1,4,7]).rates,[0,.25,.4375,.578125])
 near(merchant(v,14).loss,.5625)
})
test('多詞分支保留失手的累計花費，費用分布與原有均值一致',()=>{
 const pool=['A','B','C'].map((id,i)=>({id,group:id,side:'P',tier:1,weight:[2,3,5][i],level:1}))
 const [row]=chainForecast({base:'憶念之戒',goals:pool.slice(0,2),mods:[],rarity:'rare',level:20},pool,{崇高石:1},{limit:2})
 near(row.settled.reduce((n,[,,p])=>n+p,0),1)
 near(row.settled.reduce((n,[cost,,p])=>n+cost*p,0),row.spend)
 const m=balance(row,{baseCost:0,gross:1,floor:1})
 const odds=budgetOdds(m,[1,2,3,4]).rates
 near(odds[0],0);near(odds[1],row.rate);near(odds[3],row.rate*1.5)
 near(m.net,row.spend/row.rate)
})
test('多步抽樣成功不足 25 次不外推平均，現金機率仍可按樣本核對',()=>{
 const row={method:'sample',steps:2,rate:.5,spend:4,wins:2,settled:[[2,true],[3,false],[5,true],[6,false]]}
 const m=balance(row,{baseCost:1})
 assert.equal(m.net,null)
 assert.deepEqual(budgetOdds(m,[2,4,6]).rates,[.25,.25,.5])
 near(merchant(m,4).loss,.75)
})
test('台服三件舊掛單零回收時與原始均值相符，T2 混抗 40 D 情境與各檔預算',()=>{
 for(let i=0;i<3;i++){
  const {top,report,opt}=sample(i)
  for(const row of report.rows)if(row.mean!=null)near(balance(row,{...opt,gross:opt.baseCost}).net,row.mean)
  if(i)continue
  const v=balance(top,{...opt,gross:opt.baseCost},new Map([['ChaosResist5',40*799]]))
  near(v.recovery,40*799);near(v.total/799,1638.8447659574354)
  const odds=budgetOdds(v,[10,30,50,100].map(x=>x*799))
  near(odds.rates[0],250/28050);near(odds.rates[3],.06252989533)
  near(merchant(v,95*799).loss,.96142902059)
 }
})
test('售價採共同假設，已填 0 的分支不被覆蓋',()=>{
 const v=balance(r,{...opts,floor:10},new Map([['B',0]]))
 near(v.credit,2.5);near(v.coverage,1);near(v.net,27)
})
