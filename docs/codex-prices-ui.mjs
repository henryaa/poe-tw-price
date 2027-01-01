import {button,node,readSetting,store,native,go} from './ui.mjs'
import {english} from './locale.mjs'
import {publicLink} from './analysis.mjs'
import {searchDrops} from './codex.mjs'
import {currentUnique,dropKey,priceJob,priceState,priceIndex,quoteUnique} from './codex-valuables.mjs'
import {ask,valid} from './forge-prices.mjs'
import {exchangeBook} from './exchange.mjs'

const tr=(tw,en)=>english?en:tw
const div=(cls,...kids)=>{const el=node('div','',cls);el.append(...kids);return el}
const note=t=>node('small',t,'cxNote')
const fmt=n=>(n>0&&n<.0001?'<0.0001':n>10&&n<10.0001?'>10':n.toLocaleString('zh-TW',{maximumFractionDigits:4}))+' D'
const when=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)
const choice=(label,opts)=>{
 const el=node('select');el.setAttribute('aria-label',label)
 for(const [key,name] of opts)el.add(new Option(name,key))
 return el
}
export async function refreshUnique(i,league,signal,current,book){
 const job=priceJob(i,league)
 const result=await ask(native,league,{action:'price',op:'search',body:JSON.stringify(job.body),sampleOnly:true},signal)
 if(!current()||signal.aborted)return null
 if(!Array.isArray(result.rows)||result.total>0&&!result.rows.length)throw Error(tr('掛單資料不完整，已停止。','Incomplete listings. Stopped.'))
 if(!book&&result.rows.some(r=>r.currency!=='divine')){
  book=exchangeBook(await ask(native,league,{action:'exchangeValue',includeChance:true},signal))
 }
 if(!current()||signal.aborted)return null
 return {book,q:{...quoteUnique(i,result.rows,book),total:result.total}}
}
export function valuables(box,data,state,snapshot){
 const ctx=state(),{league,market}=ctx
 const key='codex.prices.2.'+league
 const catalog=data.items.filter(currentUnique),groups=new Map(data.groups.map(g=>[g.key,g]))
 const index=priceIndex(league,snapshot,readSetting(key,null))
 const source=choice(tr('掉落來源','Source'),[['',tr('全部來源','All sources')],['world',tr('世界掉落','World drops')],...data.groups.map(g=>[g.key,tr(g.tw,g.en)])])
 const query=node('input')
 query.type='search';query.placeholder=tr('傳奇、底材或來源','Unique, base or source')
 query.setAttribute('aria-label',query.placeholder)
 const bar=div('cxBar',query,source)
 const status=div('cxSummary cxQuoteSummary'),tabs=div('cxChecks'),list=div('cxList'),message=note('')
 const info=note(tr('取台服可交易、已鑑定、未汙染前 10 筆掛單，每位賣家取最低，至少 3 人才以中位數判定。未分詞值，恰好 10 D 不列入。這是掛價，非成交價。','First 10 available identified, uncorrupted offers. Median of 3+ seller lows across rolls. Exactly 10 D is excluded. Not sales.'))
 const help=node('details')
 help.append(node('summary',tr('計價與來源','Method and sources')),info,note(tr('裝備依名稱及底材分開。查價只更新本機，換算採台服交換所。缺價與未核實掉率均不補值。來源為台服交易站、PoE2Lab、流亡 2 編年史。','Each name and base has a separate local quote. Sources: TW Trade, PoE2Lab, PoE2DB. Unknown rates are omitted.')))
 box.append(tabs,bar,status,message,list,help)
 let scope='high',limit=20,controller
 const current=()=>valid(state(),league,market)&&box.isConnected&&!box.hidden&&box.closest('dialog').open
 const price=i=>index.get(dropKey(i))
 const type=i=>priceState(price(i))
 const modes=[['high',tr('超過 10 D','Over 10 D')],['candidate',tr('高價待核','Unconfirmed')],['unknown',tr('無法判價','Unpriced')],['all',tr('全部傳奇','All uniques')]]
 const buttons=modes.map(([v,label])=>{
  const b=button(label,()=>{scope=v;limit=20;draw()});tabs.append(b);return b
 })
 let interrupted=false
 const stop=()=>{interrupted=true;controller?.abort()}
 box.closest('dialog').addEventListener('close',stop,{once:true})
 const observer=new MutationObserver(()=>{if(box.hidden)stop()})
 observer.observe(box,{attributes:true,attributeFilter:['hidden']})
 box.closest('dialog').addEventListener('close',()=>observer.disconnect(),{once:true})
 async function update(items){
  if(controller||!native||!current())return
  controller=new AbortController();interrupted=false
  const {signal}=controller
  const cancel=button(tr('停止','Stop'),stop)
  bar.append(cancel)
  let count=0,book
  try{
   for(const i of items){
    if(count)await new Promise(resolve=>{
     const timer=setTimeout(resolve,10000)
     signal.addEventListener('abort',()=>{clearTimeout(timer);resolve()},{once:true})
    })
    if(!current()||signal.aborted)break
    message.textContent=tr('正在核對 ','Checking ')+(count+1)+' / '+items.length+' · '+i.tw
    const result=await refreshUnique(i,league,signal,current,book)
    if(!result)break
    book=result.book
    const {q}=result
    index.set(dropKey(i),q)
    store(key,JSON.stringify({realm:'tw',game:2,league,rows:[...index.values()]}))
    count++
    message.textContent=i.tw+' · '+(q.sellers?q.sellers+tr(' 位賣家',' sellers')+' · '+fmt(q.median):tr('無可比報價','No comparable offers'))
   }
  }catch(e){message.textContent=e.message}
  finally{
   if(interrupted)message.textContent=tr('已停止，核對 ','Stopped at ')+count+' / '+items.length
   controller=null;cancel.remove();draw(false)
  }
 }
 const batch=button(tr('更新這批','Update batch'),()=>{})
 if(native)bar.append(batch)
 function draw(reset=true){
  const scroll=reset?0:list.scrollTop
  const matches=searchDrops({groups:data.groups,items:catalog},{query:query.value,group:source.value})
  for(const [n,[v,label]] of modes.entries()){
   buttons[n].textContent=label+'（'+(v==='all'?matches.length:matches.filter(i=>type(i)===v).length)+'）'
   buttons[n].setAttribute('aria-pressed',String(v===scope))
  }
  const rows=matches.filter(i=>scope==='all'||type(i)===scope)
    .sort((a,b)=>(scope==='unknown'?(price(a)?.time||0)-(price(b)?.time||0):
      (price(b)?.median||0)-(price(a)?.median||0))||a.tw.localeCompare(b.tw,'zh-TW'))
  const checked=catalog.filter(i=>['below','high'].includes(type(i))).length
  const fetched=catalog.filter(i=>price(i)).length
  status.textContent=tr('台服 · ','TW · ')+league+'　'+tr('已查 ','Checked ')+fetched+' / '+catalog.length+'　'+tr('可判價 ','Valued ')+checked+'　'+(scope==='unknown'?
   tr('缺價或樣本不足，保留掉落資訊。','Missing or insufficient samples.'):tr('按掛價中位數排序。','By median asking price.'))
  const slice=rows.slice(0,limit)
  const todo=slice.slice().sort((a,b)=>(price(a)?.time||0)-(price(b)?.time||0)).slice(0,10)
  batch.hidden=!todo.length
  batch.textContent=tr('更新 ','Update ')+todo.length+tr(' 件',' items')
  batch.title=tr('畫面內優先查無價及最舊報價，每次最多十件，限流即停。','Up to ten visible items, oldest first. Stops on throttling.')
  batch.onclick=()=>update(todo)
  list.replaceChildren()
  if(!rows.length)list.append(note(tr('這個篩選還沒有符合的報價，請查看「全部傳奇」或調整條件。','No matches. See All uniques or adjust filters.')))
  for(const i of slice){
   const q=price(i),g=groups.get(i.group),known=type(i)
   const name=node('strong',tr(i.tw,i.en))
   const left=div('cxIdentity',name,note([tr(i.base,i.baseEn),tr(i.en,i.tw),i.min?'Lv. '+i.min+(i.max?'–'+i.max:'+'):''].filter(Boolean).join(' · ')))
   const middle=div('cxOrigin',node('b',i.group==='world'?tr('世界掉落','World drops'):tr(g?.tw,g?.en)))
   if(i.source)middle.append(note(i.source))
   if(i.rate!=null)middle.append(note((i.mode==='pool'?tr('池內估計 ','Pool estimate '):tr('社群估計 ','Estimate '))+i.rate+'%'))
   else if(i.mode==='guarantee')middle.append(note(tr('達成條件後保底','Conditional guarantee')))
   const right=div('cxValue')
   if(q){
    const fx=q.via?.map(k=>({median24:tr('24h 分時中位','24h median'),day:tr('24h 彙總','24h aggregate'),hour:tr('單小時','1h')})[k]).filter(Boolean).join('、')
    right.append(node('b',q.sellers?(known==='candidate'||known==='unknown'?tr('待核 ','Check '):'')+fmt(q.median):q.total===0?tr('無符合掛單','No offers'):tr('缺價','No price'),known==='high'?'cxRate':''),
     note((q.sellers?tr('最低 ','Low ')+fmt(q.low)+' · '+q.sellers+tr(' 人',' sellers'):'')+(q.converted?tr(' · 換算',' · converted'):'')+(q.mixed?tr(' · 混幣未齊',' · incomplete FX'):'')+(q.skipped?tr(' · 排除 ',' · excluded ')+q.skipped:'')),
     note((Date.now()-q.time>86400000?tr('舊報價 ','Older '):'')+when(q.time)))
    if(fx)right.append(note(tr('匯率 · ','FX · ')+fx))
   }else right.append(note(tr('尚未查價','Not checked')))
   const actions=div('cxChecks')
   if(native)actions.append(button(tr('查價','Refresh'),()=>update([i])))
   actions.append(button(tr('交易站 ↗','Trade ↗'),()=>go(publicLink(priceJob(i,league)))))
   right.append(actions)
   list.append(div('cxUnique',left,middle,right))
  }
  if(limit<rows.length)list.append(button(tr('顯示更多','Show more'),()=>{limit+=30;draw(false)}))
  list.scrollTop=scroll
 }
 query.oninput=source.onchange=()=>{limit=20;draw()}
 draw()
}
