import {languagePicker,english,marketLabels} from './locale.mjs'
import {international,realmKey,globalLeagues} from './realm.mjs'
import {examples,leagues} from './core.mjs'
import {analyze,openMarket} from './analysis.mjs'
import {FilterPanel} from './filters.mjs'
import {BoardPanel} from './board-ui.mjs'
import {bindOverlayDrag} from './overlay-drag.mjs'
import {finderData} from './finder-ui.mjs'
import {EquipmentSearch} from './equipment-ui.mjs'
import {acceptLocation,cancelLocation} from './locator.mjs'
import {Results,blank} from './results.mjs'
import {preferences,localPreference,showVersion,checkForNews} from './settings.mjs'
import {WatchPanel} from './watch-ui.mjs'
import {GearPanel} from './gear-ui.mjs'
import {sellerControls,attachSellers} from './sellers.mjs'
import {Journey} from './journey.mjs'
import {bookButtons,fromShortcut,loadLibrary} from './library.mjs'
import {Utilities} from './utilities.mjs'
import {$,button,choices,error,go,native,node,record,repo,send,setText,showDialog,store,toast} from './ui.mjs'

import {connection} from './connection.mjs'
import {Forge} from './forge-ui.mjs'
import {connectForge} from './forge-finder.mjs'
import {MarketPanel} from './market-ui.mjs'
import {installCodex,syncDropUpdates} from './codex-ui.mjs'
import {noteTrade,manualActivity} from './trade-pace.mjs'
import {uniqueLens} from './unique-ui.mjs'
import {workspace} from './workspace.mjs'

const prefs=preferences()
if(window.gearReview){
  document.querySelector('.brand span').textContent='琢玉'
  document.title=document.querySelector('.brand').title='星衡 · 琢玉｜工作台試用版'
}
const region=international?'intl':'tw'
$('realm').value=region
document.body.classList.toggle('intl',international)
if(international){
  document.querySelector('.navInfo span').textContent='星衡 · 國際服'
  $('league').setAttribute('aria-label','國際服聯盟')
  $('affixSearch').placeholder='搜尋詞綴，例如跑速、maximum life'
  $('customLine').querySelector('label').firstChild.textContent='自訂國際服聯盟 '
  $('custom').placeholder='輸入英文聯盟全名'
  $('input').placeholder='貼上英文或繁中物品文字，或輸入名稱\n例如 Headhunter、獵首、Divine Orb'
  $('optBuffer').closest('label').hidden=true
  $('flag-instant').closest('label').hidden=true
}
languagePicker(en=>{send({action:'language',english:en});results.cross.paint();network.refresh?.()})
const moveOverlay=native?bindOverlayDrag(send):null
let overlaySession=null
// 自訂聯盟或通知出現時，用它們的實際高度保留底部查價按鈕。
new ResizeObserver(([entry])=>{
  entry.target.parentElement.style.setProperty('--extraTop',Math.ceil(entry.contentRect.height)+'px')
}).observe($('topNotes'))
const navButton=$('navToggle'),navPanel=$('morePanel')
function setNav(open,restore=false){
  navPanel.hidden=!open
  if(open)navPanel.dispatchEvent(new Event('reveal'))
  navButton.setAttribute('aria-expanded',String(open))
  if(restore)navButton.focus({preventScroll:true})
}
navButton.onclick=()=>setNav(navPanel.hidden)
$('openStarpath').onclick=()=>{
  if(game!==2)return
  showDialog('starpath')
  const frame=$('starpath').querySelector('iframe')
  if(!frame.hasAttribute('src'))frame.src='./starpath.html'
}
navButton.onkeydown=e=>{
  if(e.key==='ArrowDown'){
    e.preventDefault()
    setNav(true)
    $('findTool').focus()
  }
}
// 動作開啟對話框時，關閉後應回到「更多」，而非已隱藏的選單項目。
navPanel.addEventListener('click',e=>{
  if(e.target.closest('button,a'))setNav(false,true)
},true)
function leaveNav(e){
  if(!navPanel.hidden&&!navButton.parentElement.contains(e.target))setNav(false)
}
document.addEventListener('pointerdown',leaveNav)
document.addEventListener('focusin',leaveNav)
// 收合會讓對話框重新置中、天工詞階換列。只攔下同一串連點中落到其他元素的後續點擊。
let firstFold
function guardFold(e){
  if(e.type==='mousedown'&&e.detail===1)firstFold=e.target.closest('summary,button[aria-expanded]')
  if(e.detail>1&&firstFold&&!firstFold.contains(e.target)){
    e.preventDefault()
    e.stopPropagation()
  }
}
document.addEventListener('mousedown',guardFold,true)
document.addEventListener('click',guardFold,true)
let game=store('game')==='1'?1:2,market,sheet,loading=0,currentText='',editing=false
const pending={},live={},userLeagues={}
let finder
const state=()=>({sheet:finder?.visible?finder.sheet:sheet,game,market,currentText:finder?.visible&&!finder.source?'':currentText,
  finding:!!finder?.visible,db:market?.db,league:league(),prefs})
const league=()=>$('league').value==='*'?$('custom').value.trim():$('league').value
const gear=new GearPanel(state)
const network=connection(state)
const openCodex=installCodex(state,gear)
const lens=uniqueLens(state)
const lab=new MarketPanel(state,gear)
const forge=new Forge(state,gear)
lab.forge=forge
const journey=new Journey(state,gear)
const board=new BoardPanel(state)
const results=new Results(state)
manualActivity(()=>!!results.pending)
results.gear=gear
sellerControls(results)
const panel=new FilterPanel({changed:()=>finder?.source?finder.changed():results.idle(),reparse:opts=>parse(currentText,true,opts)})
finder=new EquipmentSearch(panel,refreshTarget,()=>gear.db)
connectForge(finder,forge,results,state,()=>{
  showMode(true);refreshTarget();finder.showRows()
  $('findPicked').scrollIntoView({block:'nearest'})
})
const currentQuery=()=>finder.visible?finder.query(league()):panel.query(league())
results.currentQuery=currentQuery
const watch=new WatchPanel(state,currentQuery,results,panel.picker,game=>pending[game]??=openMarket(game,undefined,region))
results.watch=watch
function changeRegion(){
  try{
    localStorage.setItem(realmKey,international?'tw':'intl')
  }catch{toast('無法儲存伺服器，請檢查本機儲存權限。');return}
  for(const w of watch.rows)watch.stop(w.key)
  location.reload()
}
$('realm').onchange=()=>{
  $('realm').value=region
  if(overlaySession!==null){toast('請先回主窗切換伺服器。');return}
  if(!currentText&&!finder.target&&!watch.pages.size&&!results.pending)return changeRegion()
  const dest=international?'台服':'國際服'
  $('changeText').textContent='切換到'+dest+'會清除本次未儲存的查價條件'+(watch.pages.size?'，並關閉目前的追價監看窗':'')+'。已儲存的追價卡會按伺服器分開保留。'
  $('changeConfirm').textContent='切換至'+dest
  showDialog('changeRealm')
}
$('changeConfirm').onclick=changeRegion
const utility=new Utilities(state,(text,query=false,hit)=>{parse(text,true,{hit});if(query&&sheet)search()})
utility.journey=journey
utility.watch=watch
utility.craftingLesson=async()=>{
  await forge.open()
  if(forge.dialog.open&&forge.s&&$('forgeInner').childElementCount)$('forgeTutorial')?.click()
}
const entryFields=document.querySelector('.entryFields')
function showMode(searching){
  finder.visible=searching
  setNav(false)
  $('finder').hidden=!searching
  $('appraisalBody').hidden=searching
  $('editor').hidden=!editing&&(searching?!!finder.target:!!sheet)
  $('price').querySelector('span').textContent=international?'前往國際服查價':native?'查詢台服價格':'前往台服查價'
  if(!searching)finder.closeList()
  syncEntry()
}
function syncEntry(){
  const input=$('editor')
  $('togglePaste').hidden=!!finder.source||!finder.visible||!finder.target
  $('togglePaste').textContent=input.hidden?'貼上物品':'收合輸入'
  $('togglePaste').setAttribute('aria-expanded',String(!input.hidden))
}
function itemLinks(active){
  const books=active&&bookButtons(active)
  $('itemBooks').replaceChildren(...(books?[node('small','目前物品 · '+(active.base||active.name)),books]:[]))
}
function refreshTarget(){
  if(finder.visible){
    if(finder.target&&!editing)$('editor').hidden=true
    if(!finder.target&&!finder.waiting)$('editor').hidden=false
    syncEntry()
  }
  const active=state().sheet
  $('follow').hidden=!active||!!active.bulk
  itemLinks(active)
  results.idle()
}
$('togglePaste').onclick=()=>{
  editing=$('editor').hidden
  $('editor').hidden=!editing
  if(editing)$('input').select()
  syncEntry()
}
function setLeagues(){
  const list=international?globalLeagues[game]:live[game]||leagues[game]
  const selected=userLeagues[game]||store('league'+game)||list[0]
  choices($('league'),[...list.map(s=>[s,s]),['*','自訂聯盟…']],list.includes(selected)?selected:'*')
  $('league').title=$('league').selectedOptions[0]?.textContent||'台服聯盟'
  $('customLine').hidden=$('league').value!=='*'
  if(!$('customLine').hidden)$('custom').value=selected==='*'?'':selected
}
function render(keepAffixes=false,draft){
  if(!keepAffixes)finder.restoreLayout()
  showMode(false)
  $('item').hidden=!sheet
  $('suggest').replaceChildren()
  if(sheet){
    $('kind').textContent=sheet.bulk?'大宗':sheet.kind==='中'?'一般':sheet.kind
    $('name').textContent=sheet.name
    $('item').dataset.rarity=sheet.bulk?'通貨':sheet.kind
    $('base').textContent=[sheet.unique&&!sheet.base?'所有底材':sheet.name!==sheet.base?sheet.base:'',sheet.lvl?'物等 '+sheet.lvl:'',sheet.bulk?'數量 '+sheet.stack:'',
      sheet.isDouble?'雙重汙染':sheet.corrupted?'已汙染':'',sheet.item?.dustEquivalent?'拆粉約 '+sheet.item.dustEquivalent.toLocaleString():''].filter(Boolean).join(' · ')
    $('notice').textContent=sheet.limited?'部分資料無法解析，請手動確認以下比對條件。':
      sheet.unid?(sheet.variants?.length?'這是未鑑定物品，可指定可能的傳奇或只比對底材。':'未鑑定物品依底材與鑑定狀態比對。'):
      sheet.bulk?'大宗掛單顯示買入一件所需的支付通貨。':sheet.simple&&!sheet.unique?'目前依物品全名查詢，可自選詞綴或貼上完整文字。':''
  }
  itemLinks(sheet)
  lab.mount(sheet)
  $('forgeDesk').hidden=$('openForge').hidden=international||game!==2||!market
  $('uniqueScan').hidden=game!==2
  $('forgeShortcut')?.remove()
  if(!international&&game===2&&market&&sheet?.base&&currentText&&!finder.visible&&!sheet.unique&&!sheet.bulk&&!sheet.unid&&gear.db?.byName?.get(sheet.base)){
    const link=document.createElement('button')
    link.type='button';link.className='link';link.id='forgeShortcut';link.textContent='天工'
    link.onclick=()=>forge.open(currentText)
    $('itemButtons').prepend(link)
  }
  utility.atlas.review()
  const activeGear=gear.item
  gear.hint(activeGear)
  $('follow').hidden=!sheet||!!sheet.bulk
  panel.mount(sheet,game,activeGear?.grades,market?.db.trade,keepAffixes,gear.db)
  if(market&&finder.market===market){
    showMode(finder.load(sheet,keepAffixes,draft))
    refreshTarget()
  }
  if(!keepAffixes){
    entryFields.scrollTop=$('priceOptions').scrollTop=$('mods').scrollTop=0
  }
  results.idle()
}
const mainView=document.querySelector('main')
function clearCopyFailure(){
  setText($('copyWarning'),'')
  $('copyRecovery').hidden=true
  mainView.hidden=false
}
$('restoreItem').onclick=()=>{clearCopyFailure();results.idle()}
function parse(text,commit=true,opts={}){
  const draft=opts.fromForm&&finder.draft()
  clearCopyFailure()
  if(commit&&text!==currentText)$('filterFold').open=false
  currentText=text
  if($('input').value!==text)$('input').value=text
  sheet=null;editing=!commit
  if(!market)return
  let failure=''
  try{
    sheet=analyze(text,market,{league:league(),tolerance:prefs.tolerance,...opts})
  }catch(e){failure=e.message.includes('物品')||e.message.includes('稀有度')?e.message:'無法解析，請確認遊戲版本或改用完整名稱。'}
  render(opts.presetId!==undefined&&!opts.reset,draft)
  const word=text.trim()
  if(commit&&word)record('PoE '+game+' · '+(!sheet?'物品未辨識':sheet.limited?'基礎解析':sheet.simple?'名稱查詢':'完整解析 · 未辨識 '+sheet.unmatched.length+' 條'))
  if(!sheet&&word&&!word.includes('\n')&&word.length<32){
    const picks=[...market.db.names.keys()].filter(n=>n.includes(word)||market.global?.names[n]?.some(x=>x.toLowerCase().includes(word.toLowerCase()))).slice(0,6)
    for(const pick of picks)$('suggest').append(button(pick,()=>parse(pick)))
    if(picks.length)failure=''
  }
  error(failure)
}
// 等到市場、裝備和詞庫都可使用，才能接收切換期間最後送達的物品。
let gameReady
function switchGame(num){
  clearCopyFailure()
  return gameReady=loadGame(num)
}
async function loadGame(num){
  lab.close();forge.close()
  if(num!==game&&$('utility').open)$('utility').close()
  const token=++loading
  utility.reference.hide()
  if(num!==game)gear.roles.resetWatch()
  board.clear()
  journey.changeGame(num)
  game=num
  network()
  $('openBoard').hidden=$('dbLogin').hidden=international||game!==2
  $('sellerControls').hidden=international||game!==2
  $('openStarpath').hidden=game!==2;store('game',num);market=null;sheet=null;currentText=''
  syncDropUpdates(state)
  if(native)send({action:'setGame',game:num,realm:region,english})
  $('input').value=''
  for(const i of [1,2])$('poe'+i).setAttribute('aria-pressed',String(i===game))
  setLeagues();render()
  $('input').disabled=true
  $('openBoard').disabled=$('toolbox').disabled=true
  blank(international?'正在載入中英文資料…':'正在載入繁中資料…','正在準備 PoE '+num+' 的物品與詞綴。')
  try{
    pending[num]??=openMarket(num,undefined,region)
    const loaded=await pending[num]
    if(num===2)await Promise.all([gear.ready,loadLibrary()])
    if(token!==loading)return false
    try{await finder.prepare(loaded)}
    catch{if(token===loading)toast('裝備清單載入失敗，仍可貼上物品查價。')}
    if(token!==loading)return false
    market=loaded
    marketLabels(loaded)
    record('PoE '+game+(international?' · 國際服中英文資料已載入':' · 繁中資料已載入'))
    $('input').disabled=false
    $('openBoard').disabled=$('toolbox').disabled=false
    parse(currentText)
    if(native&&!international&&!live[num])send({action:'leagues',game:num})
    syncDropUpdates(state)
    return true
  }catch(e){
    record('PoE '+game+' · 資料載入失敗')
    delete pending[num]
    if(token!==loading)return false
    blank('暫時無法載入資料','請點上方遊戲版本重試，或重新開啟星衡。')
    error(international?'國際服資料載入失敗，請重新載入。':'繁中資料載入失敗，請重新選擇版本。')
    console.error('資料載入失敗',e)
    return false
  }
}
function search(external=false){
  if(mainView.hidden)return
  try{
    const query=currentQuery()
    if(editing&&state().sheet){
      editing=false;$('editor').hidden=true
      syncEntry()
    }
    results.search(query,{external})
  }
  catch(e){error(e.message);$('error').scrollIntoView({block:'nearest'})}
}
const copyIssues={
  keys:'按鍵狀態改變，請放開其他按鍵再試。',
  input:'複製鍵未送達，請確認遊戲與星衡的執行權限一致。',
  source:'無法確認剪貼簿來源是遊戲，請手動複製並貼上。',
  busy:'剪貼簿忙碌，請稍後再試。',
  format:'未取得完整物品文字，請等物品說明出現再試。',
  timeout:'遊戲未更新剪貼簿，請將游標停在物品上再試。'
}
let eventSerial=0
async function onDesktop(msg){
  if(!international)noteTrade(msg)
  if(msg.type==='tradeLimit')return
  if(msg.type==='uniqueOcr'||msg.type==='uniqueKey'){lens.receive(msg);return}
  if(msg.type==='diagnosis'){network(msg);return}
  if(msg.type==='preferenceChange'||msg.type==='bridgeState'||msg.type==='closeMode'){localPreference(msg);return}
  if(msg.type==='marksAccepted'){$('utility').close();return}
  if(msg.type==='regionState'){utility.region(!!msg.saved);return}
  if(msg.type==='locationLog'){journey.accept(msg);return}
  if(msg.type==='frontGame'){
    if(prefs.autoGame&&[1,2].includes(msg.game)&&msg.game!==game&&!finder.target&&!currentText.trim()&&!document.querySelector('dialog[open]')&&!results.pending){
      eventSerial++;await switchGame(msg.game)
    }
    return
  }
  if(msg.type==='travelKey'){
    if(game!==2&&(!prefs.autoGame||!await switchGame(2)))return
    if(msg.key==='journey')for(const d of document.querySelectorAll('dialog[open]'))if(d.id!=='journey')d.close()
    journey.accept(msg);return
  }
  if(msg.type==='itemBook'){
    const [engine]=await Promise.all([pending[2]??=openMarket(2,undefined,region),loadLibrary()])
    if(!fromShortcut(msg.text,engine,msg.site))send({action:'bookFailed'})
    return
  }
  if(msg.type==='located'||msg.type==='locationDone'){acceptLocation(msg);return}
  if(msg.type==='showWatches'){watch.show();return}
  if(msg.type==='watchPage'){watch.page(msg);return}
  if(msg.type==='result'&&msg.id<=-500000&&msg.id> -1000000){board.queue.accept(msg);return}
  if(msg.id>=700000000&&msg.id<800000000&&msg.type==='exchangeValue'){utility.acceptBook(msg);return}
  if(msg.id>=800000000&&msg.id<900000000&&['exchangeValue','result'].includes(msg.type)){lab.accept(msg);return}
  if(msg.type==='result'&&msg.id>=1000000000){results.audit.accept(msg);return}
  if(msg.type==='result')attachSellers(msg)
  if(msg.type==='result'&&msg.id<=-1000000){watch.accept(msg);return}
  if(msg.type==='roleSource'){await gear.roles.accept(msg);return}
  if(msg.type==='pobResult'){gear.accept(msg);return}
  if(msg.type==='result'){
    if(msg.id<0)utility.accept(msg)
    else results.accept(msg)
    return
  }
  if(msg.type==='crossPrice'){results.cross.accept(msg);return}
  if(msg.type==='exchangeValue'){results.exchangeValue(msg);return}
  if(msg.type==='update'){showVersion(msg);return}
  if(msg.type==='toast'){toast(msg.text);return}
  if(msg.type==='hotkeys'){if(msg.warning)record('熱鍵已占用');setText($('hotWarning'),msg.warning);return}
  if(msg.type==='overlay'){
    setNav(false)
    document.body.classList.toggle('overlay',msg.open)
    moveOverlay?.(msg)
    overlaySession=msg.open?msg.moveSession:null
    $('overlayBar').hidden=$('boardMain').hidden=!msg.open
    const pinLabel=msg.locked?'解除鎖定':'鎖定'
    $('pin').querySelector('span').textContent=pinLabel
    $('pin').setAttribute('aria-pressed',String(!!msg.locked))
    $('pin').setAttribute('aria-label',pinLabel)
    $('pin').title=pinLabel
    if(!msg.open){
      // 控制項只換了上層視窗。保留同一個請求序號、對話框與掃價進度。
      // 定位是另開官網的動作，收起後仍要取消未完成的定位。
      cancelLocation()
      utility.reference.hide()
    }
    return
  }
  if(!international&&msg.type==='leagues'&&msg.list?.length){
    live[msg.game]=msg.list
    if(game===msg.game&&$('league').value!=='*'){
      const old=league();setLeagues()
      if(old!==league()){board.clear();leagueChanged()}
    }
    return
  }
  if(!['item','menu','ocr','ocrError','boardImage'].includes(msg.type))return
  const copyFailure=msg.type==='item'&&!msg.text?
    (copyIssues[msg.issue]||'未複製到物品。請確認游標位置及遊戲權限，或手動貼上。'):''
  const serial=++eventSerial
  if(msg.type==='item'&&forge.dialog.open&&game===2&&msg.game!==1&&forge.s){
    $('forgeLessonBack')?.click()
    if(copyFailure){forge.changedText=' ';forge.page=0;forge.change('本次未讀到裝備，仍為上次結果。'+copyFailure,true)}
    else forge.ingest(msg.text)
    return
  }
  if(copyFailure)record(copyFailure)
  if(!copyFailure&&(msg.game===1||msg.game===2)&&prefs.autoGame&&msg.game!==game){
    if(!await switchGame(msg.game))return
  }else if(!market)await gameReady
  if(serial!==eventSerial||!market)return
  if(copyFailure){
    // 使上一件查詢失效，包含遲到的掛單、續讀和跨服參考。保留手動編輯與找裝備。
    const warning='本次快查失敗。'+copyFailure
    const dialog=document.querySelector('dialog[open]')
    const previous=!!state().currentText.trim()&&!editing
    if(!finder.visible||finder.source||!finder.target){
      cancelLocation()
      results.idle()
      if(previous)blank('這次沒有讀到物品',copyFailure)
    }
    mainView.hidden=previous
    $('copyRecovery').hidden=!previous
    if(currentText.trim()||finder.target||dialog)setText($('copyWarning'),warning)
    else error(copyFailure)
    if(dialog)toast(warning)
    window.scrollTo(0,0)
    return
  }
  const recovering=mainView.hidden
  if(msg.type==='item')clearCopyFailure()
  for(const dialog of document.querySelectorAll('dialog[open]')){
    if(dialog.id==='board'&&msg.type==='boardImage')continue
    if(dialog.id==='utility'&&['ocr','ocrError','menu'].includes(msg.type))continue
    dialog.close()
  }
  if(msg.type==='boardImage'){board.open(msg);return}
  if(msg.type==='menu'){utility.open(game===2?'quick':'search');return}
  if(msg.type==='ocr'||msg.type==='ocrError'){record(msg.type==='ocr'?'已取得本機辨識結果':'本機辨識失敗');utility.scan(msg);return}
  const same=msg.text&&msg.text===state().currentText&&sheet&&!editing
  if(same&&(results.pending||results.res&&Date.now()-results.res.time<30000)){
    toast(results.pending?'正在查詢同一件物品，已接回原進度。':'已保留同一件物品的條件與掛單。可按「重查」更新。')
    return
  }
  if(same&&(finder.source||recovering||$('priceRarity').value||panel.fracture))results.idle()
  else parse(msg.text||'')
  if(!international&&prefs.instant&&sheet?.known&&!sheet.unid&&!sheet.limited&&(sheet.unique||sheet.bulk||sheet.gem||sheet.waystone||sheet.tablet))search()
  window.scrollTo(0,0)
}
if(native){
  $('download').hidden=true;$('keys').hidden=false;$('trade').hidden=false
  $('mode').textContent='匿名查價'
  $('hint').textContent='快取 30 秒 · 每位賣家取最低單價'
  $('repo').onclick=e=>{e.preventDefault();go(repo)}
  native.addEventListener('message',ev=>onDesktop(ev.data).catch(()=>error('無法處理這份物品，請重新複製。')))
}else{
  $('resultTitle').textContent='台服交易站'
  $('price').querySelector('span').textContent='前往台服查價'
  $('hint').textContent='在新分頁查看掛單，交易站可能要求登入'
}
if(international){
  $('mode').textContent='國際服官方交易站'
  $('trade').hidden=true
  $('resultTitle').textContent='國際服交易站'
  $('hint').textContent='開啟國際服官網查看掛單，可能需要登入'
}
$('dbLogin').onclick=()=>{if(!international&&game===2)gear.roles.login()}
$('pin').onclick=()=>send({action:'pin'})
$('hide').onclick=()=>send({action:'minimize'})
$('returnMain').onclick=$('boardMain').onclick=()=>{
  if(Number.isInteger(overlaySession))send({action:'returnMain',session:overlaySession})
}
$('toolbox').onclick=()=>utility.open()
workspace({state,utility,journey,openCodex,setNav})
$('help').onclick=()=>showDialog('guide')
$('close').onclick=()=>$('guide').close()
$('price').onclick=()=>search()
$('trade').onclick=()=>search(true)
$('edit').onclick=()=>{editing=true;$('editor').hidden=false;$('input').select();syncEntry()}
$('clear').onclick=()=>{parse('');$('input').focus()}
$('input').oninput=e=>{if(!e.isComposing)parse($('input').value,false,{fromForm:true})}
$('input').oncompositionend=()=>parse($('input').value,false)
document.addEventListener('paste',e=>{
  if(document.querySelector('dialog[open]')||(e.target!==$('input')&&['INPUT','TEXTAREA'].includes(e.target.tagName)))return
  const text=e.clipboardData?.getData('text')
  if(text){e.preventDefault();parse(text,true,{fromForm:true})}
})
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'&&!navPanel.hidden){e.preventDefault();setNav(false,true);return}
  if(e.key==='Escape'&&utility.reference.hide()){e.preventDefault();return}
  if(e.key==='Escape'&&native)send({action:'minimize'})
  if(e.key==='Enter'&&(e.ctrlKey||(e.target===$('input')&&!e.shiftKey))){
    e.preventDefault();if(state().sheet&&!$('price').disabled)search()
  }
})
const englishExamples={
  傳奇:()=> 'Item Class: Belts\nRarity: Unique\nHeadhunter\n'+(game===2?'Heavy Belt':'Leather Belt')+'\n--------\nItem Level: 82',
  稀有:()=> 'Item Class: Rings\nRarity: Rare\nDusk Loop\nSapphire Ring\n--------\nItem Level: 82\n--------\n+24% to Cold Resistance (implicit)\n--------\n+85 to maximum Life\n+32% to Fire Resistance\n+27 to Dexterity',
  通貨:()=> 'Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/10'
}
for(const b of document.querySelectorAll('.examples button'))b.onclick=()=>parse((english&&international?englishExamples:examples)[b.dataset.example](game))
for(const num of [1,2])$('poe'+num).onclick=async()=>{
  if(game===num&&market)return
  ++eventSerial
  await switchGame(num)
}
// 事件綁定後才讓玩家切代，避免重新載入伺服器時先點到靜態按鈕。
for(const num of [1,2])$('poe'+num).disabled=false
function leagueChanged(){
  syncDropUpdates(state)
  lab.close();forge.close()
  for(const cell of document.querySelectorAll('#precisionBox .stoneCount'))cell.textContent='—'
  gear.hint()
  results.idle()
}
$('league').onchange=()=>{
  board.clear()
  $('league').title=$('league').selectedOptions[0]?.textContent||'台服聯盟'
  const custom=$('league').value==='*'
  $('customLine').hidden=!custom
  if(custom){$('custom').value='';$('custom').focus()}
  else{userLeagues[game]=league();store('league'+game,league())}
  leagueChanged()
}
$('custom').oninput=()=>{board.clear();userLeagues[game]=league();store('league'+game,league());leagueChanged()}
await Promise.all([switchGame(game),watch.repair(finderData)])
if(native){
  send({action:'ready',options:prefs})
  if(window.forgeReview){if(market&&game===2&&!international)forge.open()}
  else if(!window.gearReview)checkForNews(prefs)
}
else if(market&&game===2&&location.hash==='#forge')forge.open()
else if(market&&game===2&&location.hash==='#board')board.open()
else if(market&&location.hash==='#finder'&&!currentText)$('findName').focus({preventScroll:true})
