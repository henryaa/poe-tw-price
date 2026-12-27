const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),live=false
const types={html:'text/html',svg:'image/svg+xml',mjs:'text/javascript',css:'text/css',pack:'application/octet-stream',json:'application/json'}
const out=path.resolve(__dirname,'../build','update-check')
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
  const last=()=>p.evaluate(()=>window.jobs.at(-1))
  const receive=msg=>p.evaluate(data=>window.receive({type:'update',...data}),msg)
  const shot=async name=>{
    await $('#updateBox').evaluate(el=>el.scrollIntoView({block:'center'}))
    await p.mouse.move(1,1)
    await p.screenshot({path:path.join(out,name+'.png')})
  }
  await p.goto(base,{waitUntil:'networkidle'})
  await p.waitForSelector('#input:enabled')
  await click('#navToggle');await click('#prefs')
  await click('#updates')
  if(!native){
    assert.match((await last()).url,/releases\/latest$/)
    assert.ok(await $('#installUpdate').isHidden())
    await ctx.close();return
  }
  assert.equal((await last()).action,'update')
  const tag='v1.8.8'
  await receive({tag:'v1.8.7',newer:false})
  assert.ok(await $('#installUpdate').isHidden())
  await click('#updates')
  await receive({tag,newer:true,canInstall:false})
  assert.ok(await $('#installUpdate').isHidden())
  await click('#updates')
  await receive({tag,newer:true,canInstall:true})
  await p.setViewportSize({width:390,height:844})
  await shot('available-390')
  await click('#installUpdate')
  assert.deepEqual(await last(),{action:'installUpdate',tag})
  assert.ok(await $('#installUpdate').isHidden())
  await receive({tag,phase:'download',percent:38})
  assert.equal(await $('#updateProgress').getAttribute('value'),'38')
  await shot('download-390')
  await click('#cancelUpdate');assert.equal((await last()).action,'cancelUpdate')
  await receive({tag,phase:'cancelled'})
  assert.ok(await $('#installUpdate').isVisible())
  await click('#installUpdate');await receive({tag,phase:'network'})
  assert.ok(await $('#updates').isEnabled())
  await click('#installUpdate');await receive({tag,phase:'changed'})
  assert.ok(await $('#installUpdate').isHidden())
  await click('#updates');await receive({tag,newer:true,canInstall:true})
  await click('#preferences [data-close]')
  await click('#showRelease')
  await click('#installUpdate')
  for(const phase of ['checking','download','verify','install','ready'])await receive({tag,phase})
  await shot('ready-390')
  assert.ok(await $('#restartUpdated').isVisible())
  assert.equal((await last()).action,'installUpdate')
  await click('#restartUpdated')
  assert.equal((await last()).action,'restartUpdated')
  await receive({tag,phase:'restartFailed'})
  assert.ok(await $('#restartUpdated').isEnabled())
  await p.evaluate(()=>document.querySelector('#language').click())
  await p.waitForFunction(()=>document.querySelector('#restartUpdated').textContent.includes('Restart'))
  assert.deepEqual(errors,[])
  await ctx.close()
}
;(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
  try{await run(b,true);await run(b,false);console.log('直接更新、進度、取消、重試、重啟及網頁版備援通過')}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
