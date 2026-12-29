import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,sep} from 'node:path'
globalThis.location={host:'journal.test'}
const {journalTicket,journalStats,journalCommit,journalComparison,journalLoad}=await import('../docs/forge-journal.mjs')
const goal={id:'f1',side:'S',group:'Fire',tier:1,text:'火焰抗性'}
const held={id:'life',side:'P',group:'Life',tier:1,text:'生命',fracture:true}
const f={context:{league:'甲',game:2},data:{weightVersion:'1.0.1.1'},
 s:{base:'憶念之戒',level:82,mods:[held],goals:[held,goal],ledger:[{paid:12}],unknown:[]}}
const r={label:'崇高石',needs:{崇高石:1},firstP:.2,firstCost:1,steps:3,single:true,rate:.8}
const single=journalTicket(f,r)
const other={id:'mana',side:'P',group:'Mana',tier:1,text:'魔力'}
const multiF={...f,s:{...f.s,goals:[other,goal]}}
const multi=journalTicket(multiF,{...r,single:false,firstP:.65})
const clear=journalTicket(f,{...r,label:'無效石',needs:{無效石:1},firstP:0})
function local(){
 const map=new Map([['xingheng.tw.forge.2.weights.1.0.1.1.甲','原帳本']])
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}
 const load=(name='甲')=>journalLoad(name,storage)
 const commit=(type,params={})=>journalCommit(load(),{type,...params},storage)
 const shot=(ticket,paid,hit)=>{commit('arm',{ticket});commit('shot',{paid,hit})}
 return {load,commit,shot,map,storage}
}

test('凍結首手機率與未達標目標，清位或準備手只計實付',()=>{
 assert.equal(single.p,.2)
 assert.equal(single.kind,'single')
 assert.equal(single.goals.length,1)
 assert.equal(clear.kind,'expense')
 assert.equal(multi.kind,'multi')
 assert.equal(multi.goals.length,2)
 assert.equal(journalTicket(multiF,r),null)
 assert.equal(journalTicket({...multiF,prediction:{target:1}},r).goals[0].id,goal.id)
 assert.equal(journalTicket(f,{...r,firstP:null}).kind,'expense')
 assert.equal(journalTicket(f,{...r,label:'光明之兆 → 無效石 → 崇高石',needs:{光明之兆:1,無效石:1,崇高石:1}}).kind,'single')
 assert.equal(journalTicket(f,{...r,steps:0}),null)
})
test('多次首手的平均理論機率按各次快照加總，和任一詞及清位分流',()=>{
 const {load,shot}=local()
 shot(single,1,true);shot({...single,p:.4},5,false);shot(multi,11,true);shot(clear,9,null)
 const s=journalStats(load().entries)
 assert.equal(s.single.n,2)
 assert.equal(s.single.hits,1)
 assert.ok(Math.abs(s.single.expected/s.single.n-.3)<1e-12)
 assert.equal(s.multi.n,1)
 assert.equal(s.multi.expected,.65)
 assert.equal(s.expense,1)
 assert.equal(s.groups.length,2)
 assert.equal(s.openPaid,26)
 assert.equal(s.handPaid,26)
})
test('跨聯盟資料分開，待核對與復原支援跨次讀回，不修改正式帳本',()=>{
 const {load,commit,map,storage}=local()
 const old=load()
 commit('arm',{ticket:single})
 assert.equal(load().pending.p,.2)
 assert.equal(load('乙').pending,null)
 assert.throws(()=>journalCommit(old,{type:'arm',ticket:single},storage),/變更/)
 assert.throws(()=>commit('arm',{ticket:single}))
 commit('shot',{hit:false,paid:10})
 assert.throws(()=>commit('shot',{hit:false,paid:10}))
 assert.equal(load('乙').entries.length,0)
 commit('undo')
 assert.equal(load().pending.p,.2)
 assert.equal(load().entries.length,0)
 commit('shot',{hit:true,paid:11})
 assert.equal(load().entries[0].hit,true)
 assert.equal(map.get('xingheng.tw.forge.2.weights.1.0.1.1.甲'),'原帳本')
 assert.deepEqual(f.s.ledger,[{paid:12}])
})
test('總實付包含已記費用。自用與賣出分開，零售價和未售分開',()=>{
 const {load,commit,shot}=local()
 shot(single,100,true)
 assert.throws(()=>commit('close',{paid:99,sale:119}))
 assert.throws(()=>commit('arm',{ticket:{...single,base:'藍玉戒指'}}))
 commit('close',{paid:110,sale:150})
 commit('close',{paid:70,sale:null,item:f.s})
 commit('close',{paid:12,sale:0,item:f.s})
 const s=journalStats(load().entries)
 assert.deepEqual([s.closed,s.sold,s.paid,s.soldCost,s.revenue,s.profit],[3,2,192,122,150,28])
 commit('undo');commit('undo');commit('undo')
 assert.equal(journalStats(load().entries).openPaid,100)
})
test('重新貼裝只對照，不自動入帳。不同物等、保留詞遺失或多次變動不判定',()=>{
 const next={...f.s,mods:[held,goal]}
 assert.equal(journalComparison(single,next),true)
 assert.equal(journalComparison(single,{...f.s,mods:[held,other]}),false)
 assert.equal(journalComparison(multi,{...multiF.s,mods:[held,other]}),true)
 for(const s of [f.s,{...next,level:81},{...next,mods:[goal]},{...next,unknown:['?']},{...next,mods:[held,goal,other]}])
  assert.equal(journalComparison(single,s),null)
 assert.equal(journalComparison(clear,next),null)
})
test('歷史範例與預演不登記，資料損壞、缺值與寫入失敗不冒充成功',()=>{
 for(const patch of [{trail:[f.s]},{scoutTrial:true},{changedText:'x'},{s:{...f.s,forecastSample:true}},{s:{...f.s,unknown:['?']}}])
  assert.equal(journalTicket({...f,...patch},r),null)
 const {load,commit,storage,map}=local()
 commit('arm',{ticket:clear})
 for(const paid of [-1,NaN,null,Infinity])assert.throws(()=>commit('shot',{paid,hit:null}))
 assert.throws(()=>commit('shot',{paid:0,hit:true}))
 storage.setItem=()=>{}
 assert.throws(()=>commit('cancel'),/無法確認/)
 map.set('xingheng.tw.forge.journal.v1.甲','{broken')
 assert.throws(()=>load(),/異常/)
 assert.equal(map.get('xingheng.tw.forge.journal.v1.甲'),'{broken')
})

// FORGE_JOURNAL_UI=1 node --test tests/forge-journal.test.mjs
// 只載入本機檔案，WebView2 相同尺寸由 Edge 新環境模擬，不啟動桌面版。
if(process.env.FORGE_JOURNAL_UI==='1')test('隔離介面：重開、貼裝核對、確認、復原、結案及手機寬度',async()=>{
 const {chromium}=createRequire(import.meta.url)('playwright')
 const root=fileURLToPath(new URL('../docs/',import.meta.url))
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
 try{
  const ctx=await browser.newContext({viewport:{width:960,height:800},serviceWorkers:'block'})
  const base='https://journal.test/'
  await ctx.route('**/*',route=>{
   const url=route.request().url()
   if(!url.startsWith(base))return route.abort()
   if(url===base)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="theme.css"><link rel="stylesheet" href="forge.css"><dialog open id="forge"><div id="forgeInner"><div class="fgWork"></div></div></dialog>'})
   const path=resolve(root,url.slice(base.length))
   if(!path.startsWith(resolve(root)+sep)||!/\.(mjs|css)$/.test(path))return route.abort()
   return route.fulfill({body:readFileSync(path),contentType:path.endsWith('.mjs')?'text/javascript':'text/css'})
  })
  const page=await ctx.newPage()
  page.setDefaultTimeout(4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const render=async(frame,action)=>page.evaluate(async({frame,action})=>{
   const {journalPanel}=await import('./forge-journal.mjs')
   const host=document.querySelector('.fgWork')
   host.replaceChildren()
   journalPanel(frame,host,action)
  },{frame,action})
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await page.goto(base)
  await render(f,r)
  await click('登記本手')
  await page.reload()
  await render({...f,s:{...f.s,mods:[held,goal]}},null)
  assert.match(await page.locator('.fgJournal').innerText(),/對照顯示「命中」/)
  await page.getByLabel('本手實付 Ex').fill('3')
  await page.getByLabel('實際結果').selectOption('hit')
  await click('核對本手')
  await click('確認記錄')
  await page.locator('.fgJournal summary').filter({hasText:'記錄結案'}).click()
  await page.getByLabel('結案總實付 Ex').fill('13')
  await page.getByLabel('售出實收 Ex').fill('35')
  await click('核對結案')
  await click('確認結案')
  await page.locator('.fgJournal summary').filter({hasText:'聯盟統計'}).click()
  assert.match(await page.locator('.fgJournal').innerText(),/\+22 Ex/)
  await page.setViewportSize({width:390,height:844})
  const panel=page.locator('.fgJournal')
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  if(process.env.FORGE_JOURNAL_VIEW==='1')console.log('JOURNAL_PNG '+(await panel.screenshot()).toString('base64'))
  await click('復原上一筆');await click('確認復原')
  await click('復原上一筆');await click('確認復原')
  assert.match(await panel.innerText(),/待核對/)
  await render({...f,trail:[f.s]},r)
  assert.equal(await panel.count(),0)
  await render({...f,context:{...f.context,league:'乙'}},null)
  assert.doesNotMatch(await panel.innerText(),/待核對|聯盟統計/)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})
