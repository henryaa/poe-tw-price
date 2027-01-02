// 只讀本機 docs。桌面訊息由測試頁接手，瀏覽器不連線。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),base='https://xingheng.local/'
const mime={html:'text/html',svg:'image/svg+xml',mjs:'text/javascript',css:'text/css',pack:'application/octet-stream',json:'application/json'}
const boots=require('./fixtures/poe2.json').find(r=>r.name.startsWith('boots-rare')).text
const out=process.env.ENTRY_FLOW_PROOF&&path.resolve(__dirname,'../../../天工-200/星序/查詢/entry-flow')
if(out)fs.mkdirSync(out,{recursive:true})

async function run(browser,lang){
 const context=await browser.newContext({offline:true,serviceWorkers:'block',locale:'zh-TW',viewport:{width:1110,height:815}})
 try{
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url())
   if(req.method()!=='GET'||url.origin+'/'!==base)return route.abort()
   const file=path.resolve(root,url.pathname.slice(1)||'index.html')
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort()
   return route.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file).slice(1)]})
  })
  const p=await context.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(7000)
  await p.addInitScript(lang=>{
   localStorage.setItem('xingheng.language',lang)
   const api=new EventTarget()
   window.jobs=[]
   api.postMessage=s=>window.jobs.push(JSON.parse(s))
   Object.defineProperty(window.chrome,'webview',{value:api})
  },lang)
  const $=s=>p.locator(s),click=s=>$(s).click()
  const fields=['findRarity','findBudget','findCoin','findStatus','findListed','findCorrupt','findIdentified','findFracture']
  const trade=$('#findTradeGroup>summary'),es=$('#findQuick [data-stat="property.es"]')
  const check=async()=>{
   for(const id of fields){
    const field=$('#'+id)
    assert.equal(await field.count(),1,id)
    assert.ok(await field.isVisible(),id+' 必須一次展開即可操作')
    assert.equal(await field.evaluate(el=>el.closest('details').id),'findTradeGroup')
   }
   assert.equal(await $('#findOptions :is(select,input)').count(),0)
  }
  const fits=async stage=>{
   for(const width of [320,390,811,1110]){
    await p.setViewportSize({width,height:844})
    await trade.evaluate(el=>el.scrollIntoView({block:'start'}))
    const overflow=await p.evaluate(()=>[...document.querySelectorAll('html,.entryFields,#finder,#findTradeGroup,.findTrade,#equipmentExtra,#findConditions,#findSettings .heading,#findOptions,.findReview,#findRows,#findRecentPicks')]
     .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>[el.id||el.className,el.clientWidth,el.scrollWidth]))
    assert.deepEqual(overflow,[],lang+' '+stage+' '+width+' '+JSON.stringify(overflow))
    if(out&&width!==811)await p.screenshot({path:path.join(out,[lang,stage,width].join('-')+'.png'),animations:'disabled'})
   }
  }
  await p.goto(base)
  await $('#findSlot:visible').waitFor()
  await $('#findSlot').selectOption('armour.boots')
  await check()
  await $('#findBudget').fill('18')
  await $('#findCoin').selectOption('divine')
  await $('#findListed').selectOption('1day')
  await $('#findStatus').selectOption('online')
  await $('#findIdentified').selectOption('true')
  await $('#findCorrupt').selectOption('false')
  await es.click()
  await $('#findRows input[type=number]').first().fill('215')
  await click('#uncheckEquipment')
  assert.equal(await es.getAttribute('aria-pressed'),'false')
  await es.click()
  assert.equal(await $('#findRows input[type=number]').first().inputValue(),'215')
  await fits('manual')
  await trade.press('Enter')
  assert.ok(await $('#findListed').isHidden())
  assert.match(await $('#findTradeBrief').innerText(),/18/)
  assert.ok(await $('#findRows').isVisible())
  await trade.press('Space')
  await p.evaluate(text=>{
   const data=new DataTransfer();data.setData('text/plain',text)
   document.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data}))
  },boots)
  await $('#equipmentSource #item').waitFor()
  if(!await $('#findStatus').isVisible())await trade.click()
  await check()
  assert.ok(await $('#tolerance').isVisible())
  assert.ok(await $('#ilvl').isVisible())
  assert.equal(await $('#findRows .mod').count(),0)
  assert.equal(await es.getAttribute('aria-pressed'),'true')
  await es.click()
  assert.equal(await es.getAttribute('aria-pressed'),'false')
  await es.click()
  assert.equal(await es.getAttribute('aria-pressed'),'true')
  assert.equal(await $('#findRows .mod').count(),0)
  await $('#tolerance').selectOption('20')
  assert.equal(await $('#findBases').evaluate(el=>el.open),false,'改容差不應重新展開底材')
  await $('#ilvl').fill('77')
  await click('#findOptions>summary')
  await check()
  assert.ok(await $('#findOptions .findReview').isVisible())
  assert.match(await $('#findOptions .findReview').innerText(),/18/)
  if(lang==='en')assert.match(await $('#findOptions>summary').innerText(),/Gear search preview/i)
  if(out)await p.waitForFunction(()=>!document.querySelector('#toast').textContent)
  await fits('paste')
  for(const theme of ['orbit','tide','ember','classic']){
   await click('[data-skin="'+theme+'"]')
   await check()
   assert.equal(await $('#findBudget').inputValue(),'18')
   assert.equal(await $('#ilvl').inputValue(),'77')
   assert.equal(await $('#findListed').inputValue(),'1day')
   assert.equal(await es.getAttribute('aria-pressed'),'true')
   if(theme!=='classic')await fits(theme)
  }
  assert.equal(await p.evaluate(()=>window.jobs.filter(j=>j.action==='price').length),0)
  await trade.click()
  await click('#price')
  const job=await p.evaluate(()=>window.jobs.filter(j=>j.action==='price').at(-1))
  assert.ok(job,await $('#error').innerText())
  const {query:q}=JSON.parse(job.body)
  assert.deepEqual(q.filters.trade_filters.filters.price,{option:'divine',max:18})
  assert.equal(q.filters.trade_filters.filters.indexed.option,'1day')
  assert.equal(q.filters.type_filters.filters.ilvl.min,77)
  assert.equal(q.filters.misc_filters.filters.identified.option,'true')
  assert.equal(q.filters.misc_filters.filters.corrupted.option,'false')
  assert.equal(q.status.option,'online')
  await click('#clear')
  await $('.examples [data-example="通貨"]').click()
  await $('#appraisalBody').waitFor()
  assert.ok(await $('#finder').isHidden())
  assert.equal(await $('#filterFold #advanced').count(),1)
  assert.deepEqual(errors,[])
  console.log('PASS',lang,'單層交易條件、手選與貼裝合併、預覽、取消全選、篩選值及窄窗')
 }finally{await context.close()}
}
;(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']})
 try{for(const lang of ['zh-Hant-TW','en'])await run(b,lang)}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
