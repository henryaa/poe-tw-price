import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {getEventListeners} from 'node:events'
import test from 'node:test'
import {catalog} from '../docs/core.mjs'
import {fetchForgePrices} from '../docs/forge-prices.mjs'

const db=catalog(JSON.parse(await readFile(new URL('../docs/data/poe2.json',import.meta.url))))
const league='瓦爾克拉斯征服者'
const context=()=>({game:2,market:{db,game:2},db,league,prefs:{buffer:0}})
const rate=(tag,price,unit='exalted')=>({tag,unit,price,volume:11})
const day=(job,rows=[])=>({type:'exchangeValue',id:job.id,league:job.league,day:rows,readAt:Date.now()})
const listing=(seller,amount,units=1,stock=50,currency='exalted')=>({seller,amount,units,stock,currency})
const result=(job,rows)=>({type:'result',id:job.id,rows})

// 模擬 WebView2 的 JSON 訊息。測試沒有對外連線，也不呼叫 Windows 主程式。
function desktop(t,respond){
  const jobs=[],bridge=new EventTarget()
  const emit=data=>bridge.dispatchEvent(new MessageEvent('message',{data}))
  bridge.postMessage=text=>{
    const job=JSON.parse(text)
    jobs.push(job)
    queueMicrotask(()=>respond(job,emit))
  }
  globalThis.window={chrome:{webview:bridge}}
  globalThis.location={host:'xingheng.local'}
  t.after(()=>{
    delete globalThis.window
    delete globalThis.location
    delete globalThis.document
    delete globalThis.localStorage
    assert.equal(getEventListeners(bridge,'message').length,0)
  })
  return jobs
}

test('網頁版只提供 Ex 基準與手填提示，未知材料和類別標題不得查價',async()=>{
  const q=await fetchForgePrices(context(),['崇高石','神聖石','預兆','催化劑','不存在','__proto__'])
  assert.equal(q.崇高石.price,1)
  assert.match(q.神聖石.source,/網頁版.*手填/)
  for(const key of ['預兆','催化劑','不存在','__proto__']){
    assert.equal(q[key].price,null)
    assert.match(q[key].source,/無對應/)
  }
})

test('台服繁中材料、別名、相同項目去重，只須一次公開成交表',async t=>{
  const materials={
    高階崇高石:'greater-exalted-orb',完美崇高石:'perfect-exalted-orb',混沌石:'chaos',神聖石:'divine',無效石:'annul',
    富豪石:'regal',增幅石:'aug',蛻變石:'transmute',右旋提升之兆:'omen-of-dextral-exaltation',
    催化喜悅之兆:'omen-of-catalysing-exaltation',神經催化劑:'neural-catalyst',
    左旋結晶之兆:'omen-of-sinistral-crystallisation',完美心智精髓:'perfect-essence-of-the-mind',
    古老的鎖骨:'ancient-collarbone',深淵迴響之兆:'omen-of-abyssal-echoes'
  }
  const jobs=desktop(t,(job,emit)=>emit(day(job,Object.values(materials).map((tag,i)=>rate(tag,i+1)))))
  const notes=[]
  const q=await fetchForgePrices(context(),[...Object.keys(materials),'崇高石','高級崇高石','高階崇高石','右旋崇高預兆'],s=>notes.push(s))
  assert.equal(jobs.length,1)
  assert.equal(jobs[0].action,'exchangeValue')
  assert.equal(jobs[0].league,league)
  assert.equal(jobs[0].game,2)
  assert.match(notes[0],/台服/)
  for(const [i,name] of Object.keys(materials).entries()){
    assert.equal(q[name].price,i+1)
    assert.match(q[name].source,/瓦爾克拉斯征服者.*編年史成交.*24 小時.*成交量/)
  }
  assert.deepEqual(q.右旋崇高預兆,q.右旋提升之兆)
  assert.deepEqual(q.高級崇高石,q.高階崇高石)
})

test('使用完整小時的神聖石成交價折算材料，排除當前未完整時段',async t=>{
  const hour=3600000
  const time=Math.floor(Date.now()/hour)*hour
  const hourly=[{coin:'divine',time,price:123,volume:2},{coin:'divine',time:time-hour,price:600,volume:5}]
  desktop(t,(job,emit)=>emit({...day(job,[rate('divine',400),rate('regal',.02,'divine')]),hourly}))
  const q=await fetchForgePrices(context(),['富豪石','神聖石'])
  assert.equal(q.富豪石.price,12)
  assert.equal(q.神聖石.price,600)
  assert.match(q.富豪石.source,/1 D = 600 Ex/)
})
test('只查單項材料時傳遞通貨代碼，交易對分時歷史優先於日表',async t=>{
  const h=3600000,end=Math.floor(Date.now()/h)*h
  const history=Array.from({length:24},(_,i)=>({time:end-(i+1)*h,volume:20,price:i+1}))
  const hourly=[{coin:'regal',unit:'exalted',volumeUnit:'regal',...history[0],history}]
  const jobs=desktop(t,(job,emit)=>emit({...day(job,[rate('regal',400)]),hourly}))
  const q=await fetchForgePrices(context(),['富豪石'])
  assert.equal(jobs[0].currencyTag,'regal')
  assert.equal(q.富豪石.price,12.5)
  assert.match(q.富豪石.source,/分時成交價中位數.*24\/24/)
})

test('成交已過期時按指定聯盟查 Ex 掛單，忽略無關回覆、負賣家與無庫存，同賣家取最低單價',async t=>{
  const jobs=desktop(t,(job,emit)=>{
    emit({type:'result',id:job.id+1,rows:[listing(1,1)]})
    if(job.action==='exchangeValue')return emit({...day(job,[rate('annul',94)]),readAt:Date.now()-3600001})
    emit(result(job,[listing(0,8),listing(0,4,2),listing(3,21,3),listing(2,1,1,0),
      listing(-1,100),listing(4,90,1,1,'divine'),null]))
  })
  const q=await fetchForgePrices({...context(),league:'標準模式'},['剝離石','無效石'])
  assert.equal(jobs.length,2)
  const job=jobs[1]
  assert.equal(job.league,'標準模式')
  assert.equal(job.op,'exchange')
  assert.equal(job.sampleOnly,true)
  assert.deepEqual(JSON.parse(job.body).query,{status:{option:'online'},have:['exalted'],want:['annul']})
  assert.equal(q.無效石.price,4.5)
  assert.deepEqual(q.剝離石,q.無效石)
  assert.match(q.無效石.source,/標準模式.*掛單.*2 位賣家.*樣本少/)
})

test('有神聖石計價但缺換算率，無可用掛單時回傳 null',async t=>{
  desktop(t,(job,emit)=>emit(job.action==='exchangeValue'?day(job,[rate('aug',2,'divine')]):result(job,[])))
  const q=await fetchForgePrices(context(),['增幅石'])
  assert.equal(q.增幅石.price,null)
  assert.match(q.增幅石.source,/手填/)
})

test('市場、遊戲、聯盟與台服資料未一致前不發請求',async t=>{
  const jobs=desktop(t,()=>assert.fail())
  for(const patch of [{game:1},{market:null},{market:{db,game:2,global:{}}},{realm:'intl'},{realm:'cn'},
    {league:'?'},{league:''},{league:'a/b'},{league:'..'},{db:{...db}}]){
    const q=await fetchForgePrices({...context(),...patch},['神聖石'])
    assert.equal(q.神聖石.price,null)
  }
  globalThis.localStorage={getItem:()=> 'intl'}
  assert.equal((await fetchForgePrices(context(),['神聖石'])).神聖石.price,null)
  assert.equal(jobs.length,0)
})

test('回覆必須符合原始聯盟，缺漏或跨服資料均拒收',async t=>{
  const jobs=desktop(t,(job,emit)=>emit({...day(job,[rate('divine',900)]),league:'標準模式'}))
  const q=await fetchForgePrices(context(),['神聖石'])
  assert.match(q.神聖石.source,/聯盟回覆不符/)
  assert.equal(q.神聖石.price,null)
  assert.equal(jobs.length,1)
})

test('批次中切換聯盟會撤銷已取得的舊價格',async t=>{
  const s={value:league}
  globalThis.document={getElementById:id=>id==='league'?s:null}
  const jobs=desktop(t,(job,emit)=>{
    if(job.action==='exchangeValue')return emit(day(job,[rate('divine',800)]))
    s.value='專家模式'
    emit(result(job,[listing(1,6)]))
  })
  const q=await fetchForgePrices(context(),['神聖石','富豪石'])
  assert.equal(jobs.length,2)
  assert.equal(q.神聖石.price,null)
  assert.equal(q.富豪石.price,null)
  assert.match(q.富豪石.source,/已變更/)
})

test('限流即停，保留同批有效成交，其餘不報零、不再查詢',async t=>{
  const jobs=desktop(t,(job,emit)=>emit(job.action==='exchangeValue'?day(job,[rate('divine',700)]):
    {...result(job,[]),error:'HTTP 429',retry:15}))
  const q=await fetchForgePrices(context(),['神聖石','富豪石','混沌石'])
  assert.equal(jobs.length,2)
  assert.equal(q.神聖石.price,700)
  for(const key of ['富豪石','混沌石']){
    assert.equal(q[key].price,null)
    assert.match(q[key].source,/15 秒/)
  }
})

test('取消時停止接收、忽略遲到回覆，不帶回上次行情',async t=>{
  const ctl=new AbortController()
  const jobs=desktop(t,(job,emit)=>{
    if(jobs.length===2)ctl.abort()
    emit(day(job,[rate('divine',800)]))
  })
  assert.equal((await fetchForgePrices(context(),['神聖石'])).神聖石.price,800)
  const q=await fetchForgePrices({...context(),signal:ctl.signal},['神聖石'])
  assert.equal(q.神聖石.price,null)
  assert.match(q.神聖石.source,/停止/)
  assert.equal(jobs.length,2)
})

test('詞庫內各種預兆、催化劑、精髓和高階材料按完整代碼取價，不混用同類名稱',async t=>{
  const codes=[...db.currencies].filter(([tag,name])=>
    /^omen-|catalyst$|essence-of-/.test(tag)||/^(高階|完美)(蛻變石|增幅石|富豪石|崇高石|混沌石)$/.test(name))
  assert.ok(codes.length>150)
  const jobs=desktop(t,(job,emit)=>emit(day(job,codes.map(([tag],i)=>rate(tag,i+1)))))
  const q=await fetchForgePrices(context(),[...codes.map(([,name])=>name),'右旋抹除之兆','無名加冕之兆'])
  assert.equal(jobs.length,1)
  for(const [i,[,name]] of codes.entries())assert.equal(q[name].price,i+1,name)
  assert.equal(q.右旋抹除之兆.price,q.右旋抺除之兆.price)
  assert.equal(q.無名加冕之兆.price,null)
})

test('同時進行不同聯盟的批次，逆序抵達時由 ID 隔離',async t=>{
  const jobs=desktop(t,(job,emit)=>{
    if(job.id===jobs[0].id)return
    emit(day(job,[rate('divine',55)]))
    emit(day(jobs[0],[rate('divine',88)]))
  })
  const [a,b]=await Promise.all([
    fetchForgePrices(context(),['神聖石']),
    fetchForgePrices({...context(),league:'標準模式'},['神聖石'])
  ])
  assert.equal(a.神聖石.price,88)
  assert.equal(b.神聖石.price,55)
  assert.match(b.神聖石.source,/標準模式/)
  assert.notEqual(jobs[0].id,jobs[1].id)
})

test('403 停止整批，不借用上批報價或猜成零掛單',async t=>{
  const jobs=desktop(t,(job,emit)=>emit(job.action==='exchangeValue'?day(job):
    {id:job.id,type:'result',error:'HTTP 403'}))
  const q=await fetchForgePrices(context(),['混沌石','富豪石'])
  assert.equal(jobs.length,2)
  for(const quote of Object.values(q)){
    assert.equal(quote.price,null)
    assert.match(quote.source,/403/)
  }
})
