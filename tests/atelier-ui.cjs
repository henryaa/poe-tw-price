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
  // 有獨立來源時直接用無文字物品圖示。一般 CI 只檢查功能，使用既有數值特徵的灰階測試格。
  const icon=process.env.XH_TEST_ICON?fs.readFileSync(process.env.XH_TEST_ICON).toString('base64'):await p.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=120;c.height=60
   const ctx=c.getContext('2d')
   const row=(await (await fetch('./data/board.json')).json()).rows.find(r=>r[2].includes('魔血'))
   const v=Int8Array.from(atob(row[3]),c=>c.charCodeAt(0))
   for(let y=0;y<12;y++)for(let x=0;x<12;x++){
    const j=(y>>1)*6+(x>>1),l=75+v[y*12+x],a=v[144+j],b=v[180+j]
    const mid=l-.31*a-.53*b
    ctx.fillStyle='rgb('+[mid+a,mid+b,mid-a].join(',')+')';ctx.fillRect(x*10,y*5,10,5)
   }
   return c.toDataURL().split(',')[1]
  })
  const pasteImage=content=>p.evaluate(content=>{
   const d=new DataTransfer()
   d.items.add(new File([Uint8Array.from(atob(content),c=>c.charCodeAt(0))],'test.png',{type:'image/png'}))
   document.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:d}))
  },content)
  if(native){
   await receive({type:'uniqueKey',enabled:true})
   await receive({type:'uniqueOcr',id:1,hotkey:true,reading:true,width:106,height:53})
   await p.waitForSelector('#uniqueStatus[data-kind=reading]')
   assert.match(await $('#uniqueStatus').innerText(),/比對裝備圖示.*106 × 53/)
   await receive({type:'uniqueOcr',id:1,image:icon,mime:'image/png'})
  }else{
   await click('#forgeClose');await click('#uniqueScan');await pasteImage(icon)
  }
  await $('.uniqueMatch').first().waitFor()
  assert.equal(await $('#uniqueText').count(),0)
  assert.match(await $('.uniqueMatch strong').first().innerText(),/魔血/)
  assert.match(await $('.uniqueMatch').first().innerText(),/400 D/)
  assert.equal(await last('price'),undefined)
  await screen('辨識')
  if(native){
   await hit('更新台服掛價')
   const job=await last('price')
   assert.ok(job.sampleOnly&&job.body.includes('魔血')&&job.body.includes('實用腰帶'))
   assert.ok(!job.body.includes(icon))
   await receive({type:'result',id:job.id,total:3,rows:[17,21,22].map((amount,seller)=>({seller,amount,currency:'divine',units:1,item:{name:'魔血',base:'實用腰帶',rarity:'unique'}}))})
   await p.getByText('掛價中位數 21 D').waitFor()
   await hit('選擇圖片');assert.ok(await last('uniqueFile'))
   await receive({type:'uniqueOcr',cancelled:true})
   assert.equal(await $('.uniqueMatch').count(),0)
   await hit('貼上截圖');assert.ok(await last('uniqueClipboard'))
   await receive({type:'uniqueOcr',error:'沒有圖片'})
   assert.match(await $('#uniqueStatus').innerText(),/沒有圖片/)
   await receive({type:'uniqueKey',enabled:false,conflict:true})
   assert.match(await $('#uniqueLens').innerText(),/占用/)
  }
  // 模擬整張影片畫面，游標由右下向左上重框，僅以選區辨識。
  const full=await p.evaluate(async bytes=>{
   const img=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'image/png'}))
   const c=document.createElement('canvas');c.width=1000;c.height=500
   const ctx=c.getContext('2d');ctx.fillStyle='#161618';ctx.fillRect(0,0,1000,500)
   ctx.drawImage(img,200,100,400,200);img.close()
   return c.toDataURL().split(',')[1]
  },icon)
  await pasteImage(full);await p.waitForSelector('#uniqueStatus[data-kind=crop]')
  let rc=await $('#uniqueCanvas').boundingBox()
  const move=(x,y)=>p.mouse.move(rc.x+x*rc.width,rc.y+y*rc.height)
  await move(.6,.6);await p.mouse.down();await move(.2,.2);await p.mouse.up()
  await $('.uniqueMatch').first().waitFor()
  assert.match(await $('.uniqueMatch strong').first().innerText(),/魔血/)
  await $('#uniqueCanvas').scrollIntoViewIfNeeded()
  rc=await $('#uniqueCanvas').boundingBox()
  await move(.98,.95);await p.mouse.down();await move(.71,.2);await p.mouse.up()
  await p.waitForSelector('#uniqueStatus[data-kind=none]')
  assert.equal(await $('.uniqueMatch').count(),0)
  await click('#uniqueLens .link')
  if(native){
    assert.equal(await $('.fgCard').innerText(),original)
    await click('#forgeClose')
    await pasteImage(icon)
    await $('.uniqueMatch').first().waitFor()
    await click('#uniqueLens .link')
    await receive({type:'uniqueOcr',id:2,reading:true,hotkey:true,width:270,height:81})
    await click('#uniqueLens .link')
    await receive({type:'uniqueOcr',id:2,image:icon,mime:'image/png'})
    assert.ok(!await $('#uniqueLens').isVisible())
    await receive({type:'uniqueOcr',id:3,reading:true,hotkey:true,width:275,height:42})
    await receive({type:'uniqueOcr',id:2,error:'過期訊息'})
    assert.equal(await $('#uniqueStatus').getAttribute('data-kind'),'reading')
    await receive({type:'uniqueOcr',id:3,error:'截圖無效，請重新框選。'})
    assert.match(await $('#uniqueStatus').innerText(),/截圖無效/)
    assert.ok(await p.getByRole('button',{name:'貼上截圖'}).isEnabled())
    await click('#uniqueLens .link')
  }
  await click('#poe1');await $('#uniqueScan').waitFor({state:'hidden'})
  assert.deepEqual(errors,[])
  console.log(native?'Desktop':'Web','PASS workbench, tiers, history, 4 widths, unique results and isolation')
  await ctx.close()
}
;(async()=>{const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});try{await run(b,true);await run(b,false)}finally{await b.close()}})()
