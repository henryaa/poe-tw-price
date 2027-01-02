import {$,node,button,go,native,send,readSetting,showDialog} from './ui.mjs'
import {international} from './realm.mjs'
import {english} from './locale.mjs'
import {loadCodex,supplement} from './codex-ui.mjs'
import {currentUnique,expandDrops,dropKey,priceIndex,priceState,priceJob} from './codex-valuables.mjs'
import {publicLink} from './analysis.mjs'
import {buildIconIndex,identifyIcon} from './unique-vision.mjs'
import {refreshUnique} from './codex-prices-ui.mjs'
import {detailedOrigins} from './codex-drops.mjs'

const tr=(tw,en)=>english?en:tw
const when=t=>new Date(t).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const money=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:5})+' D'
const box=(cls,...children)=>{const el=node('div','',cls);el.append(...children);return el}

export function uniqueLens(state){
 const dialog=$('uniqueLens'),open=$('uniqueScan')
 let conflict=false,serial=0,pending=false,fields=null,loaded,requestController
 let reading=null,watchdog,ignored=null
 const pack=async name=>{
  const r=await fetch(new URL('./data/'+name+'.json',import.meta.url))
  if(!r.ok)throw Error('icon index')
  return r.json()
 }
 const data=()=>loaded??=Promise.all([loadCodex(),supplement(),pack('board'),pack('unique-icons')]).then(([base,[patch,snapshot],board,extra])=>{
  const expanded=detailedOrigins(expandDrops(base,patch)),items=expanded.items.filter(currentUnique)
  const index=buildIconIndex({...board,rows:board.rows.concat(extra.rows),columns:extra.columns},items)
  return {index,groups:new Map(expanded.groups.map(g=>[g.key,g])),snapshot}
 }).catch(e=>{loaded=null;throw e})
 function instructions(){
  const game=native&&!conflict?tr('倉庫按 Ctrl + Shift + U。','In game, press Ctrl + Shift + U. '):conflict?tr('快捷鍵已被占用。','Shortcut busy. '):''
  return game+tr('影片暫停後按 Win + Shift + S，框住一件裝備的完整圖示，再回來按 Ctrl + V。','Pause the video, capture one complete item icon with Win + Shift + S, then paste it here with Ctrl + V.')
 }
 function setup(){
  if(dialog.open&&fields)return fields
  const title=node('h2',tr('辨識傳奇','Identify unique'));title.id='lensTitle'
  const close=button(tr('關閉','Close'),()=>dialog.close(),'link')
  const help=node('p',instructions())
  const status=node('div');status.id='uniqueStatus';status.setAttribute('role','status')
  const results=node('div');results.id='uniqueResults'
  const canvas=node('canvas');canvas.id='uniqueCanvas'
  canvas.setAttribute('aria-label',tr('在截圖上拖曳框選一件裝備','Drag over one item in the image'))
  const preview=box('uniquePreview',canvas);preview.hidden=true
  const reset=button(tr('整張重選','Full image'),()=>{draw();classify()},'chip')
  const hint=node('small',tr('拖曳框選可縮小範圍。','Drag to crop the image.'))
  const bar=box('flex',hint,reset);bar.hidden=true
  const file=node('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/bmp';file.hidden=true
  file.onchange=()=>{const f=file.files[0];file.value='';if(f)load(f)}
  const tools=box('flex')
  tools.append(button(tr('選擇圖片','Open image'),()=>native?request('uniqueFile'):file.click(),'secondary'))
  if(native)tools.append(button(tr('貼上截圖','Paste screenshot'),()=>request('uniqueClipboard'),'secondary'))
  const drop=box('uniqueDrop',node('b',tr('貼上或拖入裝備圖片','Paste or drop an item image')),
   node('small',tr('只看外觀，不需要名稱。圖片只在本機處理。','Icon only. Images stay on this device.')))
  fields={status,results,help,tools,canvas,preview,bar,drop}
  dialog.replaceChildren(box('heading',title,close),help,tools,file,drop,preview,bar,status,results)
  showDialog('uniqueLens')
  let start
  const point=e=>{
   const r=canvas.getBoundingClientRect()
   return [Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*canvas.width),
    Math.round(Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*canvas.height)]
  }
  const region=e=>{
   const [x,y]=point(e),[a,b]=start
   return [Math.min(x,a),Math.min(y,b),Math.abs(a-x),Math.abs(b-y)]
  }
  canvas.onpointerdown=e=>{
   if(e.button!==0||!e.isPrimary||pending)return
   start=point(e);canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{if(start&&e.isPrimary)draw(region(e))}
  canvas.onpointerup=e=>{
   if(!start||!e.isPrimary)return
   const rect=region(e);start=null
   if(rect[2]<16||rect[3]<16){
    ++serial;results.replaceChildren();draw()
    status.textContent=tr('框選太小，請拖曳框住一件完整圖示。','Selection too small. Drag around a complete item.');return
   }
   draw(rect);classify(rect)
  }
  canvas.onpointercancel=()=>{start=null;draw(fields?.region)}
  return fields
 }
 function finish(){
  clearTimeout(watchdog);pending=false;reading=null
  if(!fields)return
  fields.status.removeAttribute('aria-busy')
  for(const b of fields.tools.children)b.disabled=false
 }
 function clear(){
  const f=setup()
  ++serial;requestController?.abort()
  f.source=null;f.region=null;f.canvas.width=f.canvas.height=1
  f.preview.hidden=f.bar.hidden=true;f.drop.hidden=true
  f.results.replaceChildren();dialog.scrollTop=0
  return f
 }
 function fail(reason){
  finish()
  const {status,drop}=clear();drop.hidden=false
  status.dataset.kind='error';status.textContent=reason
 }
 function progress(msg){
  if(!msg.hotkey&&pending&&!dialog.open){ignored=msg.id;finish();return}
  finish()
  const {status,tools}=clear()
  reading=msg.id;pending=true
  for(const b of tools.children)b.disabled=true
  status.dataset.kind='reading';status.setAttribute('aria-busy','true')
  status.textContent=tr('正在比對裝備圖示…','Matching icon…')+'　'+msg.width+' × '+msg.height
  watchdog=setTimeout(()=>{
   if(reading!==msg.id)return
   ignored=reading;fail(tr('處理逾時，請重新框選圖示。','Timed out. Select the icon again.'))
  },18000)
 }
 function request(action){
  if(pending)return
  const {status}=clear();pending=true
  status.textContent=tr('等待圖片…','Waiting for image…');send({action})
 }
 function row(item,groups,prices,league,candidate){
  const g=groups.get(item.group)
  const match=box('uniqueMatch',node('strong',(candidate?tr('候選 · ','Possible · '):'')+tr(item.tw,item.en)+' · '+tr(item.base,item.baseEn)),
   node('small',tr(item.en,item.tw)+' · '+tr(item.baseEn,item.base)))
  match.append(node('div',item.group==='world'?tr('世界掉落','World drop'):tr(g?.tw,g?.en)||tr('掉落來源待核','Drop source unknown')))
  if(item.source)match.append(node('small',tr(item.source,item.sourceEn||item.source)))
  if(!league)return match
  const q=prices.get(dropKey(item)),kind=priceState(q)
  if(kind==='high'||kind==='below'){
   match.append(node('b',tr('掛價中位數 ','Median asking price ')+money(q.median)),
    node('small',tr('最低 ','Lowest ')+money(q.low)+' · '+q.sellers+tr(' 位賣家',' sellers')+(q.converted?tr(' · 含換算',' · converted'):'')))
  }else match.append(node('small',tr('缺價或樣本不足，暫不判價。','Insufficient comparable offers.')))
  if(q?.time)match.append(node('small',league+' · '+(Date.now()-q.time>86400000?tr('舊報價 ','Older quote '):'')+when(q.time)+' (UTC+8)'))
  if(native){
   const refresh=button(tr('更新台服掛價','Refresh TW offers'),async()=>{
    const current=()=>match.isConnected&&dialog.open&&state().league===league&&state().game===2
    if(!current()){refresh.textContent=tr('聯盟已變更，請重新比對','League changed. Match again.');return}
    requestController?.abort()
    requestController=new AbortController()
    const {signal}=requestController
    refresh.disabled=true;refresh.textContent=tr('查詢中…','Checking…')
    try{
     const result=await refreshUnique(item,league,signal,current)
     if(!result||!current())return
     prices.set(dropKey(item),result.q)
     match.replaceWith(row(item,groups,prices,league,candidate))
    }catch(e){if(current()&&!signal.aborted)fields.status.textContent=e.message}
    finally{refresh.disabled=false;refresh.textContent=tr('更新台服掛價','Refresh TW offers')}
   },'chip')
   match.append(refresh)
  }else match.append(button(tr('核對台服掛單 ↗','TW listings ↗'),()=>go(publicLink(priceJob(item,league))),'chip'))
  return match
 }
 function draw(rect){
  if(!fields?.source)return
  const {canvas,source}=fields,ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0)
  if(rect){
   const [x,y,w,h]=rect
   ctx.fillStyle='rgba(3,6,10,.7)';ctx.fillRect(0,0,canvas.width,canvas.height)
   ctx.clearRect(...rect);ctx.drawImage(source,...rect,...rect)
   ctx.strokeStyle='#77f6d1';ctx.lineWidth=Math.max(1,2*canvas.width/canvas.clientWidth)
   ctx.strokeRect(x,y,w,h)
  }
 }
 async function load(file){
  finish()
  const f=clear(),id=serial
  f.status.textContent=tr('正在讀取圖片…','Loading image…')
  try{
   if(!file?.size||file.size>32000000||!/^image\/(png|jpeg|webp|bmp)$/.test(file.type))throw Error()
   const bitmap=await createImageBitmap(file)
   try{
    if(id!==serial||!dialog.open)return
    const {width:w,height:h}=bitmap
    if(Math.min(w,h)<16||w*h>36000000)throw Error()
    const k=Math.min(1,1800/Math.max(w,h))
    const source=node('canvas');source.width=Math.round(w*k);source.height=Math.round(h*k)
    const ctx=source.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high'
    ctx.drawImage(bitmap,0,0,source.width,source.height)
    f.source=source;f.canvas.width=source.width;f.canvas.height=source.height
    f.preview.hidden=f.bar.hidden=false
    f.preview.classList.toggle('large',Math.max(w,h)>420)
    draw()
   }finally{bitmap.close()}
   if(id===serial)await classify()
  }catch{if(id===serial)fail(tr('無法讀取圖片。請使用 16 × 16 像素以上、32 MB 以內的截圖。','Choose an image at least 16 × 16 px, up to 32 MB.'))}
 }
 async function classify(rect){
  const {source,status,results}=fields,id=++serial
  requestController?.abort();fields.region=rect
  results.replaceChildren();status.dataset.kind='reading'
  status.textContent=tr('正在比對裝備圖示…','Matching icon…')
  const region=rect||[0,0,source.width,source.height]
  const [,,w,h]=region
  if(!rect&&Math.max(w,h)>900){
   status.dataset.kind='crop';status.textContent=tr('請在上圖拖曳框選一件裝備。','Drag around one item above.');return
  }
  try{
   const {index,groups,snapshot}=await data()
   if(id!==serial||!dialog.open)return
   const k=Math.min(1,360/Math.max(w,h)),sample=node('canvas')
   sample.width=Math.round(w*k);sample.height=Math.round(h*k)
   const ctx=sample.getContext('2d');ctx.imageSmoothingQuality='high'
   ctx.drawImage(source,...region,0,0,sample.width,sample.height)
   const {kind,matches,reason,possible,bases}=identifyIcon(ctx.getImageData(0,0,sample.width,sample.height),index)
   const active=state(),league=!international&&active.game===2?active.league:''
   const prices=priceIndex(league,snapshot,readSetting('codex.prices.2.'+league,null))
   status.dataset.kind=kind
   status.textContent=kind==='match'?tr('外觀相符 · 詞綴與版本請核對實物','Visual match · Check rolls and variant'):
    kind==='candidate'?tr('相近外觀 · '+matches.length+' 筆候選，請核對實物','Similar icons · '+matches.length+' candidates'):
    possible?.length?tr('「'+bases.join('、')+'」與傳奇「'+possible.join('、')+'」共用外觀，無法只靠圖示判斷稀有度。','Shared icon. Cannot determine rarity from appearance alone.'):
    reason==='other'?tr('與一般物品外觀相近，無法確認是傳奇。','Similar to a non-unique item. No reliable unique match.'):
    tr('沒有可靠的外觀比對。請只框一件完整圖示，避開游標、字幕和旁邊的裝備。','No reliable match. Crop to one full icon without subtitles or other items.')
   for(const item of matches)results.append(row(item,groups,prices,league,kind!=='match'))
   if(rect&&results.childElementCount)status.scrollIntoView({block:'nearest'})
  }catch{if(id===serial)fail(tr('圖示資料讀取失敗，請重新開啟星衡。','Could not load icon data. Reopen the app.'))}
 }
 open.onclick=()=>setup()
 dialog.onclose=()=>{
  if(dialog.open)return
  serial++
  if(reading!=null){ignored=reading;finish()}
  requestController?.abort();fields=null;dialog.replaceChildren()
 }
 dialog.ondragover=e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()}
 dialog.ondrop=e=>{
  e.preventDefault()
  if(!pending&&e.dataTransfer?.files?.[0])load(e.dataTransfer.files[0])
 }
 document.addEventListener('paste',e=>{
  const file=e.clipboardData?.files?.[0]
  if(state().game!==2||e.defaultPrevented||!file?.type.startsWith('image/'))return
  if(!dialog.open&&document.querySelector('dialog[open]'))return
  e.preventDefault();e.stopPropagation()
  if(!pending)load(file)
 },true)
 return {receive(msg){
  if(msg.type==='uniqueKey'){
   if(msg.conflict||msg.enabled)conflict=!!msg.conflict
   if(fields)fields.help.textContent=instructions()
   return
  }
  if(msg.id!=null&&msg.id===ignored)return
  if(msg.reading){progress(msg);return}
  if(msg.id!=null&&reading!=null&&reading!==msg.id)return
  const dismissed=pending&&!dialog.open&&!msg.hotkey
  finish()
  if(dismissed)return
  if(msg.cancelled){if(fields){fields.drop.hidden=false;fields.status.textContent=tr('已取消。','Cancelled.')}return}
  if(msg.error)return fail(msg.error)
  try{
   if(!msg.image||msg.image.length>2800000||!['image/png','image/jpeg'].includes(msg.mime))throw Error()
   const bytes=Uint8Array.from(atob(msg.image),x=>x.charCodeAt(0))
   load(new Blob([bytes],{type:msg.mime}))
  }catch{fail(tr('截圖讀取失敗，請重新框選。','Could not read the image. Please try again.'))}
 }}
}
