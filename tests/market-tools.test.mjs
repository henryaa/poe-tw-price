import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {historyFor,exchangeBook} from '../docs/exchange.mjs'
import {examples} from '../docs/core.mjs'
import {openMarket,analyze} from '../docs/analysis.mjs'
import {equipmentData,gearFromText} from '../docs/equipment.mjs'
import {encounters,encounter,relatedKey,quoteJob,unitRate,priced,listingQuote,earnings,craftOptions,craftSummary} from '../docs/market-tools.mjs'
const read=p=>readFile(new URL('../docs/'+p,import.meta.url))
const m=await openMarket(2,read),db=equipmentData(JSON.parse(await read('data/equipment.json')))
const data=JSON.parse(await read('data/codex.json'))
const hr=3600000,now=500*hr+60000
const point=(age,price,volume=12)=>({time:(500-age)*hr,price,volume})
const history=[point(1,600),point(10,500),point(0,700),point(169,350),point(5,520,0),point(10,500)]
const hourly=[{coin:'divine',...point(1,600),history},{coin:'chance',...point(1,30)}]
const book=exchangeBook({day:[{tag:'regal',unit:'divine',price:.01,volume:200}],readAt:now,hourly})
test('歷史只接受有量的完整時段，排序、去重、排除未結束及七天外資料',()=>{
  assert.deepEqual(historyFor(book,'divine',now).map(p=>p.price),[500,600])
  assert.deepEqual(historyFor(book,'exalted',now).map(p=>p.price),[1/500,1/600])
  assert.deepEqual(historyFor(book,'regal',now),[])
  assert.deepEqual(historyFor(book,'divine',now+4*hr),[])
  assert.deepEqual(historyFor({hourly:[{...hourly[0],history:[...history,point(1,610)]}]},'divine',now),[])
})
test('整疊成交按交易對方向折算，機會石與混沌石分離，過期不估',()=>{
  assert.equal(priced(book,'regal',3,'chance',now).amount,.6)
  assert.equal(priced(book,'regal',3,'exalted',now).amount,18)
  assert.equal(priced(book,'regal',3,'chaos',now),undefined)
  assert.equal(unitRate(book,'exalted','divine',now),1/600)
  assert.equal(priced(book,'regal',3,'',now+2*hr),undefined)
  assert.equal(priced(book,'not-a-tag',4,'chance',now),undefined)
})
test('掛單依同賣家去重，缺匯率不混入，排除無庫存',()=>{
  const row=(seller,amount,currency='exalted',stock=2)=>({seller,amount,currency,units:2,stock})
  const q=listingQuote([row(1,6),row(1,4),row(2,8),row(3,30,'chaos'),row(4,1,'exalted',0)],'exalted')
  assert.equal(q.count,2)
  assert.equal(q.price,3)
})
test('同一活動只帶入該首領掉落與已對照的交易版門票',()=>{
  for(const [key] of encounters){
    const {tickets,drops}=encounter(data,key,m.db)
    assert.ok(tickets.length&&drops.length)
    for(const item of [...tickets,...drops]){
      const q=quoteJob(item,m.db,'標準模式','exalted')
      assert.equal(new URL(q.url).hostname,'pathofexile.tw')
      if(item.tag)assert.deepEqual(q.body.query.want,[item.tag])
      else assert.equal(q.body.query.type,item.base)
    }
  }
  assert.equal(relatedKey(data,analyze('原初核心',m),m.db),'arbiter_divinity')
  assert.equal(relatedKey(data,analyze('瑟薇拉的第一圖印',m),m.db),'sevira')
  assert.ok(!encounter(data,'sevira',m.db).drops.some(i=>i.tw==='瑟薇拉的血瓶'))
  assert.equal(quoteJob({tag:'sep',name:'最後通牒碎片'},m.db,'標準模式','exalted'),undefined)
})
test('王戰成本、單場、每小時與兩平門票分開計算，缺值不視為零',()=>{
  const tickets=[{name:'門票',qty:3,price:10}],drops=[{active:true,name:'裝備',price:100,qty:2,rate:25,pool:true}]
  assert.deepEqual(earnings(tickets,drops,5,4),{missing:[],cost:34,revenue:50,profit:16,hourly:192,breakEven:46})
  for(const item of [{rate:null},{active:false},{price:null},{rate:-1},{qty:0}])
    assert.ok(earnings(tickets,[{...drops[0],...item}],5).missing.length)
  assert.ok(earnings(tickets,[...drops,{...drops[0],rate:80}],5).missing.length)
  assert.ok(earnings(tickets,drops,0).missing.length)
  assert.ok(earnings([{...tickets[0],price:null}],drops,5).missing.length)
})
test('原始混合詞只計一組，缺進階標頭或特殊上限保留未知',async()=>{
  const text=JSON.parse(await read('../tests/fixtures/poe2.json')).find(x=>x.name.startsWith('boots-rare')).text
  const report=t=>craftSummary(analyze(t,m),gearFromText(t,2,db),t,db)
  const full=report(text)
  assert.deepEqual(full.free,[0,0])
  assert.deepEqual(full.states,['褻瀆','工藝'])
  assert.equal(report(examples.稀有()).free,null)
  assert.equal(craftSummary(analyze(text,m),null,text+'\n允許額外前綴',db).free,null)
  assert.equal(craftSummary(analyze(text,m),null,text+'\n已汙染',db).locked,true)
})
test('高階區間使用目標底材及物等，缺少等級不借用其他裝備',()=>{
  const range=(base,level)=>craftOptions(db,m.db.trade,base,level)
  assert.ok(range('奢華便鞋',80).some(t=>t.entry.label.includes('移動速度')&&t.min===30))
  assert.ok(!range('奢華便鞋',1).some(t=>t.entry.label.includes('移動速度')&&t.min===30))
  assert.deepEqual(range('奢華便鞋',0),[])
  assert.deepEqual(range('不存在的底材',80),[])
})
