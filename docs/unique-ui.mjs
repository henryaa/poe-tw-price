import {$,node,button,go,native,send,readSetting,showDialog} from './ui.mjs'
import {international} from './realm.mjs'
import {english} from './locale.mjs'
import {loadCodex,supplement} from './codex-ui.mjs'
import {currentUnique,expandDrops,dropKey,priceIndex,priceState,priceJob} from './codex-valuables.mjs'
import {publicLink} from './analysis.mjs'
import {matchUniques} from './unique-match.mjs'
import {refreshUnique} from './codex-prices-ui.mjs'

const tr=(tw,en)=>english?en:tw
const when=t=>new Date(t).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const money=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:5})+' D'
const box=(cls,...children)=>{const el=node('div','',cls);el.append(...children);return el}

export function uniqueLens(state){
 const dialog=$('uniqueLens'),open=$('uniqueScan')
 let conflict=false,serial=0,pending=false,fields=null,loaded,requestController
 const data=()=>loaded??=Promise.all([loadCodex(),supplement()]).then(([base,[patch,snapshot]])=>{
  const expanded=expandDrops(base,patch)
  return {items:expanded.items.filter(currentUnique),groups:new Map(expanded.groups.map(g=>[g.key,g])),snapshot}
 }).catch(e=>{loaded=null;throw e})
 function instructions(){
  if(!native)return tr('網頁版可貼上物品文字。截圖辨識請使用 Windows 版。','Paste item text here. Screenshot OCR requires Windows.')
  const key=!conflict?tr('PoE 2 在前景時按 Ctrl + Shift + U，框選傳奇名稱與底材。','In PoE 2, press Ctrl + Shift + U and select the unique name and base. '):
   tr('Ctrl + Shift + U 已被占用，可用 Win + Shift + S 框選名稱與底材。','Shortcut busy. Use Win + Shift + S to capture the name and base. ')
  return key+tr('也可按 Ctrl + V 貼上圖片。截圖只在本機辨識。','Or paste a screenshot with Ctrl + V. Recognition runs locally.')
 }
 function setup(){
  if(dialog.open&&fields)return fields
  const title=node('h2',tr('辨識傳奇','Identify unique'));title.id='lensTitle'
  const close=button(tr('關閉','Close'),()=>dialog.close(),'link')
  const help=node('p',instructions())
  const status=node('div');status.id='uniqueStatus';status.setAttribute('role','status')
  const results=node('div');results.id='uniqueResults'
  const text=node('textarea');text.maxLength=6000;text.id='uniqueText'
  text.placeholder=tr('輸入或貼上名稱與底材，每行一項','Paste the name and base on separate lines')
  text.setAttribute('aria-label',text.placeholder)
  const check=button(tr('比對文字','Match text'),()=>identify(text.value.split(/\r?\n/).map(text=>({text})),false),'chip')
  const tools=box('flex')
  if(native)tools.append(button(tr('選擇截圖','Open screenshot'),()=>request('uniqueFile'),'secondary'),
   button(tr('貼上截圖','Paste screenshot'),()=>request('uniqueClipboard'),'secondary'))
  tools.append(check)
  fields={text,status,results,help,tools}
  text.oninput=()=>{serial++;results.replaceChildren();status.textContent=''}
  dialog.replaceChildren(box('heading',title,close),help,text,tools,status,results)
  showDialog('uniqueLens')
  return fields
 }
 function request(action){
  if(pending)return
  const {results,status,text}=setup()
  ++serial;pending=true;results.replaceChildren();text.value=''
  status.textContent=tr('等待本機辨識…','Waiting for local recognition…')
  send({action})
 }
 function row(item,groups,prices,league,candidate){
  const g=groups.get(item.group)
  const match=box('uniqueMatch',node('strong',(candidate?tr('候選 · ','Possible · '):'')+tr(item.tw,item.en)+' · '+tr(item.base,item.baseEn)),
   node('small',tr(item.en,item.tw)+' · '+tr(item.baseEn,item.base)))
  match.append(node('div',item.group==='world'?tr('世界掉落','World drop'):tr(g?.tw,g?.en)||tr('掉落來源待核','Drop source unknown')))
  if(item.source)match.append(node('small',item.source))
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
 async function identify(lines,fill=true){
  const {results,status,text}=setup(),id=++serial
  const input=Array.isArray(lines)?lines.slice(0,500):[]
  if(fill)text.value=input.map(l=>l?.text||'').join('\n').slice(0,text.maxLength)
  results.replaceChildren();status.textContent=tr('比對傳奇圖鑑…','Checking the catalogue…')
  try{
   const {items,groups,snapshot}=await data()
   if(id!==serial||!dialog.open)return
   const {kind,matches,reason}=matchUniques(items,input)
   const ctx=state(),league=!international&&ctx.game===2?ctx.league:''
   const prices=priceIndex(league,snapshot,readSetting('codex.prices.2.'+league,null))
   status.dataset.kind=kind
   status.textContent=kind==='exact'?tr('名稱與底材吻合','Name and base match'):
    (matches.length?tr('候選 ','Candidates ')+matches.length+tr(' 件 · ',' · '):'')+
    tr(reason,matches.length?'Verify both the unique name and the base.':'No match. Select the complete item header.')
   for(const item of matches)results.append(row(item,groups,prices,league,kind!=='exact'))
   dialog.scrollTop=0
  }catch{
   results.replaceChildren()
   status.textContent=tr('無法讀取圖鑑，請重新開啟。','Unable to read the catalogue. Reopen the tool.')
  }
 }
 open.onclick=()=>setup()
 dialog.onclose=()=>{if(dialog.open)return;serial++;requestController?.abort();fields=null;dialog.replaceChildren()}
 document.addEventListener('paste',e=>{
  if(!native||e.defaultPrevented||state().game!==2||!e.clipboardData?.files?.[0]?.type.startsWith('image/'))return
  if(!dialog.open&&document.querySelector('dialog[open]'))return
  e.preventDefault();e.stopPropagation();request('uniqueClipboard')
 },true)
 return {receive(msg){
  if(msg.type==='uniqueKey'){
   if(msg.conflict||msg.enabled)conflict=!!msg.conflict
   if(fields)fields.help.textContent=instructions()
   return
  }
  const dismissed=pending&&!dialog.open
  pending=false
  if(dismissed)return
  if(msg.cancelled){if(fields)fields.status.textContent=tr('已取消。','Cancelled.');return}
  if(msg.error){
   const {results,status,text}=setup()
   ++serial;results.replaceChildren();text.value='';status.textContent=msg.error;return
  }
  identify(msg.lines)
 }}
}
