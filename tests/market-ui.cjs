// 使用獨立瀏覽環境，只載入本機檔或專案的公開網頁。攔下交易站網址，逐條核對查詢。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),live=false
const output=path.resolve(__dirname,'../build','market-tools')
const mime={html:'text/html',svg:'image/svg+xml',mjs:'text/javascript',css:'text/css',pack:'application/octet-stream',json:'application/json'}
fs.mkdirSync(output,{recursive:true})
async function run(browser,native){
  const base=live?'https://henryaa.github.io/poe-tw-price/':native?'https://xingheng.local/':'https://xingheng.test/'
  const ctx=await browser.newContext({locale:'zh-TW',viewport:{width:1110,height:815},serviceWorkers:'block'})
  const errors=[]
  await ctx.route('**/*',route=>{
    const url=route.request().url()
    if(!url.startsWith(base)||route.request().method()!=='GET')return route.abort()
    if(live)return route.continue()
    const file=path.resolve(root,url.slice(base.length)||'index.html')
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort()
    return route.fulfill({body:fs.readFileSync(file),contentType:mime[file.split('.').pop()]})
  })
  const p=await ctx.newPage()
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(live?20000:7200)
  await p.addInitScript(desktop=>{
    window.jobs=[];window.open=url=>window.jobs.push({action:'open',url})
    if(desktop){
      const api=new EventTarget()
      window.receive=data=>api.dispatchEvent(new MessageEvent('message',{data}))
      const delay=window.setTimeout
      window.setTimeout=(fn,t,...args)=>delay(fn,t>=2400&&t<10000?80:t,...args)
      api.postMessage=t=>window.jobs.push(JSON.parse(t))
      Object.defineProperty(window.chrome,'webview',{value:api})
    }
  },native)
  const $=s=>p.locator(s),click=s=>$(s).click()
  const last=action=>p.evaluate(a=>window.jobs.filter(x=>x.action===a).at(-1),action)
  const shot=async(name,sel)=>{
    await p.mouse.move(0,0)
    const target=sel?$(sel):p
    await target.screenshot({animations:'disabled',path:path.join(output,name+'.png')})
  }
  const fits=async selectors=>{
    const problems=await p.evaluate(s=>[...document.querySelectorAll(s)].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className),selectors)
    assert.deepEqual(problems,[])
  }
  await p.goto(base,{waitUntil:'networkidle'})
  await p.waitForFunction(()=>!document.getElementById('input').disabled)
  const receive=msg=>p.evaluate(msg=>window.receive(msg),msg)
  const paste=t=>p.evaluate(t=>{const d=new DataTransfer();d.setData('text/plain',t);document.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:d}))},t)
  const size=async name=>{
    for(const width of [390,320,1110]){
      await p.setViewportSize({width,height:width===320?640:844})
      await fits('html,#marketLab[open],#labBody,.labLine,.labBar,.labMetrics,.craftList,.craftOption,.trend,.recognition')
      if(width===390)await shot(name+'-390')
    }
  }
  const fixture=require('./fixtures/poe2.json').find(f=>f.name.startsWith('boots-rare')).text
  await paste(fixture);await click('#labShortcut')
  assert.match(await $('.craftTop').innerText(),/空前綴 0.*空後綴 0/)
  await $('#craftSearch').fill('移動速度')
  await $('.craftOption').first().click()
  await $('#craftSearch').fill('')
  await p.getByText('查看同底材掛單 ↗').click()
  const url=new URL((await last('open')).url)
  assert.equal(url.hostname,'pathofexile.tw')
  const q=JSON.parse(url.searchParams.get('q')).query
  assert.equal(q.type,'奢華便鞋')
  assert.equal(q.filters.type_filters.filters.rarity.option,'rare')
  assert.equal(q.stats[0].filters[0].value.min,30)
  await size('craft')
  await click('#labClose')
  await paste('原初核心');await click('#labShortcut')
  await $('#huntBoss').waitFor()
  assert.equal(await $('#huntBoss').inputValue(),'arbiter_divinity')
  await $('#huntBoss').selectOption('arbiter_ash')
  assert.equal(await $('.labLine').count(),9)
  for(let i=0;i<3;i++)await $('.labLine').nth(i).locator('input').last().fill('10')
  const first=$('.labLine').nth(3)
  await first.locator('input').first().check()
  assert.match(await $('#huntSummary').innerText(),/—/)
  await first.locator('input').nth(2).fill('50')
  await first.locator('input').last().fill('100')
  assert.deepEqual(await $('#huntSummary strong').allTextContents(),['30','50','20','240'])
  await p.evaluate(()=>document.querySelector('#marketLab').scrollTop=0)
  await size('hunt')
  if(!native){
    assert.ok(await $('#labRun').isHidden())
    await click('#labClose')
    assert.deepEqual(errors,[]);await ctx.close();return
  }
  await $('#huntBoss').selectOption('arbiter_divinity')
  await click('#labRun')
  const pending=await last('exchangeValue')
  await click('#labRun')
  const send=msg=>p.evaluate(msg=>window.receive(msg),msg)
  const now=Date.now(),h=3600000
  const history=Array.from({length:168},(_,i)=>({time:(Math.floor(now/h)-168+i)*h,price:640+50*Math.sin(i/9)+i/2,volume:50+i}))
  const hourly=[{coin:'divine',...history.at(-1),history},{coin:'chance',...history.at(-1),price:20}]
  const day=[{tag:'origin-core',price:600,unit:'exalted',volume:130},{tag:'regal',price:10,unit:'exalted',volume:130}]
  const deliver=j=>send({type:'exchangeValue',id:j.id,league:j.league,day,hourly,readAt:now})
  await deliver(pending)
  assert.equal(await $('.labLine').first().locator('input').last().inputValue(),'')
  await click('#labRun')
  await deliver(await last('exchangeValue'))
  assert.equal(await $('.labLine').first().locator('input').last().inputValue(),'600')
  await send({type:'result',id:(await last('price')).id,rows:[],error:'HTTP 429',retry:10})
  assert.match(await $('#labStatus').innerText(),/限流/)
  await click('#labClose')
  await paste('神聖石');await click('#price')
  const j=await last('exchangeValue')
  await deliver(j)
  await click('.trend summary')
  assert.match(await $('#exchangeValue').innerText(),/24h 分時成交價中位數.*24\/24/)
  assert.ok((await $('.trend svg').boundingBox()).height>50)
  await $('.trend input').press('Home')
  assert.match(await $('.trend .labNote').first().innerText(),/640 Ex/)
  await size('trend')
  await click('#navToggle');await click('#toolbox')
  await $('#utilityTabs').getByText('畫面辨識').click()
  await $('#ocrText').fill('3x 富豪石')
  await p.getByText('比對貼上的文字').click()
  await $('#runeUnit').selectOption('chance')
  await click('#batchRun')
  await deliver(await last('exchangeValue'))
  assert.match(await $('.runeTotals').innerText(),/1.5 Ch/)
  await $('#runeSource').selectOption('listing')
  assert.doesNotMatch(await $('.runeTotals').innerText(),/1.5 Ch/)
  await $('#runeUnit').selectOption('')
  await click('#batchRun')
  await send({type:'result',id:(await last('price')).id,rows:[{seller:1,units:1,amount:2,currency:'exalted'}]})
  assert.match(await $('.runeTotals').innerText(),/6 Ex/)
  await size('rune')
  assert.deepEqual(errors,[])
  await ctx.close()
}
;(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
  try{await run(b,true);await run(b,false);console.log('交易分流、七天走勢、整疊、琢玉成品、關聯、獵星、限流與取消通過')}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
