import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,publicLink} from '../docs/analysis.mjs'
import {examples} from '../docs/core.mjs'
import {priceItem,readPrices,conversion,rankings,currentRates,lineFor,uniqueTasks,validateQuantity,ScanQueue,maxAge,equivalents,rateBook,hourlyTask,ratesFor,boardExtremes} from '../docs/board.mjs'
import {detectGrid,cropGrid,scanBoard,recognitionIndex,identify,matchingGrid,rememberGrid} from '../docs/board-vision.mjs'
import {exchangeBook,exchangeQuote,exchangeNote,exchangeSource} from '../docs/exchange.mjs'

const read=n=>readFile(new URL('../docs/'+n,import.meta.url))
const market=await openMarket(2,read)
const league='標準模式'
const kit=JSON.parse(await read('data/board.json'))
const index=recognitionIndex(kit)
const get=(n,i=0)=>lineFor({col:i,row:0,at:String.fromCharCode(65+i)+'1',name:n,certain:!!n},market,league)
const price=(price,coin='exalted',count=4)=>({price,coin,count})
const offer=(seller,amount,units=1,currency='exalted')=>({seller,amount,units,currency})
const cached=(p,c,n)=>({prices:[price(p,c,n)],time:1})

test('二代特徵只收錄本機名稱與固定長度數值，不含圖片網址或未支援名稱',()=>{
  assert.ok(kit.rows.length>=1400)
  for(const [w,h,names,vector] of kit.rows){
    assert.ok(w<=2&&h<=4&&w>=1&&h>=1)
    assert.equal(Buffer.from(vector,'base64').byteLength,216)
    assert.ok(names.length>0&&names.every(n=>market.db.names.has(n)))
  }
  assert.ok(kit.rows.some(t=>t[2].includes('高階崇高石')&&t[2].includes('崇高石')))
  assert.throws(()=>recognitionIndex({...kit,game:1}))
})
test('跨整點或兌價超過 30 秒時先重查匯率，兩分鐘內沿用物品報價',()=>{
  for(const [first,elapsed,shouldRefresh] of [[1000,29999,false],[1000,30000,true],[3599000,2500,true]]){
    let now=first
    const task=get('唐克哈特'),jobs=uniqueTasks([task],league),calls=[]
    const q=new ScanQueue(msg=>calls.push(msg),()=>{},()=>now)
    for(const t of jobs)q.cache.set(t.key,{time:now,rate:!!t.rate,prices:[]})
    now+=elapsed
    try{
      q.start(jobs)
      assert.equal(q.pendingRates,shouldRefresh)
      assert.equal(calls.length,shouldRefresh?1:0)
      assert.equal(q.cache.has(task.task.key),true)
    }finally{q.stop()}
  }
})
test('四種計價單位與整疊數量的最低、最高和中位數，逐一比對獨立換算結果',()=>{
  const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-9*Math.max(1,b),a+' 與 '+b+' 不符')
  const coins=['exalted','divine','chaos','chance']
  let seed=48429
  function pick(n){seed=(seed*16807)%2147483647;return seed%n}
  for(let i=0;i<180;i++){
    const rates=new Map([['exalted',1],['divine',(1+pick(95000))/100],['chaos',(1+pick(1200))/200],['chance',(1+pick(2500))/80]])
    const rows=Array.from({length:3+pick(65)},(_,j)=>offer(pick(8),1+pick(775),1+pick(10),coins[j%coins.length]))
    const prices=readPrices(rows),qty=1+pick(100)
    const all=rows.map(r=>r.amount*rates.get(r.currency)/r.units*qty)
    const sellers=new Map()
    rows.forEach((r,j)=>sellers.set(r.seller,Math.min(all[j],sellers.get(r.seller)??Infinity)))
    const sorted=[...sellers.values()].sort((a,b)=>a-b)
    const center=(sorted[Math.floor(sorted.length/2)]+sorted[Math.floor((sorted.length-1)/2)])/2
    for(const coin of coins){
      const result=conversion(prices,rates,coin,qty)
      near(result.min,Math.min(...all)/rates.get(coin))
      near(result.max,Math.max(...all)/rates.get(coin))
      near(result.amount,center/rates.get(coin))
      assert.equal(result.count,sellers.size)
      assert.equal(result.listings,rows.length)
      assert.equal(result.others.length,0)
    }
  }
})
test('掃價退回簡易解析時仍保留傳奇全文內的已知底材',()=>{
  const fallback={...market,mod:{parse:()=>({ok:false})}}
  for(const base of ['征服者鎧甲','符鍛征服者鎧甲']){
    const text='稀有度: 傳奇\n岡姆的壯志\n'+base+'\n--------\n物品等級: 80'
    const {query}=priceItem(text,fallback,league).task.job.body
    assert.equal(query.name,'岡姆的壯志')
    assert.equal(query.type,base)
  }
  assert.equal(priceItem('岡姆的壯志',fallback,league).task.job.body.query.type,undefined)
})

test('只看圖示的底材和傳奇不可冒充已讀取整件詞綴',()=>{
  const a=get('粗製弓'),b=get('岡姆的壯志')
  assert.equal(a.type,'底材')
  assert.equal(a.task.job.body.query.type,'粗製弓')
  assert.equal(a.task.job.body.query.filters.type_filters.filters.rarity.option,'nonunique')
  assert.equal(b.type,'傳奇')
  assert.equal(b.task.job.body.query.type,undefined)
  assert.equal(b.task.job.body.query.name,'岡姆的壯志')
  const shot=priceItem(examples.稀有(2),market,league)
  assert.equal(shot.type,'含詞綴')
  assert.ok(!shot.task.body.includes('暮色 指環'))
  assert.notEqual(shot.task.key,a.task.key)
  assert.throws(()=>priceItem('假項目',market,league))
  assert.throws(()=>priceItem('粗製弓',market,'../'))
  assert.throws(()=>priceItem('粗製弓',{...market,game:1},league))
})
test('保留重複位置但只查一次，未核對內容不查，聯盟隔離',()=>{
  const a=get('左旋提升之兆'),b=get('左旋提升之兆',2),c=get('獵首')
  const unknown=lineFor({name:'崇高石',certain:false,suggestions:['崇高石','完美崇高石']},market,league)
  assert.equal(unknown.task,null)
  assert.deepEqual(uniqueTasks([unknown],league),[])
  const jobs=uniqueTasks([a,b,c,unknown],league)
  assert.equal(jobs.length,6)
  assert.deepEqual(jobs.slice(0,2).map(t=>[t.job.body.query.want[0],t.job.body.query.have[0]]),[['divine','exalted'],['chaos','exalted']])
  assert.ok(jobs.filter(t=>t.op!=='boardRates').every(j=>j.job.league===league&&j.job.game===2&&new URL(publicLink(j.job)).host==='pathofexile.tw'))
  assert.equal(jobs[2].op,'boardRates')
  assert.deepEqual(jobs[3].job.body.query.want,['chance'])
  assert.deepEqual(jobs[3].job.body.query.have,['exalted'])
  assert.deepEqual(jobs[4].job.body.query.want,['omen-of-sinistral-exaltation'])
  assert.deepEqual(jobs[4].job.body.query.have,['divine','exalted','chaos','chance'])
  assert.deepEqual(JSON.parse(new URL(publicLink(jobs[4].job)).searchParams.get('q')).exchange.have,jobs[4].job.body.query.have)
  assert.ok(jobs.filter(j=>j.body).every(j=>!j.body.includes('data:')&&!j.body.includes('base64')&&!j.body.includes('suggestions')))
  assert.notEqual(a.task.key,priceItem(a.name,market,'專家模式').task.key)
})
test('單件依賣家取最低後算中位數，不以最高價、同賣家大量掛單或零單位扭曲價格',()=>{
  const q=readPrices([offer(1,250,10),offer(1,3),offer(2,8,2),offer(3,9),offer(4,1,0),offer(1,2,1,'chaos'),null,offer(0,NaN)])
  assert.deepEqual([q[0].min,q[0].max,q[0].listings],[3,25,4])
  assert.deepEqual(q.map(({coin,price,count})=>({coin,price,count})),[price(4,'exalted',3),price(2,'chaos',1)])
  assert.equal(conversion([],new Map(),'exalted'),null)
  assert.equal(conversion(q,new Map([['exalted',1],['divine',100]]),'divine',3).amount,.12)
  for(const n of [-1,0,'',1.5,100000,'x'])assert.throws(()=>validateQuantity(n))
})
test('匯率只採三位以上賣家，手填只作用於本頁，缺匯率保持分組',()=>{
  const a=get('獵首'),b=get('改善之兆',1),c=get('粗製弓',2),d=get('',3)
  const list=[a,b,c,d]
  const [div,chaos]=uniqueTasks(list,league)
  const cache=new Map([[div.key,cached(100,'exalted',2)],[chaos.key,cached(3,'exalted',4)],
    [a.task.key,cached(2,'divine')],[b.task.key,cached(80,'chaos')],[c.task.key,cached(1500,'exalted')]])
  assert.ok(!currentRates(cache,league).has('divine'))
  assert.deepEqual(rankings(list,cache,league).map(t=>t.group),[0,1,3,5])
  const manual={divine:100}
  const rank=opts=>rankings(list,cache,league,{manual,...opts}).map(r=>r.line.at)
  assert.deepEqual(rank({}),['B1','A1','C1','D1'])
  assert.deepEqual(rank({mode:'asc'}),['A1','B1','C1','D1'])
  assert.deepEqual(rank({mode:'position'}),['A1','B1','C1','D1'])
  assert.equal(currentRates(cache,league,manual).get('chaos'),3)
  assert.equal(currentRates(cache,'其他聯盟').size,1)
  assert.equal(cache.get(div.key).prices[0].price,100)
  cache.set(div.key,cached(400))
  b.quantity=6
  assert.equal(rankings(list,cache,league)[0].line,a)
  assert.equal(rankings(list,cache,league,{total:true})[0].line,b)
  assert.equal(rankings([get('崇高石')],cache,league,{unit:'divine'})[0].quote.amount,.0025)
})
test('輸入透明或空白圖不會自動查價，手動框選嚴格限制範圍與尺寸',()=>{
  const bg={width:600,height:500,data:new Uint8ClampedArray(600*500*4)}
  const grid=cropGrid(bg,{x:0,y:0,w:600,h:500})
  assert.deepEqual(identify(bg,grid,index),[])
  assert.equal(detectGrid(bg),null)
  assert.equal(scanBoard(bg,index),null)
  assert.throws(()=>cropGrid(bg,{x:-1,y:0,w:600,h:500}))
  assert.throws(()=>cropGrid(bg,{x:0,y:0,w:500,h:90}))
  assert.throws(()=>cropGrid(bg,{x:0,y:0,w:600,h:500},12,0))
  assert.throws(()=>scanBoard({...bg,width:0},index))
})
test('格線偵測區分祭祀的十列金框與商店的十一列灰線，格子旁邊的留白不計入',()=>{
  for(const rows of [10,11]){
    const w=925,h=694,dx=41,margin=115,top=126
    const data=new Uint8ClampedArray(w*h*4)
    for(let y=0;y<=rows*dx;y++)for(let x=0;x<=12*dx;x++){
      if(x%dx&&y%dx)continue
      data.set(rows===11?[46,46,46,255]:[88,72,44,255],((y+top)*w+x+margin)*4)
    }
    const g=detectGrid({data,width:w,height:h})
    assert.equal(g?.rows,rows)
    assert.equal(g.cols,12)
    assert.ok(Math.abs(g.x-margin)<2&&Math.abs(g.y-top)<2&&Math.abs(g.dx-dx)<.1)
  }
})
test('長等待後自動接續，手動暫停忽略過期回應，原頁已完成的查詢不重送',()=>{
  let now=1000
  const sent=[]
  const q=new ScanQueue(v=>sent.push(v),()=>{},()=>now)
  const tasks=uniqueTasks([get('獵首'),get('左旋提升之兆')],league)
  const reply=(id,extra={})=>q.accept({id,rows:[offer(1,14)],...extra})
  try{
    q.start(tasks)
    assert.equal(sent.length,1)
    const old=sent[0].id
    assert.equal(reply(old,{error:'交易站要求等待',retry:87}),true)
    assert.match(q.message,/87 秒後自動繼續/)
    now+=86000;q.step()
    assert.equal(sent.length,1)
    now+=1000;q.step()
    assert.equal(sent.length,2)
    assert.equal(reply(old),false)
    assert.equal(sent[0].body,sent[1].body)
    reply(sent[1].id)
    assert.equal(q.cache.size,1)
    now+=5000;q.step()
    assert.equal(sent.length,3)
    q.stop()
    assert.equal(reply(sent[2].id),false)
    now+=maxAge+5000
    q.start(tasks,0,false,true)
    assert.equal(sent.at(-1).body,tasks[0].body)
    q.stop();q.start(tasks)
    assert.equal(q.cache.size,0)
  }finally{q.stop()}
})
test('交易站暫停長於五分鐘、拒絕或持續錯誤時停止，重試尊重原先間隔',()=>{
  for(const details of [{error:'限流',retry:310},{error:'目前無法提供匿名報價'}]){
    const s=[],q=new ScanQueue(v=>s.push(v),()=>{})
    const jobs=uniqueTasks([get('獵首')],league)
    q.start(jobs)
    q.accept({id:s[0].id,...details})
    assert.equal(q.running,false)
    assert.equal(s.length,1)
    q.start(jobs)
    assert.equal(s.length,1)
    q.stop()
  }
})
test('D、C 和 Ex 先逐筆算單價，再跨幣找最低、最高及每位賣家最低價的中位數',()=>{
  const valid=readPrices([
    offer('甲',2,1,'divine'),offer('甲',30,1,'chaos'),offer('乙',550,5,'exalted'),
    offer('丙',16,2,'chaos'),offer('丁',0),offer('戊',9,0),{...offer('己',1),stock:0}
  ])
  const rates=new Map([['exalted',1],['divine',100],['chaos',5]])
  const ex=conversion(valid,rates,'exalted')
  assert.deepEqual([ex.min,ex.max,ex.amount,ex.count,ex.listings],[40,200,110,3,4])
  assert.deepEqual(ex.low,{coin:'chaos',value:40,native:8})
  assert.deepEqual(ex.high,{coin:'divine',value:200,native:2})
  assert.equal(JSON.stringify(valid).includes('甲'),false)
  assert.equal(ex.others.length,0)
  assert.deepEqual(equivalents(ex,rates).map(p=>[p.coin,p.min,p.max]),[
    ['divine',.4,2],['chaos',8,40],['exalted',40,200],['chance',null,null]])
  const stack=conversion(valid,rates,'chaos',3)
  assert.deepEqual([stack.min,stack.max,stack.amount,stack.count],[24,120,66,3])
  assert.equal(stack.high.native,6)
  assert.deepEqual([conversion(valid,rates,'divine').min,conversion(valid,rates,'divine').max],[.4,2])
})
test('缺匯率的幣別另列，未換算的極端數字、無庫存與未定價不摻入範圍',()=>{
  const rates=new Map([['exalted',1],['divine',100]])
  const mixed=readPrices([offer(1,3,1,'divine'),offer(2,20),offer(3,90000,1,'chaos'),offer(4,4,1,'vaal')])
  const v=conversion(mixed,rates,'exalted')
  assert.deepEqual([v.min,v.max,v.amount,v.others.length],[20,300,160,2])
  assert.equal(equivalents(v,rates).find(p=>p.coin==='chaos').min,null)
  assert.deepEqual(conversion(mixed,rates,'chaos').others.map(p=>[p.unit,p.min,p.max]),[['exalted',20,300],['vaal',4,4]])
  assert.equal(conversion(mixed.slice(0,2),rates,'chaos').comparable,false)
  assert.equal(conversion(readPrices([offer(1,-20),{...offer(3,20),stock:0}]),rates,'exalted'),null)
  const single=conversion([price(7,'chaos',1)],rates,'divine')
  assert.deepEqual([single.unit,single.min,single.max,single.count],['chaos',7,7,1])
})
test('全頁高低點、三種排序與數量依照同一份匯率，底材和缺匯率不能冒充最高價',()=>{
  const lines=[get('獵首'),get('改善之兆',1),get('唐克哈特',2),get('粗製弓',3),get('天生權利扣環',4),get('',5)]
  const samples=[[offer(1,1,1,'divine'),offer(2,2,1,'divine'),offer(3,700)],
    [offer(1,4,1,'chaos'),offer(2,400),offer(3,340)],
    [offer(1,350),offer(2,360),offer(3,370)],[offer(1,999999)],[offer(1,9999,1,'vaal')]]
  const cache=new Map(samples.map((rows,i)=>[lines[i].task.key,{prices:readPrices(rows)}]))
  const rank=(mode='desc',opts={})=>rankings(lines,cache,league,{unit:'exalted',manual:{divine:100,chaos:5},mode,...opts})
  assert.deepEqual(rank().map(r=>r.line.at),['A1','B1','C1','E1','D1','F1'])
  assert.deepEqual(rank('asc').slice(0,3).map(r=>r.line.at),['B1','A1','C1'])
  assert.deepEqual(rank('median').slice(0,3).map(r=>r.line.at),['C1','B1','A1'])
  assert.equal(rank('position')[3].line.at,'D1')
  const range=boardExtremes(rank(),'exalted')
  assert.deepEqual([range.low.line.at,range.low.quote.min,range.high.line.at,range.high.quote.max,range.partial],['B1',20,'A1',700,true])
  lines[1].quantity=2
  assert.equal(rank('desc',{total:true})[0].line.at,'B1')
  assert.equal(rank('desc',{manual:{divine:100,chaos:250}})[0].line.at,'B1')
  assert.equal(boardExtremes(rank('desc',{pending:true}),'exalted'),null)
  assert.equal(boardExtremes(rank().filter(r=>r.group===2),'exalted').base,true)
})
test('分時成交只採同聯盟、已完結且未過期的資料，手填與足額即時掛單優先',()=>{
  const stamp=Date.UTC(2026,11,16,8),now=stamp+90*60000
  const history=k=>({coin:k,time:stamp,volume:27,price:k==='divine'?160:.75})
  const cache=new Map([[hourlyTask(league).key,{hourly:[history('divine'),history('chaos')]}]])
  const book=(t=now,manual={})=>rateBook(cache,league,manual,t)
  assert.equal(book().rates.get('chaos'),.75)
  assert.equal(book().sources.get('divine').kind,'hourly')
  assert.equal(book(stamp+15*60000).rates.size,1)
  assert.equal(book(stamp+180*60000).rates.size,1)
  assert.equal(rateBook(cache,'另一個聯盟',{},now).rates.size,1)
  const [d,c]=ratesFor(league)
  cache.set(d.key,cached(150,'exalted',3));cache.set(c.key,cached(1,'exalted',1))
  assert.equal(book().sources.get('divine').kind,'listing')
  assert.equal(book().rates.get('divine'),150)
  assert.equal(book().rates.get('chaos'),.75)
  assert.equal(book(now,{divine:140}).rates.get('divine'),140)
  assert.equal(book(now,{chaos:-1}).rates.get('chaos'),.75)
  cache.set(hourlyTask(league).key,{hourly:[{...history('chaos'),volume:0}]})
  assert.equal(book().rates.has('chaos'),false)
})
test('更新匯率只查兌價、不重查物品，等匯率完整才顯示結果，過時回應不套用',()=>{
  let now=Date.UTC(2026,11,16,9,15)
  const calls=[],row=get('左旋提升之兆')
  const q=new ScanQueue(msg=>calls.push(msg),()=>{},()=>now),tasks=uniqueTasks([row],league)
  const reply=data=>q.accept({id:q.current.id,...data})
  const step=()=>{now+=5000;q.step()}
  const rates=n=>({rows:[offer(1,n),offer(2,n),offer(3,n)]})
  try{
    q.start(tasks)
    assert.equal(q.pendingRates,true)
    reply(rates(100));step();reply(rates(5));step()
    assert.equal(calls[2].action,'boardRates')
    reply({hourly:[]});step();reply(rates(18))
    assert.equal(q.pendingRates,false)
    step();reply({rows:[offer(1,2,1,'divine'),offer(2,5,1,'chaos')]})
    assert.equal(q.running,false)
    const cached=q.cache.get(row.task.key)
    assert.equal(rankings([row],q.cache,league,{unit:'exalted'})[0].quote.max,200)
    q.start(tasks,0,'rates',true)
    step();reply(rates(120));step();reply(rates(7));step();reply({hourly:[]});step();reply(rates(20))
    assert.equal(q.cache.get(row.task.key),cached)
    assert.equal(calls.length,9)
    assert.equal(q.running,false)
    assert.equal(rankings([row],q.cache,league,{unit:'exalted'})[0].quote.max,240)
    assert.equal(rankings([row],q.cache,league,{unit:'exalted'})[0].quote.min,35)
    now+=maxAge+5;q.start(tasks,0,false,true)
    assert.ok(q.pendingRates)
    assert.equal(q.cache.get(row.task.key),cached)
    const id=q.current.id
    q.stop();assert.equal(q.accept({id,...rates(888)}),false)
  }finally{q.stop()}
})

test('重截祭祀保留原框，換解析度、改位置、移動一整格時重新定位',()=>{
  const build=(x,y,cols=12,rows=10)=>{
    const w=920,h=710,pitch=36,data=new Uint8ClampedArray(w*h*4)
    for(let j=0;j<=pitch*rows;j++)for(let i=0;i<=pitch*cols;i++){
      if(i%pitch&&j%pitch)continue
      data.set([104,88,52,255],4*((y+j)*w+x+i))
    }
    return {data,width:w,height:h}
  }
  const image=build(102,110),auto=detectGrid(image)
  assert.equal(auto.rows,10)
  for(const g of [auto,cropGrid(image,{x:102,y:110,w:432,h:360})]){
    const frame=rememberGrid(image,g),fresh=build(102,110)
    fresh.data.fill(255,4*(124*920+115),4*(124*920+128))
    const next=matchingGrid(fresh,frame)
    assert.deepEqual([next.x,next.y,next.dx,next.dy],[g.x,g.y,g.dx,g.dy])
    assert.equal(matchingGrid({...fresh,width:901},frame),null)
    assert.equal(matchingGrid(build(114,105),frame),null)
    assert.equal(matchingGrid(build(138,110),frame),null)
    assert.equal(matchingGrid(build(102,146),frame),null)
    assert.equal(matchingGrid(build(102,110,12,12),frame),null)
  }
})
test('新截圖遇到同一查詢時接手在途工作，不重送，跨聯盟的舊回應不混入',()=>{
  let now=2000
  const sent=[],q=new ScanQueue(m=>sent.push(m),()=>{},()=>now)
  const work=ratesFor(league),other=ratesFor('另一聯盟')
  try{
    q.start(work)
    const first=q.current
    now+=400
    q.start(ratesFor(league),0,false,false,true)
    assert.equal(sent.length,1)
    assert.equal(q.current.id,first.id)
    assert.equal(q.current.expires,first.expires)
    assert.equal(q.accept({id:first.id,rows:[offer(1,9)]}),true)
    now+=5100;q.step()
    const old=q.current.id
    q.start(other,0,false,false,true)
    assert.equal(q.accept({id:old,rows:[offer(1,99)]}),false)
    assert.ok(!q.cache.has(other[0].key))
  }finally{q.stop()}
})
test('交換成交按幣別與整疊數量換算，只影響指定排序，不產生最低或最高掛單',()=>{
  const now=Date.now(),stamp=Math.floor(now/3600000)*3600000-3600000
  const hourly=[{coin:'divine',time:stamp,volume:15000,price:100}]
  const entry={tag:'omen-of-sinistral-exaltation',unit:'exalted',price:14,volume:700}
  const exchange=exchangeBook({hourly,readAt:now,day:[entry,{...entry,unit:'divine',price:.12,volume:1}]})
  const cache=new Map([[hourlyTask(league).key,{hourly,exchange}]])
  const [d]=ratesFor(league)
  cache.set(d.key,cached(140,'exalted',4))
  assert.equal(rateBook(cache,league,{},now,true).rates.get('divine'),100)
  assert.equal(rateBook(cache,league,{divine:123},now,true).rates.get('divine'),123)
  assert.equal(exchangeQuote(exchange,'exalted',now).price,.01)
  assert.equal(exchangeQuote(exchange,'divine',now).period,'hour')
  assert.equal(exchangeQuote(exchange,'divine',now+4*3600000),null)
  assert.equal(exchangeQuote(exchange,entry.tag,now+3600001),null)
  assert.equal(exchangeQuote(exchange,entry.tag,now).price,14)
  assert.equal(exchangeQuote(exchangeBook({day:[{...entry,volume:0}],readAt:now}),entry.tag),null)
  const line=get('左旋提升之兆',1),other=get('獵首',0)
  line.quantity=3
  cache.set(other.task.key,cached(2,'divine'))
  const sorted=rankings([line,other],cache,league,{mode:'exchange',unit:'exalted',total:true})
  assert.equal(sorted[0].line,line)
  assert.equal(sorted[0].quote,null)
  assert.equal(sorted[0].exchange.value,42)
  assert.equal(boardExtremes(sorted,'exalted').low.line,other)
  assert.equal(rankings([line,other],cache,league)[0].line,other)
  assert.equal(rankings([line],cache,'另一聯盟')[0].exchange,null)
})

test('機會石本身與以機會石開價的物品，整疊、高低價及同賣家中位數',()=>{
  const ch=get('機會石'),item=get('改善之兆',1)
  assert.equal(ch.coin,'chance')
  assert.ok(!ch.task.job.body.query.have.includes('chance'))
  assert.equal(uniqueTasks([ch,ch],league).filter(t=>t.rate==='chance').length,1)
  const stack=priceItem('物品種類: 可堆疊通貨\n稀有度: 通貨\n機會石\n--------\n堆疊數量: 4/10',market,league)
  assert.equal(stack.quantity,4)
  assert.equal(stack.coin,'chance')
  const cache=new Map([[item.task.key,{prices:readPrices([offer(1,4,2,'chance'),offer(1,51),offer(2,1,1,'chaos')])}]])
  const manual={chance:20,chaos:5,divine:100}
  ch.quantity=4;item.quantity=2
  const rows=rankings([ch,item],cache,league,{manual,unit:'exalted',total:true})
  assert.deepEqual(rows.map(x=>x.quote.max),[102,80])
  assert.deepEqual([rows[0].quote.min,rows[0].quote.amount,rows[0].quote.count],[10,45,2])
  const q=rankings([ch,item],cache,league,{manual,unit:'chance'})[0].quote
  assert.deepEqual([q.min,q.amount],[.25,1.125])
  assert.ok(Math.abs(q.max-2.55)<1e-12)
  assert.equal(boardExtremes(rows,'exalted').high.line,item)
  assert.equal(rankings([ch],cache,league,{unit:'exalted'})[0].quote.comparable,false)
})

test('機會石分時成交、掛單中位、24h 交易對、過期與手填',()=>{
  const h=3600000,now=50*h,stamp=now-h
  const hourly=[{coin:'divine',time:stamp,price:100,volume:200},{coin:'chaos',time:stamp,price:2,volume:60},{coin:'chance',time:stamp,price:25,volume:40}]
  const day=[{tag:'chance',unit:'exalted',price:30,volume:400}]
  const book=hours=>({hourly:hours,exchange:exchangeBook({hourly:hours,readAt:now,day})})
  const key=hourlyTask(league).key,task=ratesFor(league).find(t=>t.rate==='chance')
  const cache=new Map([[key,book(hourly)]])
  const rate=(t=now,m={})=>rateBook(cache,league,m,t).sources.get('chance')
  assert.equal(rate().price,25)
  assert.equal(rate(now,{chance:.75}).price,.75)
  assert.equal(rateBook(cache,'另一聯盟',{},now).rates.has('chance'),false)
  assert.equal(rate(now+2*h),undefined)
  cache.set(key,book([]))
  assert.deepEqual([rate().kind,rate().price],['day',30])
  cache.set(task.key,cached(.25,'exalted',3))
  assert.equal(rate().price,.25)
  cache.set(task.key,cached(999,'exalted',2))
  assert.equal(rate().price,30)
  const indirect=exchangeBook({day:[{tag:'chance',unit:'divine',price:.04,volume:200}],readAt:now})
  cache.set(key,{exchange:indirect})
  assert.equal(rate(),undefined)
  assert.equal(rate(now,{divine:500}).price,20)
  assert.equal(rate(now+h+1,{divine:500}),undefined)
  const q=new ScanQueue(()=>{},()=>{},()=>now)
  try{
    q.start([hourlyTask(league),task])
    q.accept({id:q.current.id,hourly,day,readAt:now})
    assert.equal(q.running,false)
    assert.equal(currentRates(q.cache,league,{},now).get('chance'),25)
    const deal=exchangeQuote(q.cache.get(key).exchange,'chance',now)
    assert.deepEqual([deal.volumeUnit,deal.unit,deal.source],['chance','exalted','chance'])
    assert.equal(exchangeSource(deal),'https://poe2db.tw/tw/Economy_chance')
    assert.match(exchangeNote(deal),/40 Ch$/)
  }finally{q.stop()}
})
