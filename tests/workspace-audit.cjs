// 使用攔截的 WebView2 訊息及設定頁回應，完全離線。
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict')
const {chromium}=require('playwright')
const root=path.resolve(__dirname,'../docs'),local='https://xingheng.local',bridge='http://127.0.0.1:49999'
const types={html:'text/html',css:'text/css',mjs:'text/javascript',svg:'image/svg+xml',json:'application/json',pack:'application/octet-stream'}
const out=path.resolve(__dirname,'../build/audit')
fs.mkdirSync(out,{recursive:true})
async function run(browser,global){
 const ctx=await browser.newContext({viewport:{width:1100,height:806},offline:true,serviceWorkers:'block'})
 const p=await ctx.newPage(),errors=[]
 const $=s=>p.locator(s),click=s=>$(s).click(),esc=()=>p.keyboard.press('Escape')
 p.setDefaultTimeout(5300)
 let revision=1
 p.on('pageerror',e=>errors.push(e.message))
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url()),name=u.pathname.slice(1)
  if(u.origin===bridge&&name==='state'){
   const values=await p.evaluate(()=>window.jobs.filter(x=>x.options).at(-1).options)
   return r.fulfill({json:{revision,values}})
  }
  if(u.origin===bridge&&name==='change'){
   const h=req.headers()
   await p.evaluate(d=>window.receive(d),{type:'preferenceChange',field:h['x-xh-field'],choice:h['x-xh-value']})
   revision++;return r.fulfill({status:202})
  }
  const folder=u.origin===bridge&&name!=='prefs-base.mjs'?path.resolve(root,'../desktop/bridge'):root
  const f=path.resolve(folder,name)
  if(![local,bridge].includes(u.origin)||!f.startsWith(folder+path.sep)||!fs.statSync(f,{throwIfNoEntry:false})?.isFile())return r.abort()
  return r.fulfill({body:fs.readFileSync(f),contentType:types[path.extname(f).slice(1)]})
 })
 await p.addInitScript(g=>{
  if(g)localStorage.setItem('xingheng.market','intl')
  localStorage.setItem('xingheng.tw.motion','off')
  const api=new EventTarget()
  window.jobs=[];api.postMessage=s=>window.jobs.push(JSON.parse(s))
  Object.defineProperty(window.chrome,'webview',{value:api})
  window.receive=data=>api.dispatchEvent(new MessageEvent('message',{data}))
 },global)
 try{
  await p.goto(local+'/index.html')
  await p.waitForFunction(()=>window.jobs.some(j=>j.action==='ready'))
  A.equal(await $('body').getAttribute('data-motion'),'off')
  for(const [keyword,target] of [['掉落圖鑑','openCodex'],['計時','timeTool'],['動效','prefs'],['傳奇辨識','identifyTool'],['語言','menuLanguage']]){
    await p.keyboard.press('Control+k')
    await $('#findTool').fill(keyword)
    A.ok(await $('#'+target).isVisible(),keyword)
    await esc()
  }
  await p.keyboard.press('Control+k')
  await $('#findTool').fill('旅程')
  await $('#findTool').press('ArrowDown')
  A.equal(await p.evaluate(()=>document.activeElement.id),'travel')
  await p.keyboard.press('ArrowUp')
  A.equal(await p.evaluate(()=>document.activeElement.id),'findTool')
  await esc()
  await click('#navToggle');await click('#toolbox')
  await $('#utilityTabs').getByText('捷徑',{exact:true}).click()
  await $('#quickFind').fill('掉落圖鑑')
  A.equal(await $('.quickOption').count(),1)
  await $('#quickFind').press('Enter')
  await $('#codex .cxTabs').waitFor();await esc()
  await click('[data-open=prefs]')
  A.equal(await $('#sellerControls').isVisible(),!global)
  A.equal(await $('.prefJumps button').getByText('掛單',{exact:true}).isVisible(),!global)
  if(!global){
   const web=await ctx.newPage()
   web.setDefaultTimeout(5000)
   web.on('pageerror',e=>errors.push(e.message))
   await web.goto(bridge+'/page.html#'+'A'.repeat(64))
   await web.locator('#sync-motion:enabled').waitFor()
   A.equal(await web.locator('#sync-motion').inputValue(),'off')
   for(const [key,val] of [['motion','auto'],['theme','ember'],['motion','off'],['theme','orbit'],['theme','tide']]){
     await web.selectOption('#sync-'+key,val)
     await web.locator('#sync-'+key+':enabled').waitFor()
     A.equal(await $('body').getAttribute('data-'+key),val)
     A.equal(await web.locator('#sync-'+key).inputValue(),val)
   }
   await web.screenshot({path:path.join(out,'bridge.png')})
   await web.close()
  }
  await esc();await click('#poe1');await p.waitForFunction(()=>!document.getElementById('input').disabled)
  await click('#navToggle');await click('#prefs')
  A.equal(await $('#sellerControls').isVisible(),false)
  await $('.prefJumps button').getByText('連線',{exact:true}).click()
  A.ok(await $('#networkRun').isVisible())
  A.equal(await p.evaluate(()=>window.jobs.some(x=>['diagnose','price','updateNow'].includes(x.action))),false)
  await esc();await click('#poe2');await p.waitForFunction(()=>!document.getElementById('input').disabled)
  await click('#navToggle');await click('#prefs')
  A.equal(await $('#sellerControls').isVisible(),!global)
  A.deepEqual(errors,[])
  console.log('PASS',global?'Global':'TW','search, focus, shortcuts, motion, settings scopes')
 }catch(e){await p.screenshot({path:path.join(out,'failure.png')});console.error(errors);throw e}
 finally{await ctx.close()}
}
;(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']})
 try{await run(b,false);await run(b,true)}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
