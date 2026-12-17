import {examples,leagues} from './core.mjs'
import {analyze,openMarket} from './analysis.mjs'
import {FilterPanel} from './filters.mjs'
import {BoardPanel} from './board-ui.mjs'
import {bindOverlayDrag} from './overlay-drag.mjs'
import {Finder,finderData} from './finder-ui.mjs'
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

const prefs=preferences()
const moveOverlay=native?bindOverlayDrag(send):null
let overlaySession=null
// 自訂聯盟或通知出現時，用它們的實際高度保留底部查價按鈕。
new ResizeObserver(([entry])=>{
  entry.target.parentElement.style.setProperty('--extraTop',Math.ceil(entry.contentRect.height)+'px')
}).observe($('topNotes'))
const navButton=$('navToggle'),navPanel=$('morePanel')
function setNav(open,restore=false){
  navPanel.hidden=!open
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
    navPanel.querySelector('button:enabled:not([hidden]),a:not([hidden])')?.focus()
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
let game=store('game')==='1'?1:2,market,sheet,loading=0,currentText='',editing=false
const pending={},live={},userLeagues={}
let finder,modeToken=0,appraisalScroll=0
const state=()=>({sheet:finder?.visible?finder.sheet:sheet,game,market,currentText:finder?.visible?'':currentText,
  finding:!!finder?.visible,db:market?.db,league:league(),prefs})
const league=()=>$('league').value==='*'?$('custom').value.trim():$('league').value
const gear=new GearPanel(state)
const journey=new Journey(state,gear)
const board=new BoardPanel(state)
const results=new Results(state)
results.gear=gear
sellerControls(results)
const panel=new FilterPanel({changed:()=>results.idle(),reparse:opts=>parse(currentText,true,opts)})
finder=new Finder(panel.picker,refreshTarget,()=>gear.db)
const currentQuery=()=>finder.visible?finder.query(league()):panel.query(league())
const watch=new WatchPanel(state,currentQuery,results)
results.watch=watch
const utility=new Utilities(state,(text,query=false,hit)=>{parse(text,true,{hit});if(query&&sheet)search()})
utility.journey=journey
utility.watch=watch
const entryFields=document.querySelector('.entryFields')
function showMode(searching){
  if(searching!==finder.visible){
    if(searching)appraisalScroll=entryFields.scrollTop
    else finder.scroll=entryFields.scrollTop
    if(!native&&(!location.hash||location.hash==='#finder')){
      history.replaceState(history.state,'',location.pathname+location.search+(searching?'#finder':''))
    }
  }
  finder.visible=searching
  setNav(false)
  $('finderBar').hidden=$('finder').hidden=!searching
  $('appraisalBody').hidden=searching
  $('editor').hidden=$('pasteHeading').hidden=searching||!!sheet&&!editing
  $('price').querySelector('span').textContent=searching?(native?'搜尋台服掛單':'到交易站搜尋'):(native?'查詢台服價格':'前往台服查價')
  if(!searching)finder.closeList()
}
function itemLinks(active){
  const books=active&&bookButtons(active)
  $('itemBooks').replaceChildren(...(books?[node('small','目前物品 · '+(active.base||active.name)),books]:[]))
}
function refreshTarget(){
  const active=state().sheet
  $('follow').hidden=!active||!!active.bulk
  itemLinks(active)
  results.idle()
}
$('openFinder').onclick=async()=>{
  if(!market)return
  const ticket=++modeToken
  $('openFinder').disabled=true
  try{
    await finder.prepare(market)
    if(ticket!==modeToken)return
    showMode(true)
    refreshTarget()
    entryFields.scrollTop=finder.scroll
    window.scrollTo(0,0)
    if(!finder.target&&matchMedia('(hover:hover)').matches)$('findName').focus({preventScroll:true})
  }catch(e){error(e.message||'裝備清單暫時無法使用。')}
  finally{$('openFinder').disabled=!market}
}
$('closeFinder').onclick=()=>{
  showMode(false)
  gear.hint()
  refreshTarget()
  entryFields.scrollTop=appraisalScroll
  $('openFinder').focus({preventScroll:true})
}
$('findBoots').onclick=()=>finder.example('armour.boots')
$('findRing').onclick=()=>finder.example('accessory.ring')
function setLeagues(){
  const list=live[game]||leagues[game]
  const selected=userLeagues[game]||store('league'+game)||list[0]
  choices($('league'),[...list.map(s=>[s,s]),['*','自訂聯盟…']],list.includes(selected)?selected:'*')
  $('league').title=$('league').selectedOptions[0]?.textContent||'台服聯盟'
  $('customLine').hidden=$('league').value!=='*'
  if(!$('customLine').hidden)$('custom').value=selected==='*'?'':selected
}
function render(keepAffixes=false){
  modeToken++
  showMode(false)
  $('item').hidden=!sheet
  const head=$('pasteHeading')
  ;(head.hidden?$('itemButtons'):head).append($('entryCommands'))
  $('suggest').replaceChildren()
  if(sheet){
    $('kind').textContent=sheet.bulk?'大宗':sheet.kind==='中'?'一般':sheet.kind
    $('name').textContent=sheet.name
    $('item').dataset.rarity=sheet.bulk?'通貨':sheet.kind
    $('base').textContent=[sheet.name!==sheet.base?sheet.base:'',sheet.lvl?'物等 '+sheet.lvl:'',sheet.bulk?'數量 '+sheet.stack:'',
      sheet.isDouble?'雙重汙染':sheet.corrupted?'已汙染':'',sheet.item?.dustEquivalent?'拆粉約 '+sheet.item.dustEquivalent.toLocaleString():''].filter(Boolean).join(' · ')
    $('notice').textContent=sheet.limited?'部分資料無法解析，請手動確認以下比對條件。':
      sheet.unid?(sheet.variants?.length?'這是未鑑定物品，可指定可能的傳奇或只比對底材。':'未鑑定物品依底材與鑑定狀態比對。'):
      sheet.bulk?'大宗掛單顯示買入一件所需的支付通貨。':sheet.simple&&!sheet.unique?'目前依物品全名查詢，可自選詞綴或貼上完整文字。':''
  }
  itemLinks(sheet)
  utility.atlas.review()
  const activeGear=gear.item
  gear.hint(activeGear)
  $('follow').hidden=!sheet||!!sheet.bulk
  panel.mount(sheet,game,activeGear?.grades,market?.db.trade,keepAffixes,gear.db)
  if(!keepAffixes)entryFields.scrollTop=0
  results.idle()
}
function parse(text,commit=true,opts={}){
  if(commit&&text!==currentText)$('filterFold').open=false
  currentText=text
  if($('input').value!==text)$('input').value=text
  sheet=null;editing=!commit
  if(!market)return
  let failure=''
  try{
    sheet=analyze(text,market,{league:league(),tolerance:prefs.tolerance,...opts})
  }catch(e){failure=e.message.includes('物品')||e.message.includes('稀有度')?e.message:'無法解析，請確認遊戲版本或改用完整名稱。'}
  render(opts.presetId!==undefined&&!opts.reset)
  const word=text.trim()
  if(commit&&word)record('PoE '+game+' · '+(!sheet?'物品未辨識':sheet.limited?'基礎解析':sheet.simple?'名稱查詢':'完整解析 · 未辨識 '+sheet.unmatched.length+' 條'))
  if(!sheet&&word&&!word.includes('\n')&&word.length<32){
    const picks=[...market.db.names.keys()].filter(n=>n.includes(word)).slice(0,6)
    for(const pick of picks)$('suggest').append(button(pick,()=>parse(pick)))
    if(picks.length)failure=''
  }
  error(failure)
}
async function switchGame(num){
  const token=++loading
  utility.reference.hide()
  if(num!==game)gear.roles.resetWatch()
  board.clear()
  journey.changeGame(num)
  game=num;$('openBoard').hidden=$('openStarpath').hidden=$('dbLogin').hidden=game!==2;store('game',num);market=null;sheet=null;currentText=''
  if(native)send({action:'setGame',game:num})
  $('input').value=''
  for(const i of [1,2])$('poe'+i).setAttribute('aria-pressed',String(i===game))
  setLeagues();render()
  $('openFinder').disabled=$('input').disabled=true
  $('openBoard').disabled=$('toolbox').disabled=true
  blank('正在載入繁中資料…','正在準備 PoE '+num+' 的物品與詞綴。')
  try{
    pending[num]??=openMarket(num)
    const loaded=await pending[num]
    if(num===2)await Promise.all([gear.ready,loadLibrary()])
    if(token!==loading)return false
    market=loaded
    record('PoE '+game+' · 繁中資料已載入')
    $('openFinder').disabled=$('input').disabled=false
    $('openBoard').disabled=$('toolbox').disabled=false
    parse(currentText)
    if(native&&!live[num])send({action:'leagues',game:num})
    return true
  }catch(e){
    record('PoE '+game+' · 資料載入失敗')
    delete pending[num]
    if(token!==loading)return false
    blank('暫時無法載入資料','請點上方遊戲版本重試，或重新開啟星衡。')
    error('繁中資料載入失敗，請重新選擇版本。')
    console.error('資料載入失敗',e)
    return false
  }
}
function search(external=false){
  try{
    const query=currentQuery()
    if(!finder.visible&&editing&&sheet){
      editing=false;$('editor').hidden=true
      document.querySelector('.entry>.heading').hidden=true
      $('itemButtons').append($('entryCommands'))
    }
    results.search(query,{external})
  }
  catch(e){error(e.message);$('error').scrollIntoView({block:'nearest'})}
}
let eventSerial=0
async function onDesktop(msg){
  if(msg.type==='preferenceChange'||msg.type==='bridgeState'){localPreference(msg);return}
  if(msg.type==='marksAccepted'){$('utility').close();return}
  if(msg.type==='regionState'){utility.region(!!msg.saved);return}
  if(msg.type==='locationLog'){journey.accept(msg);return}
  if(msg.type==='frontGame'){
    if(prefs.autoGame&&[1,2].includes(msg.game)&&msg.game!==game&&!finder.visible&&!currentText.trim()&&!document.querySelector('dialog[open]')&&!results.pending){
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
    const [engine]=await Promise.all([pending[2]??=openMarket(2),loadLibrary()])
    if(!fromShortcut(msg.text,engine,msg.site))send({action:'bookFailed'})
    return
  }
  if(msg.type==='located'||msg.type==='locationDone'){acceptLocation(msg);return}
  if(msg.type==='showWatches'){watch.show();return}
  if(msg.type==='watchPage'){watch.page(msg);return}
  if(msg.type==='result'&&msg.id<=-500000&&msg.id> -1000000){board.queue.accept(msg);return}
  if(msg.type==='result')attachSellers(msg)
  if(msg.type==='result'&&msg.id<=-1000000){watch.accept(msg);return}
  if(msg.type==='roleSource'){await gear.roles.accept(msg);return}
  if(msg.type==='pobResult'){gear.accept(msg);return}
  if(msg.type==='result'){
    if(msg.id<0)utility.accept(msg)
    else results.accept(msg)
    return
  }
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
    $('pin').querySelector('span').textContent=msg.locked?'解除鎖定':'鎖定'
    $('pin').setAttribute('aria-pressed',String(!!msg.locked))
    $('pin').title=msg.locked?'解除鎖定':'鎖定浮窗'
    if(!msg.open){
      // 控制項只換了上層視窗。保留同一個請求序號、對話框與掃價進度。
      // 定位是另開官網的動作，收起後仍要取消未完成的定位。
      cancelLocation()
      utility.reference.hide()
    }
    return
  }
  if(msg.type==='leagues'&&msg.list?.length){
    live[msg.game]=msg.list
    if(game===msg.game&&$('league').value!=='*'){
      const old=league();setLeagues()
      if(old!==league()){board.clear();gear.hint();results.idle()}
    }
    return
  }
  if(!['item','menu','ocr','ocrError','boardImage'].includes(msg.type))return
  if(msg.type==='item'&&!msg.text&&(currentText.trim()||finder.visible||$('board').open)){
    toast('未複製到新物品，目前仍顯示上一筆查價。')
    return
  }
  const serial=++eventSerial
  if((msg.game===1||msg.game===2)&&prefs.autoGame&&msg.game!==game){
    if(!await switchGame(msg.game))return
  }else if(!market&&pending[game])await pending[game]
  if(serial!==eventSerial||!market)return
  for(const dialog of document.querySelectorAll('dialog[open]')){
    if(dialog.id==='board'&&msg.type==='boardImage')continue
    if(dialog.id==='utility'&&['ocr','ocrError','menu'].includes(msg.type))continue
    dialog.close()
  }
  if(msg.type==='boardImage'){board.open(msg);return}
  if(msg.type==='menu'){utility.open(game===2?'quick':'search');return}
  if(msg.type==='ocr'||msg.type==='ocrError'){record(msg.type==='ocr'?'已取得本機辨識結果':'本機辨識失敗');utility.scan(msg);return}
  if(msg.text&&msg.text===currentText&&sheet&&!finder.visible&&!editing&&
    (results.pending||results.res&&Date.now()-results.res.time<30000)){
    toast(results.pending?'正在查詢同一件物品，已接回原進度。':'已保留同一件物品的條件與掛單。可按「重查」更新。')
    return
  }
  parse(msg.text||'')
  if(!msg.text)error('未複製到物品。請確認游標位置及遊戲權限，或手動貼上。')
  if(prefs.instant&&sheet?.known&&!sheet.unid&&!sheet.limited&&(sheet.unique||sheet.bulk||sheet.gem))search()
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
$('dbLogin').onclick=()=>{if(game===2)gear.roles.login()}
$('pin').onclick=()=>send({action:'pin'})
$('hide').onclick=()=>send({action:'minimize'})
$('returnMain').onclick=$('boardMain').onclick=()=>{
  if(Number.isInteger(overlaySession))send({action:'returnMain',session:overlaySession})
}
$('toolbox').onclick=()=>utility.open()
$('help').onclick=()=>showDialog('guide')
$('close').onclick=()=>$('guide').close()
$('price').onclick=()=>search()
$('trade').onclick=()=>search(true)
$('edit').onclick=()=>{editing=true;$('editor').hidden=false;document.querySelector('.entry>.heading').hidden=false;$('input').select()}
$('clear').onclick=()=>{parse('');$('input').focus()}
$('input').oninput=e=>{if(!e.isComposing)parse($('input').value,false)}
$('input').oncompositionend=()=>parse($('input').value,false)
document.addEventListener('paste',e=>{
  if(document.querySelector('dialog[open]')||(e.target!==$('input')&&['INPUT','TEXTAREA'].includes(e.target.tagName)))return
  const text=e.clipboardData?.getData('text')
  if(text){e.preventDefault();parse(text)}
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
for(const b of document.querySelectorAll('.examples button'))b.onclick=()=>parse(examples[b.textContent](game))
for(const num of [1,2])$('poe'+num).onclick=async()=>{
  if(game===num&&market)return
  const keepFinder=finder.visible,serial=++eventSerial
  if(await switchGame(num)&&serial===eventSerial&&keepFinder&&!currentText)$('openFinder').click()
}
$('league').onchange=()=>{
  board.clear()
  $('league').title=$('league').selectedOptions[0]?.textContent||'台服聯盟'
  const custom=$('league').value==='*'
  $('customLine').hidden=!custom
  if(custom){$('custom').value='';$('custom').focus()}
  else{userLeagues[game]=league();store('league'+game,league())}
  gear.hint()
  results.idle()
}
$('custom').oninput=()=>{board.clear();userLeagues[game]=league();store('league'+game,league());gear.hint();results.idle()}
await Promise.all([switchGame(game),watch.repair(finderData)])
if(native){send({action:'ready',options:prefs});checkForNews(prefs)}
else if(market&&game===2&&location.hash==='#board')board.open()
else if(market&&location.hash==='#finder'&&!currentText)$('openFinder').click()
