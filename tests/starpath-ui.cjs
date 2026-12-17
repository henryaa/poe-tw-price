const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../docs'),out=path.resolve(__dirname,'../build')
const live=process.argv.includes('--live'),url=live?'https://henryaa.github.io/poe-tw-price/':'https://xingheng.local/'
const types={html:'text/html',svg:'image/svg+xml',mjs:'text/javascript',css:'text/css',pack:'application/octet-stream',json:'application/json',png:'image/png',js:'text/javascript'}
fs.mkdirSync(out,{recursive:true})
async function run(browser,width,height){
  const page=await browser.newPage({viewport:{width,height}})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  if(!live)await page.route('**/*',route=>{
    if(!route.request().url().startsWith(url))return route.abort()
    let name=new URL(route.request().url()).pathname.slice(1)
    if(!name||name.endsWith('/'))name+='index.html'
    const file=path.resolve(root,name)
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404})
    return route.fulfill({path:file,contentType:types[name.split('.').pop()]})
  })
  await page.goto(url,{timeout:45000})
  await page.waitForSelector('#openBoard:enabled',{state:'attached',timeout:30000})
  assert.equal(await page.locator('#starpath iframe').getAttribute('src'),null)
  await page.click('#navToggle')
  await page.click('#openStarpath')
  const frame=page.frameLocator('#starpath iframe')
  await frame.locator('#tabs button').first().waitFor()
  assert.equal(await frame.locator('#tabs button').count(),7)
  const f=page.frames().find(el=>el.url().endsWith('starpath.html'))
  await frame.locator('#jumps button').last().click()
  assert.equal(await frame.locator('#step').inputValue(),'51')
  await frame.locator('#jumps button').first().click()
  await frame.locator('#chart [data-step="6"] circle').last().click()
  assert.equal(await frame.locator('#step').inputValue(),'6')
  if(!live)await page.screenshot({path:path.join(out,'atlas-'+width+'.png')})
  for(const [i,max] of [75,35,32,31,36,24,36].entries()){
    await frame.locator('#tabs button').nth(i).click()
    assert.equal(await frame.locator('#step').getAttribute('max'),String(max))
    const problems=await f.evaluate(max=>{
      const get=id=>document.getElementById(id),bad=[]
      for(let n=1;n<=max;n++){
        get('step').value=n
        get('step').dispatchEvent(new Event('input'))
        const current=get('chart').querySelector('circle[stroke="white"]')
        if(current?.parentElement.dataset.step!==String(n)||!get('list').querySelector('.on')||
           get('here').textContent.includes('undefined')||!get('here').textContent||
           get('minus').disabled!==(n===1)||get('plus').disabled!==(n===max))bad.push(n)
      }
      if(document.documentElement.scrollWidth>innerWidth+1)bad.push('overflow')
      return bad
    },max)
    assert.deepEqual(problems,[])
    await frame.locator('#minus').click()
    assert.equal(await frame.locator('#step').inputValue(),String(max-1))
    await frame.locator('#plus').click()
    await frame.locator('#list button').first().click()
    assert.equal(await frame.locator('#step').inputValue(),await frame.locator('#list button').first().getAttribute('data-step'))
  }
  await frame.locator('#tabs button').first().click()
  assert.equal(await frame.locator('#step').inputValue(),'1')
  await page.click('#starpath [data-close]')
  await page.click('#poe1')
  await page.click('#navToggle')
  assert.equal(await page.locator('#openStarpath').isVisible(),false)
  await page.click('#poe2')
  await page.click('#navToggle')
  await page.click('#openStarpath')
  await frame.locator('#plus').click()
  assert.equal(await frame.locator('#step').inputValue(),'2')
  await page.goto(url+'starpath.html',{timeout:30000})
  await page.waitForSelector('#tabs button')
  assert.equal(await page.locator('#tabs button').count(),7)
  if(!live)await page.screenshot({path:path.join(out,'direct-'+width+'.png')})
  assert.deepEqual(errors,[])
  console.log(width,'主樹及六分樹 269 點、關閉重開、切換代別與獨立頁通過')
  await page.close()
}
;(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
  try{for(const size of [[1120,720],[390,844],[320,640]])await run(b,...size)}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
