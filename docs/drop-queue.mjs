import {dropKey} from './codex-valuables.mjs'
import {manualBusy,waitSeconds,formatWait,backgroundRequest,paceText as tr} from './trade-pace.mjs'
const spacing=10000
export const recentQuote=q=>{
 const age=Date.now()-(q?.checkedAt??q?.time)
 return age>=0&&age<30000
}

// 先離開的視窗只取消自己的等待，最後一個使用者離開才取消共同讀取。
export function mergeQuotes(fetchQuote){
 const active=new Map()
 const request=async (i,league,signal,current,book)=>{
  if(signal.aborted||!current())return null
  const key=JSON.stringify([league,dropKey(i)])
  let entry=active.get(key)
  const listener=()=>!signal.aborted&&current()
  if(!entry){
   entry={controller:new AbortController(),listeners:new Set([listener])}
   active.set(key,entry)
   const live=()=>[...entry.listeners].some(fn=>fn())
   entry.result=Promise.resolve().then(()=>live()?fetchQuote(i,league,entry.controller.signal,live,book):null)
    .finally(()=>{if(active.get(key)===entry)active.delete(key)})
  }else entry.listeners.add(listener)
  const leave=()=>{
   entry.listeners.delete(listener)
   if(!entry.listeners.size&&active.get(key)===entry){active.delete(key);entry.controller.abort()}
  }
  signal.addEventListener('abort',leave,{once:true})
  try{
   const result=await entry.result
   return listener()?result:null
  }finally{signal.removeEventListener('abort',leave);leave()}
 }
 request.has=(i,league)=>active.has(JSON.stringify([league,dropKey(i)]))
 return request
}

// 每個聯盟只保存選取的圖鑑鍵。續查一律由當下的圖鑑重建工作，絕不重播儲存的網址或查詢本文。
export function dropQueue({catalog,league,current,load,save,lookup,fetchQuote,commit,notify}){
 const items=new Map(catalog.map(i=>[dropKey(i),i]))
 let job=null,timer,controller,book,closed=false,inflight=null
 const emit=(text,q)=>notify({text,q,active:!!job,paused:!!job?.paused})
 function store(){
  save(job&&{...job,game:2,realm:'tw',league})
 }
 function later(ms){
  clearTimeout(timer)
  if(!closed&&job&&!job.paused)timer=setTimeout(step,ms)
 }
 function detach(){
  closed=true;clearTimeout(timer);controller?.abort()
 }
 function stop(){
  if(closed)return
  clearTimeout(timer);controller?.abort()
  controller=null;inflight=null;job=null;store();book=null
  emit(tr('已停止圖鑑更新。','Drop update stopped.'))
 }
 function resume(){
  if(!job||!current()||closed)return
  job.paused=false;job.failures=0;store();step()
 }
 function restore(){
  const r=load()
  if(!r||r.game!==2||r.realm!=='tw'||r.league!==league||!Array.isArray(r.keys)||
    !r.keys.length||r.keys.length>11||!Number.isSafeInteger(r.until)||r.until<0||r.until>8.64e15||
    !Number.isInteger(r.count)||r.count<0||!Number.isInteger(r.failures)||r.failures<0)return
  const keys=[...new Set(r.keys)].filter(k=>items.has(k))
  if(!keys.length){save(null);return}
  job={keys,count:r.count,until:r.until,paused:!!r.paused,failures:r.failures,limited:!!r.limited,
   single:r.single===keys[0]?r.single:null}
  if(job.paused)emit(tr('圖鑑更新已暫停，可從上次進度繼續。','Drop update paused. Resume when ready.'))
  else step()
 }
 function start(list,single=false){
  if(closed||!current()||!list.length)return
  const keys=[...new Set(list.map(dropKey))].filter(k=>items.has(k)).slice(0,10)
  if(!keys.length)return
  if(job){
   if(!single||inflight===keys[0]||job.single===keys[0])return
   // 插隊只調整尚未送出的順序，不撤回已送出的交易站請求。
   const k=keys[0]
   if(!job.keys.includes(k)&&job.keys.length>=11)return
   job.keys=[k,...job.keys.filter(x=>x!==k)]
   job.single=k
  }else{
   job={keys,count:0,until:0,paused:false,failures:0,limited:false,single:single?keys[0]:null}
  }
  store()
  if(job.paused)resume()
  else if(!inflight)step()
 }
 function finish(key,q,cached){
  if(!cached)commit(q)
  job.keys=job.keys.filter(k=>k!==key)
  if(job.single===key)job.single=null
  job.count++;job.failures=0;job.limited=false
  if(!cached)job.until=Date.now()+spacing
  const done=job.count
  if(!job.keys.length){job=null;book=null}
  store()
  emit((cached?tr('沿用 30 秒內報價','Recent quote'):tr('已更新','Updated'))+' · '+q.tw+' · '+done,q)
  if(job)later(0)
 }
 async function step(){
  clearTimeout(timer)
  if(closed||!job||job.paused||inflight)return
  if(!current()){detach();return}
  const k=job.keys[0],i=items.get(k),q=lookup(k)
  if(recentQuote(q)){finish(k,q,true);return}
  const prefix=tr('圖鑑 ','Drops ')+(job.count+1)+' / '+(job.count+job.keys.length)+' · '+tr(i.tw,i.en)
  const wait=Math.max(waitSeconds(i.tag?'exchange':'search',job.single!==k),Math.ceil((job.until-Date.now())/1000))
  if(wait>0&&job.until<Date.now()+wait*1000-1000){
   // 原生層可能在計時中延長冷卻，重開時沿用已知的較晚截止。
   job.until=Date.now()+wait*1000
   store()
  }
  if(wait>0){
   emit(prefix+(job.limited?tr(' · 交易站限流 · ',' · Rate limited · '):' · ')+formatWait(wait))
   const remaining=job.until-Date.now()
   later(remaining>0?Math.min(1000,remaining):1000)
   return
  }
  if(manualBusy()){
   emit(prefix+tr(' · 等待手動查價完成',' · Waiting for manual lookup'))
   later(400);return
  }
  const c=controller=new AbortController()
  const live=()=>!closed&&!c.signal.aborted&&current()
  inflight=k
  // 程式在回覆前結束時，重開也先等滿一次間隔。
  job.until=Date.now()+spacing;job.limited=false;store()
  emit(prefix+tr(' · 查價中',' · Checking'))
  try{
   const result=await backgroundRequest(()=>fetchQuote(i,league,c.signal,live,book))
   if(!live())return
   if(!result)throw Error(tr('查價已中斷。','Lookup interrupted.'))
   book=result.book
   finish(k,result.q,false)
  }catch(e){
   if(!live())return
   const retry=Number.isFinite(e.retry)&&e.retry>0
   if(retry){
    job.until=Date.now()+Math.ceil(e.retry)*1000
    job.limited=true;job.failures++
   }
   if(retry&&job.failures<=3){
    store();later(0)
   }else{
    job.paused=true;store()
    emit(prefix+' · '+e.message+tr(' 已暫停，保留進度。',' Paused. Progress saved.'))
   }
  }finally{
   if(controller===c){inflight=null;controller=null}
  }
 }
 return {start,stop,detach,restore,resume}
}
