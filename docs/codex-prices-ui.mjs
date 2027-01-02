import {button,node,readSetting,store,native,go} from './ui.mjs'
import {english} from './locale.mjs'
import {publicLink} from './analysis.mjs'
import {searchDrops} from './codex.mjs'
import {dropKey,priceJob,priceState,priceIndex,quoteUnique} from './codex-valuables.mjs'
import {priceCatalog,kinds,filters,inKind,showIcon,traded} from './codex-drops.mjs'
import {ask,valid} from './forge-prices.mjs'
import {exchangeBook} from './exchange.mjs'
import {dropQueue,recentQuote,mergeQuotes} from './drop-queue.mjs'
import {waitSeconds,formatWait} from './trade-pace.mjs'

const tr=(tw,en)=>english?en:tw
const div=(cls,...kids)=>{const el=node('div','',cls);el.append(...kids);return el}
const note=t=>node('small',t,'cxNote')
const fmt=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:7})+' D'
const when=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)
const choice=(label,opts)=>{
 const el=node('select');el.setAttribute('aria-label',label)
 for(const [key,name] of opts)el.add(new Option(name,key))
 return el
}
async function fetchQuote(i,league,signal,current,book){
 if(book?.readAt&&Date.now()-book.readAt>3600000)book=null
 const job=priceJob(i,league)
 if(i.tag){
  book??=exchangeBook(await ask(native,league,{action:'exchangeValue',currencyTag:i.tag},signal))
  if(!current()||signal.aborted)return null
  const q=traded(i,book)
  if(q)return {book,q}
  if(i.marketTag)throw Error(tr('成交表缺少該物品，保留原報價。','Item unavailable in the exchange table. Previous quote retained.'))
 }
 const result=await ask(native,league,{action:'price',op:job.op,body:JSON.stringify(job.body),sampleOnly:true},signal)
 if(!current()||signal.aborted)return null
 if(!Array.isArray(result.rows)||result.total>0&&!result.rows.length)throw Error(tr('掛單資料不完整，已停止。','Incomplete listings. Stopped.'))
 if(!book&&result.rows.some(r=>r.currency!=='divine')){
  book=exchangeBook(await ask(native,league,{action:'exchangeValue',includeChance:true},signal))
 }
 if(!current()||signal.aborted)return null
 return {book,q:{...quoteUnique(i,result.rows,book),total:result.total}}
}
const cacheName=league=>'codex.prices.2.'+league
const progressName=league=>'codex.queue.2.'+league
let session,restoreTimer
function saveQuote(league,q){
 const key=cacheName(league),cache=priceIndex(league,readSetting(key,null))
 cache.set(dropKey(q),q)
 store(key,JSON.stringify({realm:'tw',game:2,league,rows:[...cache.values()]}))
}
// 同一張圖鑑與辨識視窗共用最近報價。只保存統計數字，沒有賣家、掛單或剪貼簿。
const sharedQuote=mergeQuotes(fetchQuote)
export async function refreshUnique(i,league,signal,current,book){
 const saved=priceIndex(league,readSetting(cacheName(league),null)).get(dropKey(i))
 if(recentQuote(saved))return {book,q:saved}
 const left=waitSeconds('search')
 if(left&&!sharedQuote.has(i,league))throw Error(formatWait(left))
 const result=await sharedQuote(i,league,signal,current,book)
 if(result&&current()&&!signal.aborted)saveQuote(league,result.q)
 return result
}
function progressPanel(panel,queue){
 const label=node('span'),stop=button(tr('停止','Stop'),queue.stop,'link')
 const resume=button(tr('繼續','Resume'),queue.resume,'link')
 panel.replaceChildren(label,resume,stop)
 return status=>{
  panel.hidden=!status.active
  const text=status.active?status.text:''
  const split=text.search(/ · (?:剩餘 |(?:\d+:)+\d+ remaining)/)
  label.textContent=split<0?text:text.slice(0,split)
  if(split>=0)label.append(node('b',text.slice(split+3),'cxClock'))
  resume.hidden=!status.paused
 }
}
function ensureSession(state,catalog){
 const {market,league}=state()
 if(!native||!valid(state(),league,market))return
 if(session?.market===market&&session.league===league)return session
 session?.queue.detach()
 const key=progressName(league)
 const owner={league,market,status:{active:false,text:''}}
 const queue=dropQueue({catalog,league,current:()=>valid(state(),league,market),
  load:()=>readSetting(key,null),save:r=>store(key,r?JSON.stringify(r):null),
  lookup:k=>priceIndex(league,readSetting(cacheName(league),null)).get(k),
  fetchQuote:sharedQuote,commit:q=>saveQuote(league,q),
  notify:status=>{
   owner.status=status
   paint(status)
   owner.listener?.(status)
  }
 })
 const paint=progressPanel(document.getElementById('dropProgress'),queue)
 session=owner;owner.queue=queue
 paint(owner.status)
 queue.restore()
 return owner
}
// 點過「查價／更新」才有斷點。只在相同市場、相同聯盟載入完成後啟動。
export function resumeUpdates(state,loadData){
 clearTimeout(restoreTimer)
 if(!native)return
 const {market,league,db}=state()
 if(session&&!valid(state(),session.league,session.market)){
  session.queue.detach();session=null
  document.getElementById('dropProgress').hidden=true
 }
 if(session||!valid(state(),league,market)||!readSetting(progressName(league),null))return
 restoreTimer=setTimeout(async()=>{
  try{
   if(!valid(state(),league,market))return
   const data=await loadData(db)
   if(valid(state(),league,market))ensureSession(state,priceCatalog(data,db))
  }catch{
   const el=document.getElementById('dropProgress')
   el.hidden=false;el.textContent=tr('圖鑑進度尚未恢復，請開啟高價掉落重試。','Open Valuable drops to restore progress.')
  }
 },800)
}
export function valuables(box,data,state,snapshot,extra){
 const ctx=state(),{league,market}=ctx
 const key='codex.prices.2.'+league
 const catalog=priceCatalog(data,ctx.db),groups=new Map(data.groups.map(g=>[g.key,g]))
 const index=priceIndex(league,snapshot,extra,readSetting(key,null))
 // 共用圖鑑類別。沒有報價管道的類別也須保留，避免切頁時退回全部並誤更新無關物品。
 const category=choice(tr('物品類別','Category'),[['',tr('全部類別','All categories')],...filters(data.items,english)])
 const minimum=node('input')
 minimum.type='number';minimum.min='0';minimum.step='any';minimum.inputMode='decimal'
 minimum.setAttribute('aria-label',tr('高價門檻（D）','Threshold (D)'))
 const saved=readSetting('codex.threshold',10)
 let threshold=Number.isFinite(saved)&&saved>=0?saved:10
 minimum.value=threshold
 const gate=node('label','','cxGate')
 gate.append('＞',minimum,'D')
 const source=choice(tr('掉落來源','Source'),[['',tr('全部來源','All sources')],['world',tr('世界掉落','World drops')],...data.groups.map(g=>[g.key,tr(g.tw,g.en)])])
 const query=node('input')
 query.type='search';query.placeholder=tr('物品、底材或來源','Item, base or source')
 query.setAttribute('aria-label',query.placeholder)
 const bar=div('cxBar',query,category,source,gate)
 const status=div('cxSummary'),summary=div('cxQuoteSummary',status),tabs=div('cxChecks'),list=div('cxList'),message=note('')
 const info=note(tr('每件嚴格高於門檻才入榜。交換物優先用台服成交價。掛單取前 10 筆、每位賣家最低單價，至少 3 人且換算完整才採中位數。傳奇限已鑑定，傳奇與寶石限未汙染。寶石不分等級與品質，傳奇不分詞值。','Strictly above the D threshold. Exchange prices preferred. Listings use the median of 3+ seller lows among the first 10 offers. Identified uniques only. Uncorrupted gems and uniques, across levels, quality and rolls.'))
 const help=node('details')
 help.append(node('summary',tr('計價與來源','Method and sources')),info,note(tr('裝備依名稱及底材分開。查價只更新本機，換算採台服交換所。缺價與未核實掉率均不補值。來源為台服交易站、PoE2Lab、流亡 2 編年史。','Each name and base has a separate local quote. Sources: TW Trade, PoE2Lab, PoE2DB. Unknown rates are omitted.')))
 box.append(tabs,bar,summary,message,list,help)
 let scope='high',limit=20
 const price=i=>index.get(dropKey(i))
 const type=i=>priceState(price(i),threshold)
 const modes=[['high',''],['candidate',tr('高價待核','Unconfirmed')],['unknown',tr('無法判價','Unpriced')],['all',tr('全部物品','All items')]]
 const buttons=modes.map(([v,label])=>{
  const b=button(label,()=>{scope=v;limit=20;draw()});tabs.append(b);return b
 })
 const owner=ensureSession(state,catalog)
 const batch=button(tr('更新這批','Update batch'),()=>{})
 if(owner){
  bar.append(batch)
  const queueBar=div('cxQueue')
  queueBar.translate=false
  summary.append(queueBar)
  const paint=progressPanel(queueBar,owner.queue)
  const updateStatus=status=>{
   paint(status)
   batch.disabled=status.active
   message.textContent=status.active?'':status.text
   if(status.q){
    index.set(dropKey(status.q),status.q)
    draw(false)
   }
  }
  owner.listener=updateStatus
  box.closest('dialog').addEventListener('close',()=>{
   if(owner.listener===updateStatus)owner.listener=null
  },{once:true})
  updateStatus({...owner.status,q:null})
 }
 function draw(reset=true){
  const scroll=reset?0:list.scrollTop
  const matches=searchDrops({groups:data.groups,items:catalog},{query:query.value,group:source.value}).filter(i=>inKind(i,category.value))
  modes[0][1]=tr('超過 ','Over ')+fmt(threshold)
  for(const [n,[v,label]] of modes.entries()){
   buttons[n].textContent=label+'（'+(v==='all'?matches.length:matches.filter(i=>type(i)===v).length)+'）'
   buttons[n].setAttribute('aria-pressed',String(v===scope))
  }
  const rows=matches.filter(i=>scope==='all'||type(i)===scope)
    .sort((a,b)=>(scope==='unknown'?(price(a)?.time||0)-(price(b)?.time||0):
      (price(b)?.median||0)-(price(a)?.median||0))||a.tw.localeCompare(b.tw,'zh-TW'))
  const pending=scope==='high'&&!rows.length&&matches.some(i=>type(i)==='candidate')
  if(pending)rows.push(...matches.filter(i=>type(i)==='candidate').sort((a,b)=>price(b).median-price(a).median))
  const checked=matches.filter(i=>['below','high'].includes(type(i))).length
  const fetched=matches.filter(i=>price(i)).length
  status.textContent=tr('台服 · ','TW · ')+league+'　'+tr('已查 ','Checked ')+fetched+' / '+matches.length+'　'+tr('可判價 ','Valued ')+checked
  const slice=rows.slice(0,limit)
  const todo=slice.slice().sort((a,b)=>(price(a)?.time||0)-(price(b)?.time||0)).slice(0,10)
  batch.hidden=!todo.length
  batch.textContent=tr('更新 ','Update ')+todo.length+tr(' 件',' items')
  batch.title=tr('畫面內優先查無價及最舊報價，每次最多十件，冷卻後自動繼續。關閉圖鑑仍會更新，按停止取消。','Up to ten visible items, oldest first. Continues in the background after cooldown. Stop to cancel.')
  batch.onclick=()=>owner?.queue.start(todo)
  list.replaceChildren()
  if(pending)list.append(note(tr('沒有已確認的高價物品。以下掛價超過門檻，樣本或匯率不足，僅列待核。','No confirmed prices. These offers exceed the threshold but need more samples or exchange rates.')))
  if(!rows.length){
   const unsupported=category.value&&!catalog.some(i=>inKind(i,category.value))
   list.append(note(unsupported?tr('此類別尚未支援查價，請回「掉落圖鑑」查看來源。','Prices are unavailable for this category. See Drops for sources.'):
    !matches.length?tr('沒有符合條件的物品。','No matching items.'):
    !checked?tr('目前缺少足夠的報價。仍可查看來源與查價。','Insufficient prices. Sources are still available.'):
    tr('此分頁沒有符合的物品，請調整門檻或查看全部。','No matches in this tab. Adjust the threshold or see all.')))
   if(matches.length&&scope!=='all')list.append(button(tr('查看全部符合物品','Show all matches'),()=>buttons[3].click()))
  }
  for(const i of slice){
   const q=price(i),g=groups.get(i.group),known=type(i)
   const name=node('strong',tr(i.tw,i.en))
   const left=div('cxIdentity',name,note([tr(...kinds[i.category]),tr(i.base,i.baseEn),i.en!==i.tw?tr(i.en,i.tw):'',i.min?'Lv. '+i.min+(i.max?'–'+i.max:'+'):''].filter(Boolean).join(' · ')))
   showIcon(left,i)
   const middle=div('cxOrigin',node('b',i.group==='world'?tr('世界掉落','World drops'):tr(g?.tw,g?.en)))
   if(i.source)middle.append(note(tr(i.source,i.sourceEn||i.source)))
   if(i.rate!=null)middle.append(note((i.mode==='pool'?tr('池內估計 ','Pool estimate '):tr('社群估計 ','Estimate '))+i.rate+'%'))
   else if(i.mode==='guarantee')middle.append(note(tr('達成條件後保底','Conditional guarantee')))
   const right=div('cxValue')
   if(q){
    const periods=q.via?.map(k=>({median24:tr('24h 分時中位','24h median'),day:tr('24h 彙總','24h aggregate'),hour:tr('單小時','1h')})[k]).filter(Boolean)||[]
    if(q.kind==='exchange'){
     right.append(node('b',fmt(q.median),known==='high'?'cxRate':''),
      note(tr('成交 · ','Exchange · ')+periods[0]),note(tr('成交量 ','Volume ')+q.volume.toLocaleString()+' '+({divine:'D',exalted:'Ex'}[q.volumeUnit]||q.volumeUnit)))
     if(periods.length>1)right.append(note(tr('匯率 · ','FX · ')+periods[1]))
    }else{
    right.append(node('b',q.sellers?(known==='candidate'||known==='unknown'?tr('待核 ','Check '):tr('掛價 ','Listed '))+fmt(q.median):q.total===0?tr('無符合掛單','No offers'):tr('缺價','No price'),known==='high'?'cxRate':''),
     note((q.sellers?tr('最低 ','Low ')+fmt(q.low)+' · '+q.sellers+tr(' 人',' sellers'):'')+(q.converted?tr(' · 換算',' · converted'):'')+(q.mixed?tr(' · 混幣未齊',' · incomplete FX'):'')+(q.skipped?tr(' · 排除 ',' · excluded ')+q.skipped:'')),
    )
    if(periods.length)right.append(note(tr('匯率 · ','FX · ')+periods.join('、')))
    }
    right.append(note((Date.now()-q.time>86400000?tr('舊報價 ','Older '):'')+when(q.time)))
   }else right.append(note(tr('尚未查價','Not checked')))
   const actions=div('cxChecks')
   if(owner)actions.append(button(tr('查價','Refresh'),()=>owner.queue.start([i],true)))
   if(!i.marketTag)actions.append(button(tr('交易站 ↗','Trade ↗'),()=>go(publicLink(priceJob(i,league)))))
   right.append(actions)
   list.append(div('cxUnique',left,middle,right))
  }
  if(limit<rows.length)list.append(button(tr('顯示更多','Show more'),()=>{limit+=30;draw(false)}))
  list.scrollTop=scroll
 }
 minimum.oninput=()=>{
  if(!minimum.validity.valid||!Number.isFinite(minimum.valueAsNumber))return
  threshold=minimum.valueAsNumber
  store('codex.threshold',JSON.stringify(threshold))
  scope='high';limit=20;draw()
 }
 minimum.onblur=()=>{minimum.value=threshold}
 query.oninput=source.onchange=category.onchange=()=>{limit=20;draw()}
 draw()
 return {query,source,category,draw:query.oninput}
}
