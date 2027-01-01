// 本機試用版與一般瀏覽器。遊戲擷取、剪貼簿、交易均以隔離訊息驗收。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),live=false
const types={html:'text/html',svg:'image/svg+xml',mjs:'text/javascript',css:'text/css',pack:'application/octet-stream',json:'application/json'}
const out=path.resolve(__dirname,'../build/jade-check')
fs.mkdirSync(out,{recursive:true})
async function run(browser,native){
  const base=live?'https://henryaa.github.io/poe-tw-price/':native?'https://xingheng.local/':'https://xingheng.test/'
  const ctx=await browser.newContext({locale:'zh-TW',viewport:{width:1110,height:815},serviceWorkers:'block'})
  await ctx.route('**/*',r=>{
    const url=r.request().url()
    if(!url.startsWith(base)||r.request().method()!=='GET')return r.abort()
    if(live)return r.continue()
    const file=path.resolve(root,url.slice(base.length)||'index.html')
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return r.abort()
    return r.fulfill({body:fs.readFileSync(file),contentType:types[file.split('.').pop()]})
  })
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(live?25000:5000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(desktop=>{
    window.jobs=[]
    window.open=url=>window.jobs.push({action:'open',url})
    if(!desktop)return
    const api=new EventTarget()
    api.postMessage=s=>window.jobs.push(JSON.parse(s))
    Object.defineProperty(window.chrome,'webview',{value:api})
    window.receive=data=>api.dispatchEvent(new MessageEvent('message',{data}))
  },native)
  const $=s=>p.locator(s),click=s=>$(s).click()
  const last=a=>p.evaluate(action=>window.jobs.filter(x=>x.action===action).at(-1),a)
  const receive=msg=>p.evaluate(data=>window.receive(data),msg)
  const paste=text=>p.evaluate(s=>{
    const d=new DataTransfer();d.setData('text/plain',s)
    document.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:d}))
  },text)
  const ready=()=>p.waitForFunction(()=>document.querySelector('#input:enabled'))
  const shot=async name=>{
    await p.mouse.move(0,0)
    await p.screenshot({path:path.join(out,name+'.png'),caret:'hide',animations:'disabled'})
  }

  if(native)await p.addInitScript(()=>{window.gearReview=true})
  await p.goto(base,{waitUntil:'networkidle'}); await ready()
  const hit=name=>p.getByRole('button',{name,exact:true}).last().click()
  const fits=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('dialog[open],#forgeInner,.fgCard,.fgQuick,.fgTerms,.fgAdjust,.fgEditing,.fgStarters,.uniqueMatch,.bar')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.id||x.className)),[])
  const screen=async name=>{
    for(const [width,height] of [[320,660],[390,844],[800,670],[1110,815]]){
      await p.setViewportSize({width,height});await fits()
      if(width<=730&&await $('.fgTerms').isVisible()){
        const list=await $('.fgTerms').boundingBox(),card=await $('.fgCard').boundingBox()
        assert.ok(list.y+list.height<=card.y,'item card overlaps choices')
      }
      if(native&&(width===390||width===1110))await shot(name+'-'+width)
    }
  }
  assert.equal(await $('body').getAttribute('data-theme'),'gilded')
  if(native){
    await click('#navToggle');await click('#prefs')
    for(const [theme,color] of Object.entries({night:'#0a111b',jade:'#0a111b',iris:'#0a111b',amber:'#0a111b',artisan:'#0d1114',gilded:'#0e0d0c'})){
      await $('#optTheme').selectOption(theme)
      assert.equal(await $('body').getAttribute('data-theme'),theme)
      assert.equal(await p.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--ground').trim()),color)
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('xingheng.tw.settings')).theme),theme)
    }
    await $('#optTheme').selectOption('artisan')
    await p.reload({waitUntil:'networkidle'});await ready()
    assert.equal(await $('body').getAttribute('data-theme'),'artisan')
    await shot('主畫面')
  }
  await click('#forgeDesk');await $('.fgStarters').waitFor()
  assert.equal(await $('#forgeTabs button:visible').count(),4)
  await screen('起步')
  await $('.fgStarters button').first().click()
  assert.equal(await $('.fgPending').count(),2)
  assert.match(await $('.fgCard').innerText(),/沙誓便鞋/)
  assert.equal(await $('.fgQuick .fgMetric').count(),3)
  await hit('移速')
  if(!await $('.fgRanks').count())await $('.fgTermName').filter({hasText:'移動速度'}).first().click()
  assert.equal(await $('.fgRanks button').count(),6)
  await screen('選階')
  await click('.fgRanks [data-tier="1"]')
  assert.match(await $('.fgPending').first().innerText(),/35%/)
  await hit('復原')
  assert.match(await $('.fgPending').first().innerText(),/30%/)
  await hit('重做')
  assert.match(await $('.fgPending').first().innerText(),/35%/)
  await $('.fgAdjust button').first().click()
  assert.equal(await $('.fgPending').count(),1)
  await hit('復原')
  assert.equal(await $('.fgPending').count(),2)
  await click('#forgeTools');await click('#forgeTabs [data-page="2"]')
  await click('#forgeTabs [data-page="0"]')
  assert.ok(await p.getByRole('button',{name:'復原',exact:true}).isDisabled())
  const original=await $('.fgCard').innerText()
  if(native){
   await receive({type:'uniqueKey',enabled:true})
   await receive({type:'uniqueOcr',lines:[{text:'魔 血'},{text:'實用腰帶'}]})
  }else{
   await click('#forgeClose');await click('#uniqueScan')
   await $('#uniqueText').fill('魔血\n實用腰帶');await hit('比對文字')
  }
  await $('.uniqueMatch').first().waitFor()
  assert.equal(await $('#uniqueStatus').getAttribute('data-kind'),'exact')
  assert.match(await $('.uniqueMatch').innerText(),/400 D/)
  assert.equal(await last('price'),undefined)
  await screen('辨識')
  if(native){
   await hit('更新台服掛價')
   const job=await last('price')
   assert.ok(job.sampleOnly&&job.body.includes('魔血')&&job.body.includes('實用腰帶'))
   assert.ok(!job.body.includes('魔 血'))
   await receive({type:'result',id:job.id,total:3,rows:[17,21,22].map((amount,seller)=>({seller,amount,currency:'divine',units:1,item:{name:'魔血',base:'實用腰帶',rarity:'unique'}}))})
   await p.getByText('掛價中位數 21 D').waitFor()
   await hit('選擇截圖');assert.ok(await last('uniqueFile'))
   await receive({type:'uniqueOcr',cancelled:true})
   assert.equal(await $('.uniqueMatch').count(),0)
   await hit('貼上截圖');assert.ok(await last('uniqueClipboard'))
   await receive({type:'uniqueOcr',error:'沒有圖片'})
   assert.match(await $('#uniqueStatus').innerText(),/沒有圖片/)
   await receive({type:'uniqueKey',enabled:false,conflict:true})
   assert.match(await $('#uniqueLens').innerText(),/占用/)
  }
  await $('#uniqueText').fill('未鑑定\n重革腰帶');await hit('比對文字')
  await p.waitForSelector('#uniqueStatus[data-kind=candidate]')
  assert.ok(await $('.uniqueMatch').count()>0)
  assert.match(await $('.uniqueMatch strong').first().innerText(),/候選/)
  await $('#uniqueText').fill('增加 30% 移動速度');await hit('比對文字')
  await p.waitForSelector('#uniqueStatus[data-kind=none]')
  assert.equal(await $('.uniqueMatch').count(),0)
  await click('#uniqueLens .link')
  if(native){
    assert.equal(await $('.fgCard').innerText(),original)
    await click('#forgeClose')
    await p.evaluate(()=>{const d=new DataTransfer();d.items.add(new File(['test'],'test.png',{type:'image/png'}));document.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:d}))})
    assert.equal(await p.evaluate(()=>window.jobs.filter(x=>x.action==='uniqueClipboard').length),2)
    await click('#uniqueLens .link')
    await receive({type:'uniqueOcr',lines:[{text:'魔血'}]})
    assert.ok(!await $('#uniqueLens').isVisible())
  }
  await click('#poe1');await $('#uniqueScan').waitFor({state:'hidden'})
  assert.deepEqual(errors,[])
  console.log(native?'Desktop':'Web','PASS workbench, tiers, history, 4 widths, unique results and isolation')
  await ctx.close()
}
;(async()=>{const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});try{await run(b,true);await run(b,false)}finally{await b.close()}})()
