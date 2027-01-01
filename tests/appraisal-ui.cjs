// 使用獨立瀏覽環境，只載入本機檔或專案的公開網頁。攔下交易站網址，逐條核對查詢。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),live=false
const output=path.resolve(__dirname,'../build','appraisal-check')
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
  p.setDefaultTimeout(live?20000:4500)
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
  await click('.examples button:nth-of-type(2)')
  assert.ok(await $('#equipmentSource #item').isVisible())
  if(!native){
    await p.getByText('鑑金 · 分組比價').click()
    assert.ok(await $('#auditStart').isHidden())
    await $('#auditRows button').first().click()
    assert.equal(new URL((await last('open')).url).hostname,'pathofexile.tw')
    await click('#auditClose')
    assert.deepEqual(errors,[])
    await ctx.close()
    return
  }
  await click('#findTradeGroup > summary')
  await click('#findOptions > summary')
  await $('#findRarity').selectOption('normal')
  await $('#findFracture').selectOption('false')
  await $('#findListed').selectOption('1day')
  await $('#findStatus').selectOption('securable')
  await click('#price')
  let cmd=await last('price')
  const original=JSON.parse(cmd.body).query
  assert.equal(original.filters.type_filters.filters.rarity.option,'normal')
  assert.equal(original.filters.misc_filters.filters.fractured_item.option,'false')
  assert.equal(original.status.option,'securable')
  assert.equal(original.filters.trade_filters.filters.indexed.option,'1day')
  const result=(id,rows=[])=>receive({type:'result',id,rows,total:rows.length,sample:rows.length})
  await result(cmd.id)
  assert.equal(await $('.trialAction').count(),4)
  await shot('zero')
  await p.getByText('試查 · 不指定詞綴',{exact:true}).click()
  cmd=await last('price')
  assert.equal(JSON.parse(cmd.body).query.stats[0].filters.length,0)
  await result(cmd.id)
  await click('#trialBanner button')
  assert.ok(await $('#trialBanner').isHidden())
  assert.equal(await $('#findRarity').inputValue(),'normal')
  await $('#findRarity').selectOption('rare')
  await $('#findFracture').selectOption('true')
  await click('#price')
  cmd=await last('price')
  assert.equal(JSON.parse(cmd.body).query.filters.misc_filters.filters.fractured_item.option,'true')
  const rows=price=>Array.from({length:5},(_,seller)=>({seller,amount:Math.max(1,price+seller-2),units:1,currency:'divine'}))
  await result(cmd.id,rows(8))
  await click('.auditOpen')
  const groups=await $('#auditRows .auditRow').allInnerTexts()
  assert.equal(groups.length,5,'貼裝比價應保留原底材參考，實際分組為 '+groups.join('、'))
  assert.ok(groups.some(text=>text.includes('底材參考 · 藍玉戒指')))
  assert.equal(await $('#auditCurrency').inputValue(),'divine')
  const job=async n=>{
    await p.waitForFunction(n=>window.jobs.filter(j=>j.sampleOnly).length>=n,n)
    return (await last('price'))
  }
  await click('#auditStart')
  for(const [i,price] of [8,6,3,2,2].entries()){
    const j=await job(i+1)
    assert.ok(j.sampleOnly)
    assert.equal(JSON.parse(j.body).query.filters.trade_filters.filters.price.option,'divine')
    await result(j.id,i===3?[]:rows(price))
  }
  assert.match(await $('#auditRows').innerText(),/\+5/)
  assert.match(await $('#auditRows').innerText(),/樣本不足/)
  for(const width of [390,320,1110]){
    await p.setViewportSize({width,height:width===320?640:844})
    await fits('#audit,#auditRows,.auditRow,#auditFoot')
    await shot('audit-'+width)
  }
  await click('#auditStart')
  const late=await job(6)
  await click('#auditCancel')
  await result(late.id,rows(77))
  assert.ok(!(await $('#auditRows').innerText()).includes('77'))
  await click('#auditStart')
  const limited=await job(7)
  await receive({type:'result',id:limited.id,retry:30,error:'HTTP 429'})
  assert.match(await $('#auditStatus').innerText(),/停止/)
  await click('#auditClose')
  assert.match(await $('#output .metrics').innerText(),/8/)
  assert.deepEqual(errors,[])
  await ctx.close()
}
;(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
  try{await run(b,true);await run(b,false);console.log('白裝、破裂、試查回復、鑑金價差、取消、限流及網頁分組通過')}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
