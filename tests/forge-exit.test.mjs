import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateMiss,saleChoice} from '../docs/forge-exit.mjs'
import {saleQuote,coreReference} from '../docs/forge-sale.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import {forecast} from '../docs/forge-forecast.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' ≠ '+b)
const miss=(id,p,retry=true)=>({mod:{id},p,retry})
const r={steps:1.5,firstP:.25,firstCost:4,repairUnitCost:3,maxRepairs:1,
 outcomes:{first:[miss('A',.5),miss('B',.25,false)],again:[miss('B',.5,false)]}}
const opts={baseCost:12,spent:4,buy:30,gross:12,mean:20}
test('已花和未來開銷分列，負差額代表出售後有餘款',()=>{
 const x=saleChoice({...opts,firstCost:4,net:41,continueCost:13})
 assert.deepEqual([x.sunk,x.profit,x.replace,x.direct,x.next,x.advantage,x.threshold],[20,21,-9,-11,30,24,17])
 const y=saleChoice({...opts,baseCost:null,net:7,gross:null,buy:null})
 assert.equal(y.profit,null);assert.equal(y.switchCost,null)
})
test('先算可補救結果，再按發生機率還原支出，無條件與條件平均分開',()=>{
 const x=evaluateMiss(r,opts,new Map([['A',5],['B',10]]))
 near(x.results[0].continueCost,13)
 near(x.results[0].advantage,-12)
 near(x.expected.total,4+.5*13+.25*20)
 near(x.expected.afterMiss,11.5/.75)
 near(x.expected.credit,.25*10+.5*.5*10)
 near(x.expected.repairs,.5);near(x.known,1)
})
test('即使可以補救也能中途賣掉，零回收與未知分開，不重複折算重買淨額',()=>{
 const x=evaluateMiss(r,{...opts,buy:null,restart:1},new Map([['A',35]]))
 near(x.known,2/3);near(x.expected.credit,17.5)
 near(x.expected.repairs,0);near(x.expected.total,4+.5*(-3)+.25*32)
 assert.equal(x.results[1].profit,null)
 assert.equal(evaluateMiss(r,{},new Map([['A',0]])).expected,null)
 assert.equal(evaluateMiss({...r,steps:0},opts),null)
 assert.equal(evaluateMiss({...r,firstP:.9},opts),null)
})
test('不限手數與有限 1000 手收斂一致，高價分支只賣一次',()=>{
 const rolls=[miss('A',.5),miss('B',.25)]
 const row={...r,maxRepairs:1000,outcomes:{first:rolls,again:rolls}}
 const prices=new Map([['A',1],['B',29]])
 const x=evaluateMiss(row,opts,prices),y=evaluateMiss({...row,continuous:true},opts,prices)
 near(y.results[0].continueCost,6.5)
 for(const key of ['cost','total','repairs','credit','exits','covered'])near(x.expected[key],y.expected[key])
 near(y.expected.credit,14.5)
})
const {target,scope}=scoutExample(0,data)
const state={...target,...listingState(scope.rows[0].item,data,special,target.base)}
test('20 D 靴 T2 混抗，歷史價格與假設 40 D 回收',()=>{
 const o={outcomes:true,restart:20*799,baseCost:20*799,limit:300,buy:95*799}
 const result=forecast(state,forgePool(data,state.base,state.level),scope.prices,o)
 const top=result.rows[0]
 const x=evaluateMiss(top,{...o,gross:o.baseCost,mean:top.mean},new Map([['ChaosResist5',40*799]]))
 assert.equal(x.results.length,38)
 const m=x.results.find(a=>a.mod.id==='ChaosResist5')
 near(m.profit,20*799-5318.44);near(m.switchCost,55*799)
 near(x.known,250/(28050-250));near(x.expected.repairs,0)
 near(x.expected.afterMiss,95*799-40*799*x.known)
})
test('只比所選核心時仍按時效及不同賣家折算，禁止寫入整件自動估價',()=>{
 const s={...state,mods:state.mods.slice(0,2)}
 const time=Date.now()
 const batch={time,rows:[12,-1,71,72,-2].map((age,i)=>({...scope.rows[0],seller:i,amount:[30,1,40,50,1][i],indexed:new Date(time-age*3600000).toISOString()}))}
 const args=[batch,data,special,{'神聖石':800}]
 assert.equal(saleQuote(s,...args).price,null)
 const q=coreReference(s,...args)
 assert.deepEqual([q.fresh,q.middle,q.old,q.excluded,q.price,q.low,q.high],[1,1,1,2,38*800,30*800,45*800])
 assert.equal(coreReference({...s,mods:s.mods.slice(0,1)},...args).price,null)
})
