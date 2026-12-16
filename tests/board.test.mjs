import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,publicLink} from '../docs/analysis.mjs'
import {examples} from '../docs/core.mjs'
import {priceItem,readPrices,conversion,rankings,currentRates,lineFor,uniqueTasks,validateQuantity,ScanQueue,maxAge} from '../docs/board.mjs'
import {detectGrid,cropGrid,scanBoard,recognitionIndex,identify} from '../docs/board-vision.mjs'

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
  assert.equal(jobs.length,4)
  assert.deepEqual(jobs.slice(0,2).map(t=>[t.job.body.query.want[0],t.job.body.query.have[0]]),[['divine','exalted'],['chaos','exalted']])
  assert.ok(jobs.every(j=>j.job.league===league&&j.job.game===2&&new URL(publicLink(j.job)).host==='pathofexile.tw'))
  assert.deepEqual(jobs[2].job.body.query.want,['omen-of-sinistral-exaltation'])
  assert.ok(jobs.every(j=>!j.body.includes('data:')&&!j.body.includes('base64')&&!j.body.includes('suggestions')))
  assert.notEqual(a.task.key,priceItem(a.name,market,'專家模式').task.key)
})
test('單件依賣家取最低後算中位數，不以最高價、同賣家大量掛單或零單位扭曲價格',()=>{
  const q=readPrices([offer(1,250,10),offer(1,3),offer(2,8,2),offer(3,9),offer(4,1,0),offer(1,2,1,'chaos'),null,offer(0,NaN)])
  assert.deepEqual(q,[price(4,'exalted',3),price(2,'chaos',1)])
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
    assert.equal(sent.at(-1).body,tasks[1].body)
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
