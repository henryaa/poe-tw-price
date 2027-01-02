// 從正式查詢入口建立追價。只讀取本地 docs，攔截官網連結與 WebView 訊息。
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../docs')
const out=path.resolve(__dirname,'../build/watch-lock-check')
const types={html:'text/html',css:'text/css',mjs:'text/javascript',svg:'image/svg+xml',json:'application/json',pack:'application/octet-stream'}
const speed='pseudo.pseudo_increased_movement_speed',res='pseudo.pseudo_total_elemental_resistance'
const viewport={width:1110,height:815}

function checkQuery(q,expected,price){
  assert.equal(q.filters.type_filters.filters.category.option,'armour.boots')
  assert.equal(q.filters.type_filters.filters.rarity.option,'rare')
  assert.deepEqual(q.filters.equipment_filters.filters.es,{min:170})
  assert.deepEqual(q.filters.trade_filters.filters.price,price)
  const filters=q.stats.flatMap(g=>g.filters)
  assert.equal(filters.length,Object.keys(expected).length)
  for(const [id,value] of Object.entries(expected)){
    const hits=filters.filter(f=>f.id===id)
    assert.equal(hits.length,1,id)
    assert.ok(!hits[0].disabled)
    assert.deepEqual(hits[0].value,value,id)
  }
}

async function run(browser,native){
  const mode=native?'windows':'web',origin=native?'https://xingheng.local':'https://xingheng.test'
  const ctx=await browser.newContext({viewport,locale:'zh-TW',serviceWorkers:'block'})
  await ctx.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin||req.method()!=='GET')return route.abort()
    const file=path.resolve(root,'.'+url.pathname)
    if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile())return route.abort()
    return route.fulfill({body:fs.readFileSync(file),contentType:types[file.split('.').at(-1)]})
  })
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(desktop=>{
    window.jobs=[]
    window.open=url=>window.jobs.push({action:'open',url})
    if(desktop){
      const api=new EventTarget()
      api.postMessage=s=>window.jobs.push(JSON.parse(s))
      Object.defineProperty(window.chrome,'webview',{value:api})
      window.receive=data=>api.dispatchEvent(new MessageEvent('message',{data}))
    }
  },native)
  const $=s=>p.locator(s),host=$('#watchHost'),rows=host.locator('.watchLockRow')
  const button=name=>host.getByRole('button',{name,exact:true}).click()
  const move=rows.filter({hasText:/移動速度|跑速/}),ele=rows.filter({hasText:/元素抗/})
  const box=row=>row.locator('input[type=checkbox]')
  const min=row=>row.locator('input[type=number]').nth(0),max=row=>row.locator('input[type=number]').nth(1)
  const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('xingheng.tw.watches.v1')||'[]'))
  const shot=name=>p.screenshot({path:path.join(out,mode+'-'+name+'.png'),animations:'disabled',caret:'hide'})
  async function checkRow(row,lo,hi){
    assert.equal(await row.count(),1)
    assert.ok(await box(row).isChecked())
    assert.equal(await min(row).inputValue(),lo)
    assert.equal(await max(row).inputValue(),hi)
  }
  async function narrow(width){
    await p.setViewportSize({width,height:740})
    await move.scrollIntoViewIfNeeded()
    await shot(width)
    const overflow=await p.evaluate(()=>[...document.querySelectorAll('#watches,#watchHost,.watchLockRow,.watchLockRow input')].filter(el=>{
      const r=el.getBoundingClientRect()
      return r.width&&(r.left< -1||r.right>innerWidth+1||(!el.matches('input')&&el.scrollWidth>el.clientWidth+1))
    }).map(el=>el.id||el.className||el.type))
    assert.deepEqual(overflow,[],width+'px 追價編輯器溢出')
  }
  try{
    await p.goto(origin+'/index.html')
    await $('#input:enabled').waitFor()
    assert.equal(await $('#findDemos,.findDemo').count(),0)
    if(native){
      await $('#findShortcuts').getByText('鞋子',{exact:true}).click()
      await $('#price').click()
      const req=await p.evaluate(()=>window.jobs.filter(j=>j.action==='price').at(-1))
      const item={base:'沙誓便鞋',baseType:'沙誓便鞋',name:'測試鞋',rarity:'Rare',flags:[],mods:[
        {label:'一般',text:'增加35%移動速度',hash:'stat.explicit.stat_2250533757',source:'explicit'},
        {label:'破裂',text:'+42%火焰抗性',hash:'stat.fractured.stat_3372524247',source:'fractured'},
        {label:'一般',text:'攻擊附加12至18冰冷傷害'}]}
      await p.evaluate(m=>window.receive(m),{id:req.id,type:'result',sample:1,total:1,rows:[
        {item,amount:4,currency:'divine',units:1,seller:1}]})
      await $('#output .offerTitle').click()
      await $('#detailBody .followRow').click()
      assert.equal(await rows.count(),2)
      assert.equal(await box(move).isChecked(),false)
      assert.equal(await min(move).inputValue(),'35')
      await box(move).check()
      await min(move).fill('30')
      await max(move).fill('36')
      await $('#watchAddAffix').click()
      await $('#affixSearch').fill('explicit.stat_2923486259')
      await $('#affixList [data-stat="explicit.stat_2923486259"]').click()
      await $('#affixApply').click()
      await min(rows.filter({hasText:'混沌抗性'})).fill('18')
      assert.match(await host.innerText(),/1 條無法可靠對應/)
      await host.locator('.watchLocks').scrollIntoViewIfNeeded()
      await shot('listing')
      await button('儲存追價')
      const [locked]=await saved()
      assert.equal(locked.lockCount,2)
      const filters=locked.body.query.stats.flatMap(g=>g.filters)
      assert.deepEqual(filters,[{id:'explicit.stat_2250533757',value:{min:30,max:36}},{id:'explicit.stat_2923486259',value:{min:18}}])
      assert.doesNotMatch(JSON.stringify(locked),/3372524247|hash|seller|攻擊附加/)
      await button('移除');await button('確定移除')
      await $('#watches [data-close]').click()
      await p.reload()
      await $('#input:enabled').waitFor()
      console.log('掛單挑詞、預填、排除未選、複合詞跳過與自選詞綴通過')
    }
    await $('#findShortcuts').getByText('鞋子',{exact:true}).click()
    const source=id=>$('#findRows [data-stat="'+id+'"]')
    for(const [id,lo] of [[speed,'30'],['property.es','170'],[res,'45']]){
      await $('#findQuick [data-stat="'+id+'"]').click()
      await min(source(id)).fill(lo)
    }
    await $('#findRarity').selectOption('rare')
    await $('#follow').click()
    await $('#watchLimit').fill('4.5')
    await $('#watchCoin').selectOption('divine')
    assert.ok(await rows.count()>=2,'追價編輯器缺少可鎖定的跑速及元素抗列')
    for(const row of await rows.all()){
      assert.equal(await box(row).count(),1)
      assert.ok(await box(row).isChecked(),'預設沿用查詢頁已選的條件')
    }
    await checkRow(move,'30','')
    await checkRow(ele,'45','')
    await narrow(390)
    await narrow(320)
    await box(ele).uncheck()
    await min(move).fill('32')
    await max(move).fill('31')
    await button('儲存追價')
    assert.deepEqual(await saved(),[],'上下限顛倒不得儲存')
    assert.ok(await $('#watchLimit').isVisible())
    await max(move).fill('35')
    await button('儲存追價')
    const initial=await saved()
    assert.equal(initial.length,1)
    const [card]=initial
    assert.equal(card.limit,4.5)
    assert.equal(card.coin,'divine')
    assert.equal(card.finder,true)
    checkQuery(card.body.query,{[speed]:{min:32,max:35}},{option:'divine'})
    await $('#watches [data-close]').click()
    assert.equal(await min(source(speed)).inputValue(),'30')
    assert.equal(await max(source(speed)).inputValue(),'')
    assert.ok(await box(source(res)).first().isChecked())

    await p.setViewportSize(viewport)
    await p.reload()
    await $('#input:enabled').waitFor()
    await $('#watchlist').click()
    await button('調整')
    await checkRow(move,'32','35')
    assert.equal(await box(ele).isChecked(),false)
    await min(move).fill('21')
    await box(ele).check()
    await button('返回清單')
    assert.deepEqual(await saved(),initial,'取消不得寫入')
    await button('調整')
    await checkRow(move,'32','35')
    assert.equal(await box(ele).isChecked(),false,'取消不得污染記憶體中的卡片')
    await box(ele).check()
    await min(ele).fill('50')
    await max(ele).fill('75')
    await max(move).fill('')
    await shot('edit')
    await button('儲存變更')
    const updated=await saved()
    assert.equal(updated.length,1)
    assert.equal(updated[0].key,card.key)
    const expected={[speed]:{min:32},[res]:{min:50,max:75}}
    checkQuery(updated[0].body.query,expected,{option:'divine'})
    await button(native?'開啟即時追價':'前往官網啟用即時搜尋')
    const requests=await p.evaluate(()=>window.jobs.filter(j=>j.action==='open'||j.action==='price'))
    assert.equal(requests.length,1)
    const [req]=requests
    assert.equal(req.action,native?'price':'open')
    if(native){
      assert.equal(req.league,card.league)
      assert.equal(req.op,'search')
    }else{
      const url=new URL(req.url)
      assert.equal(url.origin,'https://pathofexile.tw')
      assert.equal(decodeURIComponent(url.pathname),'/trade2/search/poe2/'+card.league)
    }
    const body=JSON.parse(native?req.body:new URL(req.url).searchParams.get('q'))
    checkQuery(body.query,expected,{option:'divine',max:4.5})
    // 早期追價只有查詢本體，可能缺少鎖詞摘要及候選清單。
    const legacy=structuredClone(updated[0])
    delete legacy.lockCount
    delete legacy.unlocked
    legacy.summary=[]
    legacy.body.query.filters.equipment_filters.filters.rune_sockets={min:0,max:0}
    legacy.history=[{at:100,count:1,min:2,median:2}]
    await p.evaluate(c=>localStorage.setItem('xingheng.tw.watches.v1',JSON.stringify([c])),legacy)
    await p.reload()
    await $('#input:enabled').waitFor()
    await $('#watchlist').click()
    await button('調整')
    const socket=rows.filter({hasText:'符文插槽'})
    await checkRow(socket,'0','0')
    assert.match(await host.locator('.watchPreview').innerText(),/符文插槽/)
    await button('返回清單')
    assert.deepEqual(await saved(),[legacy])
    await button('調整')
    await button('儲存變更')
    const [renewed]=await saved()
    assert.deepEqual(renewed.history,legacy.history)
    assert.deepEqual(renewed.body,legacy.body)
    assert.equal(renewed.lockCount,4)
    assert.ok(renewed.summary.some(s=>s.includes('符文插槽')))
    assert.deepEqual(errors,[])
    console.log(mode,'跑速能盾鞋、鎖定與範圍、重開、取消、儲存、送出條件及窄螢幕通過')
  }catch(e){
    await shot('failure').catch(()=>{})
    console.error(mode,errors,await host.innerText().catch(()=>''))
    throw e
  }finally{await ctx.close()}
}

;(async()=>{
  fs.mkdirSync(out,{recursive:true})
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']})
  try{for(const native of [false,true])await run(browser,native)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
