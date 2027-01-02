import {$,button,node,store,native} from './ui.mjs'
import {english} from './locale.mjs'
import {international} from './realm.mjs'
import {themeOptions} from './prefs-base.mjs'
import {emblem} from './emblems.mjs'

const designs=['orbit','tide','ember']
const tr=(a,b)=>english?b:a
const icons={
 book:'M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 0-4-2-9 0ZM12 6v14',
 gem:'M3 9l5-6h8l5 6-9 12ZM3 9h18M8 3l-1 6 5 12 5-12-1-6',
 compass:'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20ZM16 7l-2 7-7 3 3-7Z',
 pack:'M3 9h18v11H3ZM3 9l3-5h12l3 5M10 9v4h4V9M7 14v6M17 14v6',
 clock:'M12 5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 1 1 0-17M10 2h4M12 9v5l3 2',
 flag:'M5 22V4q3-3 8-1t7 0v10q-3 2-7 0t-8 0',
 orbit:'M12 2a10 10 0 1 0 .01 0M12 7l2 5-2 5-2-5ZM2 18l7-4m6-4 7-4',
 tide:'M19 14A9 9 0 0 1 9 2a8 8 0 0 0-4 13M2 18q3-4 9-1t11-2M6 21q3-2 7-1t7-1',
 ember:'M13 2q1 6-5 10l-2-4Q0 19 12 22q-4-3 1-9 4 4 2 8 10-6-2-19Z',
 classic:'M3 4h18v16H3ZM3 9h18M11 9v11',
 target:'M12 3a9 9 0 1 1-.01 0M12 8a4 4 0 1 1-.01 0M12 1v4M12 19v4M1 12h4M19 12h4',
 chat:'M3 4h18v13H9l-6 4ZM7 8h10M7 13h6'
}
function glyph(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg')
 const p=document.createElementNS(ns,icons[name]?'path':'use')
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
 if(icons[name])p.setAttribute('d',icons[name])
 else p.setAttribute('href','#'+name)
 svg.append(p);return svg
}
function appearance(deck){
 const picker=node('div','','skinBar'),buttons=new Map(),theme=$('optTheme')
 picker.setAttribute('role','group');picker.setAttribute('aria-label','切換版面')
 const classic=()=>themeOptions.slice(0,6).find(([k])=>k===store('classicTheme'))?.[0]||'gilded'
 for(const [id,label,hint] of [['classic','經典','原有配色'],['orbit','星軌','左側工具列'],['tide','澄潮','行情在左'],['ember','燼紋','上下分區']]){
   const b=button('',()=>{
     const next=id==='classic'?classic():id
     if(next===theme.value)return
     theme.value=next;theme.dispatchEvent(new Event('change',{bubbles:true}))
   })
   b.append(glyph(id),node('span',label));b.dataset.skin=id;b.title=hint;b.ariaLabel=label
   picker.append(b);buttons.set(id,b)
 }
 deck.append(picker)
 const output=$('output')
 let lastDesign
 function paint(){
   const design=document.body.dataset.theme
   const active=designs.includes(design)?design:'classic'
   if(active==='classic'&&design!==store('classicTheme'))store('classicTheme',design)
   for(const [k,b] of buttons)b.setAttribute('aria-pressed',String(k===active))
   const blank=output.querySelector('.empty')
   const old=blank?.querySelector('.scene')
   if(blank&&!document.body.classList.contains('overlay')&&active!=='classic'){
     if(!old||lastDesign!==active){
       old?.remove()
       blank.prepend(emblem(active))
     }
   }else old?.remove()
   lastDesign=active
 }
 new MutationObserver(paint).observe(document.body,{attributes:true,attributeFilter:['data-theme','class']})
 new MutationObserver(paint).observe(output,{childList:true})
 paint()
}

export function workspace({state,utility,journey,openCodex,setNav}){
 const panel=$('morePanel'),grid=panel.querySelector('.navGrid')
 const deck=node('nav');deck.id='workDeck';deck.ariaLabel='常用功能'
 document.querySelector('body>header').after(deck)
 const dock=node('div','','workLinks')
 deck.append(dock);appearance(deck)
 const lookup=node('input');lookup.type='search';lookup.id='findTool'
 lookup.placeholder='搜尋功能、書籤或追價名稱';lookup.ariaLabel='搜尋功能';lookup.autocomplete='off'
 const info=panel.querySelector('.navInfo'),search=node('div','','navLookup')
 search.append(glyph('lens'),lookup,node('kbd','Ctrl K'));info.after(search)
 const none=node('small','找不到符合的功能。','navNone');none.hidden=true;grid.after(none)
 const saved=node('div','','navSaved')
 grid.after(saved)
 const entries=[],groups=[]
 // 每個功能共用一個開啟動作。可用性跟隨原本的遊戲、伺服器與資料載入條件。
 function group(zh,en,rows){
   const box=node('section','','navGroup'),head=node('h3',tr(zh,en))
   head.translate=false;box.append(head);grid.append(box)
   groups.push({box,head,zh,en})
   for(const [id,title,enTitle,icon,target,action,only,key,short,enShort] of rows){
     const source=$(target),original=$(id)
     const run=action||(()=>source.click())
     const item=original||button('',run,'miniBtn')
     if(!original){item.id=id;item.translate=false;item.append(glyph(icon),node('span',tr(title,enTitle)))}
     else if(!item.querySelector('svg'))item.prepend(glyph(icon))
     box.append(item)
     let shortcut
     if(short){
       shortcut=button('',run)
       shortcut.translate=false;shortcut.dataset.open=id
       shortcut.append(glyph(icon),node('span',tr(short,enShort)))
       dock.append(shortcut)
     }
     entries.push({id,title,enTitle,source,original,item,shortcut,run,only,key,short,enShort})
   }
 }
 const tool=key=>()=>utility.open(key)
 const tw=()=>!international&&state().game===2
 const two=()=>state().game===2
 group('裝備與交易','Gear & trade',[
  ['goGear','換裝驗算','Compare gear','balance','compareGear'],
  ['goWatch','裝備追價','Watchlist','bell','watchlist'],
  ['openForge','天工 · 裝備打造','Forge','hammerIcon','openForge',null,tw],
  ['makeLesson','做裝教學','Craft guide','book','openForge',()=>utility.craftingLesson(),tw,null,'做裝教學','Guide'],
  ['openBoard','整頁掃價','Scan board','boardIcon','openBoard',null,tw,'board','整頁掃價','Scan'],
  ['openHunt','獵星 · 王戰收益','Boss profits','target','openHunt',null,tw,null,'獵星','Bosses'],
  ['scanTool','畫面辨識','Recognition','lens','toolbox',tool('ocr'),two,'scan'],
  ['identifyTool','辨識傳奇','Identify unique','gem','uniqueScan',null,two],
  ['valueTool','價位顯示','Price scale','chart','toolbox',tool('valueScale'),tw],
  ['dustTool','拆粉排行','Dust ranking','chart','toolbox',tool('dust'),()=>!two()]
 ])
 group('圖鑑與旅程','Atlas & journey',[
  ['openCodex','掉落與天賦','Drops & passives','book','openCodex',null,two,null,'掉落圖鑑','Drops'],
  ['topDrops','高價掉落','Valuable drops','gem','openCodex',()=>openCodex(3),tw,null,'高價掉落','Valuables'],
  ['getAffinity','親和','Affinities','stars','openCodex',()=>openCodex(1),two],
  ['getDamage','傷害乘區','Damage','sliders','openCodex',()=>openCodex(2),two],
  ['travel','章節助手 · 旅程','Journey','trailIcon','travel',null,two,'journey','旅程','Journey'],
  ['planTool','流派計畫','Build plan','flag','travel',()=>journey.open('plan'),two],
  ['timeTool','計時器','Timer','clock','travel',()=>journey.open('time'),two,'split'],
  ['openStarpath','輿圖推薦','Atlas planner','compass','openStarpath',null,two]
 ])
 group('工具與角色','Tools & characters',[
  ['toolbox','倉庫搜尋 · 工具箱','Stash search · Tools','pack','toolbox',null,null,null,'倉庫搜尋','Stash'],
  ['marksTool','管理書籤','Bookmarks','flag','toolbox',tool('bookmarks')],
  ['refTool','速查圖','Cheat sheets','boardIcon','toolbox',tool('referenceTab')],
  ['chatTool','常用指令','Commands','chat','toolbox',tool('commands')],
  ['dbLogin','編年史登入','PoE2DB login','up','dbLogin',null,tw]
 ])
 group('系統','System',[
  ['prefs','設定','Settings','prefsIcon','prefs',null,null,null,'設定','Settings'],
  ['help','使用說明','Help','question','help'],
  ['menuLanguage','語言','Language','chat','menuLanguage'],
  ['quickUpdate','直接更新','Update','downloadIcon','quickUpdate',null,()=>!!native],
  ['download','下載桌面版','Get desktop app','downloadIcon','download',null,()=>!native]
 ])
 const active=r=>(!r.only||r.only())&&!r.source.hidden
 const name=r=>tr(r.title,r.enTitle)
 const aliases={
   openCodex:'圖鑑 掉落圖鑑 掉落來源 限定機制 codex',topDrops:'高價寶石 高價傳奇 高價圖鑑 valuable drops',
   goWatch:'鎖詞 鎖定詞綴 追蹤 alerts',goGear:'現裝 靈鑑 PoB 2',makeLesson:'天工教學 做裝教學 選詞 保詞 成本 補救',
   scanTool:'OCR 符文塑形 靈魂之井',identifyTool:'圖示 傳奇辨識',openBoard:'商店 祭祀 掃描',
   toolbox:'正則 關鍵字 倉庫查詢 regex',prefs:'外觀 版面 配色 動效 字級 文字大小 熱鍵 快捷鍵 settings theme',
   refTool:'釘選 速查表',marksTool:'地圖檢查',openStarpath:'輿圖天賦 星途'
 }
 const terms=r=>[r.title,r.enTitle,r.short,r.enShort,r.item.textContent,aliases[r.id],r.key&&state().prefs[r.key]].join(' ').toLowerCase()
 function sync(){
   const query=lookup.value.trim().toLowerCase()
   panel.classList.toggle('searching',!!query)
   for(const r of entries){
     const {item,source,original,shortcut,short,enShort}=r
     const available=active(r)
     if(!original){
       item.hidden=!available;item.disabled=!!source.disabled
       const label=item.querySelector('span')
       if(label.textContent!==name(r))label.textContent=name(r)
     }
     const label=terms(r)
     const topOnly=['goGear','goWatch','identifyTool'].includes(r.id)
     item.classList.toggle('unmatched',!available||!label.includes(query)||(!query&&topOnly))
     if(shortcut){
       shortcut.hidden=!available;shortcut.disabled=!!source.disabled
       shortcut.title=name(r);shortcut.lastChild.textContent=tr(short,enShort)
     }
   }
   for(const g of groups){
     g.head.textContent=tr(g.zh,g.en)
     g.box.hidden=!g.box.querySelector(':scope > :is(button,a):not(.unmatched):not([hidden])')
   }
   saved.replaceChildren()
   if(query){
     for(const [title,hint,run] of utility.savedShortcuts(fn=>fn)){
       if(!(title+' '+hint).toLowerCase().includes(query))continue
       const b=button('',run,'chip')
       b.append(node('strong',title),node('small',hint));saved.append(b)
     }
   }
   none.hidden=groups.some(g=>!g.box.hidden)||!!saved.childElementCount
 }
 function reveal(){lookup.value='';sync();panel.scrollTop=0}
 panel.addEventListener('reveal',reveal)
 lookup.oninput=sync
 lookup.onkeydown=e=>{
   if(e.isComposing||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   const matches=menuResults(),first=e.key==='ArrowUp'?matches.at(-1):matches[0]
   if(e.key==='Enter'){
     if(!['quickUpdate','download','dbLogin'].includes(first?.id))first?.click()
     else first.focus()
   }else first?.focus()
 }
 const menuResults=()=>Array.from(panel.querySelectorAll('.navGroup :is(button:enabled,a),.navSaved button')).filter(el=>el.getClientRects().length)
 panel.addEventListener('keydown',e=>{
   if(e.isComposing||!['ArrowUp','ArrowDown'].includes(e.key)||e.target===lookup)return
   const matches=menuResults(),index=matches.indexOf(e.target)
   if(index<0)return
   e.preventDefault()
   const next=matches[index+(e.key==='ArrowDown'?1:-1)]
   ;(next||lookup).focus()
 })
 document.addEventListener('keydown',e=>{
   if(e.isComposing||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='k'||document.querySelector('dialog[open]'))return
   e.preventDefault();setNav(true);lookup.focus()
 })
 const obs=new MutationObserver(sync)
 for(const source of new Set(entries.map(r=>r.source)))obs.observe(source,{attributes:true,attributeFilter:['hidden','disabled']})
 obs.observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
 sync()
 utility.shortcutRows=leave=>[
    ...entries.filter(r=>active(r)&&!r.source.disabled&&!['menuLanguage','quickUpdate','download'].includes(r.id)).map(r=>[
     name(r),r.id==='makeLesson'?tr('天工 · 選詞、保詞、成本與補救','Forge · costs and recovery'):english?r.title:r.enTitle,leave(r.run),r.key&&state().prefs[r.key],terms(r)
    ])
 ]
 const sections=$('preferences').querySelectorAll(':scope > .prefGroup')
 const jumps=node('nav','','prefJumps')
 jumps.ariaLabel='設定分區'
 const labels=['外觀','熱鍵','掛單','同步','連線','更新與記錄']
 for(const [i,section] of sections.entries()){
   const jump=button(labels[i],()=>{
     if(section.tagName==='DETAILS')section.open=true
     section.scrollIntoView({block:'start'})
     section.tabIndex=-1;section.focus({preventScroll:true})
   },'chip')
   jumps.append(jump)
   const visible=()=>{jump.hidden=section.hidden||(!native&&section.classList.contains('desktopOnly'))}
   new MutationObserver(visible).observe(section,{attributes:true,attributeFilter:['hidden']})
   visible()
 }
 $('preferences').querySelector('.heading').append(jumps)
}
