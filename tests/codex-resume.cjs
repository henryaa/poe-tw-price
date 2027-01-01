// 純離線桌面模擬。所有請求僅讀 docs/，跨重載只在這個隔離分頁保存模擬訊息。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),base='https://xingheng.local/'
const out=path.resolve(__dirname,'../build/tide-check')
fs.mkdirSync(out,{recursive:true})
const mime={html:'text/html',svg:'image/svg+xml',mjs:'text/javascript',css:'text/css',pack:'application/octet-stream',json:'application/json'}
const start=Date.parse('2027-01-04T10:00:00+08:00'),due=start+1800000
const tw='沃拉娜的圍攻'

async function scenario(browser,mode){
 const cancel=mode==='cancel'
 const ctx=await browser.newContext({offline:true,serviceWorkers:'block',locale:'zh-TW',timezoneId:'Asia/Taipei',viewport:{width:1100,height:820}})
 try{
  await ctx.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url())
   if(url.origin+'/'!==base||req.method()!=='GET')return route.abort()
   const file=path.resolve(root,url.pathname.slice(1)||'index.html')
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort()
   return route.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file).slice(1)]})
  })
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.clock.install({time:new Date(start-60000)})
  await p.clock.pauseAt(new Date(start))
  await p.addInitScript(()=>{
   const bridge=new EventTarget()
   Object.defineProperty(window.chrome,'webview',{value:bridge})
   window.requests=()=>JSON.parse(sessionStorage.getItem('mockPriceLog')||'[]')
   bridge.postMessage=raw=>{
    const job=JSON.parse(raw)
    if(['price','more','exchangeValue'].includes(job.action)){
     sessionStorage.setItem('mockPriceLog',JSON.stringify([...window.requests(),{...job,at:Date.now()}]))
    }
   }
   window.reply=data=>bridge.dispatchEvent(new MessageEvent('message',{data}))
  })
  const page=p.locator('#codex .cxPage:visible'),status=page.locator('.cxQuoteSummary')
  const stop=page.getByRole('button',{name:'停止',exact:true})
  const pending=async countdown=>{
   assert.ok(await stop.isVisible(),'冷卻中可停止')
   const text=await stop.locator('..').innerText()
   assert.ok(text.includes(tw),'續查應顯示原物品')
   assert.match(text,/預計\s*10:30:00\s*恢復/,'應顯示原恢復時間，實際為 '+text)
   assert.ok(text.includes('剩餘 '+countdown),'應倒數至 '+countdown+'，實際為 '+text)
  }
  const open=async()=>{
   await p.locator('#input:enabled').waitFor()
   await p.locator('#navToggle').click()
   await p.locator('#openCodex').click()
   await p.locator('#codex .cxTabs').getByRole('button',{name:'高價掉落'}).click()
   await status.waitFor()
  }
  const lineage=()=>page.locator('select').first().selectOption('lineage')
  const requests=async(n,reason)=>{
   const jobs=await p.evaluate(()=>window.requests())
   assert.equal(jobs.length,n,reason)
   return jobs.at(-1)
  }
  const send=(job,data)=>p.evaluate(msg=>window.reply(msg),{type:'result',id:job.id,...data})
  await p.goto(base)
  await open()
  await lineage()
  if(mode==='priority'){
   await page.locator('.cxChecks>button').nth(3).click()
   await page.locator('input[type=search]').fill('艾許的')
   await page.getByRole('button',{name:/更新 2 件/}).click()
   const a=await requests(1,'第一件')
   await p.locator('#codex .heading button').click()
   await p.evaluate(s=>{
    const d=new DataTransfer();d.setData('text/plain',s)
    document.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:d}))
   },require('./fixtures/poe2.json').find(f=>f.name.startsWith('boots-rare-')).text)
   await p.locator('#price').click()
   await requests(1,'已送出的圖鑑請求完成前手動查價等候')
   await send(a,{total:0,rows:[]})
   await p.clock.runFor(300)
   const b=await requests(2,'手動優先')
   assert.ok(!b.sampleOnly)
   await p.clock.fastForward(11000)
   await requests(2,'手動進行時背景查價不得送出')
   assert.match(await p.locator('#dropProgress').innerText(),/手動/)
   await send(b,{total:0,rows:[],sample:0})
   await p.clock.runFor(1600)
   const c=await requests(3,'手動查完後恢復第二件')
   assert.notEqual(c.body,a.body)
   assert.ok(c.sampleOnly)
   await send(c,{error:'HTTP 403',retry:30})
   await p.clock.fastForward(35000)
   await requests(3,'驗證錯誤不得自動重試')
   await p.reload()
   await p.locator('#input:enabled').waitFor()
   await p.clock.runFor(1500)
   await open()
   await page.getByRole('button',{name:'繼續',exact:true}).click()
   const d=await requests(4,'手動恢復只接續第二件')
   assert.equal(c.body,d.body)
   assert.notEqual(c.id,d.id)
   await send(c,{total:0,rows:[]})
   assert.ok(await stop.isVisible())
   await send(d,{total:0,rows:[]})
   await stop.waitFor({state:'hidden'})
   assert.deepEqual(errors,[])
   console.log('批次禮讓手動、403 暫停、重開只續查未完成項目、相同舊回覆無效')
   return
  }
  const item=page.locator('.cxUnique').filter({hasText:tw})
  await item.getByRole('button',{name:'查價',exact:true}).click()
  const first=await requests(1,'單次查價只能送一次')
  const checkpoint=()=>p.evaluate(league=>JSON.parse(localStorage.getItem('xingheng.tw.codex.queue.2.'+league)),first.league)
  assert.equal(first.action,'price')
  assert.equal(first.sampleOnly,true)
  assert.equal(first.game,2)
  assert.equal(first.league,await p.locator('#league').inputValue())
  assert.equal(JSON.parse(first.body).query.type,tw)
  assert.equal(first.at,start)
  await send(first,{retry:1800,error:'HTTP 429'})
  await p.clock.runFor(1) // 執行 429 回覆排入的零延遲工作
  await requests(1,'429 不得立即重送')
  await pending('30:00')
  if(mode==='resume'){
   for(const width of [1100,390,320]){
    await p.setViewportSize({width,height:820})
    await p.mouse.move(1,1)
    assert.ok(await page.evaluate(el=>el.scrollWidth<=el.clientWidth+2))
    await p.screenshot({path:path.join(out,'cooldown-'+width+'.png'),animations:'disabled'})
   }
  }
  assert.equal((await checkpoint())?.until,due,'斷點應保存絕對截止時間')
  const repeat=item.getByRole('button',{name:'查價',exact:true})
  if(await repeat.isEnabled())await repeat.click()
  assert.equal((await checkpoint()).keys.length,1,'重複點選不得增加相同工作')
  await p.clock.runFor(6999)
  await pending('29:53')
  await requests(1,'冷卻中不重試')
  await p.reload()
  await requests(1,'重載不得提早發送')
  if(mode==='otherLeague'){
   await p.locator('#input:enabled').waitFor()
   const league=p.locator('#league')
   const other=await league.locator('option').evaluateAll((options,old)=>options.find(o=>o.value!==old&&o.value!=='*')?.value,first.league)
   assert.ok(other)
   await league.selectOption(other)
   await open()
   assert.ok((await status.innerText()).includes(other))
   await p.clock.fastForward(1801000)
   await p.clock.runFor(3000)
   await requests(1,'不得在其他聯盟接續原聯盟的查價')
   assert.deepEqual(errors,[])
   console.log('切換聯盟不誤送舊斷點')
   return
  }
  await open()
  await pending('29:53')
  await requests(1,'開啟高價頁仍在冷卻中')
  if(cancel){
   await stop.click()
   await stop.waitFor({state:'hidden'})
   assert.equal(await checkpoint(),null,'停止時清除斷點')
   await p.clock.fastForward(1800000)
   await requests(1,'停止後原計時器不得重送')
  }else{
   await p.clock.fastForward(due-start-7000-1000)
   await p.clock.runFor(999)
   await requests(1,'到期前最後 1 毫秒不得發送')
   await p.clock.runFor(1001)
   const retry=await requests(2,'期限到後應自動補查一次')
   assert.ok(retry.at>=due&&retry.at<=due+1000)
   assert.equal(retry.league,first.league)
   assert.equal(retry.game,first.game)
   assert.equal(retry.action,first.action)
   assert.equal(retry.sampleOnly,true)
   assert.deepEqual(JSON.parse(retry.body),JSON.parse(first.body))
   const rows=[18,20,21].map((amount,seller)=>({seller,currency:'divine',units:1,amount,item:{base:tw}}))
   await send(retry,{total:3,rows})
   await stop.waitFor({state:'hidden'})
   assert.equal(await checkpoint(),null,'單筆成功時清除斷點')
   await lineage()
   await item.getByText('掛價 20 D',{exact:true}).waitFor()
   await p.clock.runFor(3000)
   await repeat.click()
   await p.clock.runFor(1000)
   await requests(2,'成功後不得重複送出')
   assert.equal(await checkpoint(),null,'沿用快取不得保留待查工作')
   await item.getByText('掛價 20 D',{exact:true}).waitFor()
  }
  await p.reload()
  await open()
  await lineage()
  await p.clock.fastForward(1801000)
  await requests(cancel?1:2,'成功或取消後，重開頁面不得恢復舊斷點')
  assert.equal(await stop.isVisible(),false)
  assert.doesNotMatch(await status.innerText(),/10:30\b/)
  if(!cancel)await item.getByText('掛價 20 D',{exact:true}).waitFor()
  assert.deepEqual(errors,[])
  console.log(cancel?'停止後不自動重送，重開無舊斷點':'429 倒數、同聯盟重開、到期單次續查與報價保存通過')
 }finally{await ctx.close()}
}
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']})
 try{for(const mode of ['resume','cancel','otherLeague','priority'])await scenario(browser,mode)}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
