const {chromium}=require('playwright')
const A=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'../docs')
const out=path.resolve(process.argv[2]||path.join(__dirname,'../build/workspace'))
fs.mkdirSync(out,{recursive:true})
const types={html:'text/html',css:'text/css',mjs:'text/javascript',svg:'image/svg+xml',json:'application/json',pack:'application/octet-stream'}
const designs=['orbit','tide','ember']
async function exercise(browser,mode){
 const full=mode==='desktop',base=full?'https://xingheng.local':'https://xingheng.test'
 const ctx=await browser.newContext({viewport:{width:1280,height:830},offline:true,locale:'zh-TW',serviceWorkers:'block'})
 const p=await ctx.newPage(),issues=[]
 p.setDefaultTimeout(4600)
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url()),f=path.resolve(root,'.'+u.pathname)
  if(u.origin!==base||!f.startsWith(root+path.sep)||!fs.statSync(f,{throwIfNoEntry:false})?.isFile())return r.abort()
  return r.fulfill({body:fs.readFileSync(f),contentType:types[path.extname(f).slice(1)]})
 })
 p.on('pageerror',e=>issues.push(e.message))
 await p.addInitScript(mode=>{
  if(mode==='desktop'){
   const api=new EventTarget();window.jobs=[]
   api.postMessage=m=>window.jobs.push(JSON.parse(m))
   Object.defineProperty(window.chrome,'webview',{value:api})
   window.receive=data=>api.dispatchEvent(new MessageEvent('message',{data}))
  }
  if(mode==='global'){localStorage.setItem('xingheng.market','intl');localStorage.setItem('xingheng.language','en')}
 },mode)
 const $=s=>p.locator(s),click=s=>$(s).click(),skin=id=>click('#workDeck [data-skin='+id+']')
 const shot=name=>p.screenshot({path:path.join(out,name+'.png'),caret:'hide',animations:'disabled'})
 const resize=async width=>{await p.setViewportSize({width,height:width<=400?844:830});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))}
 const fits=async stage=>{
   const bad=await p.evaluate(()=>[...document.querySelectorAll('html,.wrap,.bar,.entry,.entryFields,.result,#workDeck,.skinBar,.workLinks,#morePanel,.navGroup,#finder,#findTradeGroup,#forgeTabs')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>(el.className||el.id||el.tagName)+'+'+(el.scrollWidth-el.clientWidth)))
   if(bad.length)issues.push(stage+' '+bad.join(','))
 }
 try{
  await p.goto(base+'/index.html')
  await p.waitForFunction(()=>!document.getElementById('input').disabled)
  if(full)await shot('classic')
  for(const id of designs){
    await skin(id)
    await $('#output .scene').waitFor()
    if(full){
     const positions=()=>p.evaluate(()=>[...document.querySelectorAll('.scene *')].filter(e=>e.getAnimations().length).map(e=>getComputedStyle(e).transform+getComputedStyle(e).strokeDashoffset))
     const a=await positions()
     await p.waitForTimeout(240)
     A.ok(a.length&&JSON.stringify(a)!==JSON.stringify(await positions()),'motion '+id)
     await p.emulateMedia({reducedMotion:'reduce'})
     A.equal((await positions()).length,0)
     await p.emulateMedia({reducedMotion:'no-preference'})
    }
    for(const w of full?[1280,1110,1024,1010,1009,981,900,811,768,736,526,525,390,320]:[1110,390,320]){
     await resize(w);await fits(mode+' '+id+' '+w)
     if(full&&[1280,390,320].includes(w)||!full&&w===1110)await shot(mode+'-'+id+'-'+w)
     if(w===320||w===1280){
       await click('#navToggle');await fits('menu '+w)
       if(full&&id==='orbit')await shot('menu-'+w)
       await p.keyboard.press('Escape')
     }
    }
    await resize(1280)
  }
  A.deepEqual(issues,[])
  if(full){
   await click('#navToggle');await click('#openStarpath')
   await p.frameLocator('#starpath iframe').locator('body[data-theme=ember]').waitFor()
   await shot('atlas-ember')
   await $('#starpath [data-close]').click()
   await click('[data-open=prefs]');await $('#optFont').selectOption('xlarge');await p.keyboard.press('Escape')
   for(const id of designs){
    await skin(id)
    for(const w of [1110,1030,981,900,811,768,390,320]){
      await resize(w);await fits('xlarge '+id+' '+w)
    }
    await resize(1280)
   }
   await click('[data-open=prefs]');await $('#optFont').selectOption('normal');await p.keyboard.press('Escape')
   A.deepEqual(issues,[])
  }
  await skin('orbit')
  await p.reload()
  await p.waitForFunction(()=>!document.getElementById('input').disabled)
  A.equal(await $('body').getAttribute('data-theme'),'orbit')
  await p.keyboard.press('Control+k')
  A.equal(await p.evaluate(()=>document.activeElement.id),'findTool')
  await $('#findTool').fill('Timer');await $('#findTool').press('Enter')
  await $('#journey[open]').waitFor()
  await p.keyboard.press('Escape')
  if(mode==='global'){
    A.equal(await $('.workLinks [data-open=topDrops]').isVisible(),false)
    A.equal(await $('#forgeDesk').isVisible(),false)
  }else{
    await click('[data-open=topDrops]')
    await $('#codex .cxTabs button:nth-child(4)[aria-pressed=true]').waitFor()
    await shot(mode+'-drops')
    await p.keyboard.press('Escape')
    await click('[data-open=makeLesson]');await $('#forgeLesson[open]').waitFor()
    A.equal(await $('dialog[open]').count(),1)
    await shot(mode+'-lesson')
    await p.keyboard.press('Escape')
    if(await $('#forge').isVisible())await click('#forgeClose')
  }
  await click('[data-open=prefs]')
  await shot(mode+'-settings')
  if(full){
   await $('.prefJumps button').last().click()
   A.equal(await p.evaluate(()=>document.activeElement.id),'maintenance')
   await $('.prefJumps button').first().click()
  }
  await $('#motionMode').selectOption('off');await p.keyboard.press('Escape')
  A.equal(await p.evaluate(()=>document.querySelector('.scene').getAnimations({subtree:true}).length),0)
  if(full){
   await require('./select-gear.cjs')(p)
   await $('#findBudget').fill('6')
   for(const id of [...designs,'classic']){
    await skin(id);await fits('form '+id)
    A.equal(await $('#findBudget').inputValue(),'6')
    await shot('form-'+id)
   }
   await skin('tide')
   await p.evaluate(()=>window.receive({type:'overlay',open:true,session:13}))
   await $('body.overlay').waitFor()
   A.equal(await $('#workDeck').isVisible(),false)
   await p.evaluate(()=>window.receive({type:'overlay',open:false,session:13}))
   await $('#workDeck').waitFor()
  }
  await click('#poe1');await p.waitForFunction(()=>!document.getElementById('input').disabled)
  A.equal(await $('[data-open=openCodex]').isVisible(),false)
  await click('#navToggle')
  A.equal(await $('#dustTool').isVisible(),true)
  await click('#dustTool')
  await $('#utility[open]').waitFor()
  A.deepEqual(issues,[])
  console.log('PASS',mode,'layout, persistence, motion, commands, game gates')
 }catch(err){await shot(mode+'-failure');console.error(mode,issues);throw err}finally{await ctx.close()}
}
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']})
 try{for(const mode of ['desktop','web','global'])await exercise(browser,mode)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
