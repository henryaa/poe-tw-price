// 《天工》僅由使用者主動更新。成交表及掛單沿用現有台服 Windows 橋接，
// 每批回傳全新結果。沒有可靠報價時 price=null，介面可另填 Ex 單價。
import {international,realmKey} from './realm.mjs'
import {exchangeBook,exchangeNote,exchangeQuote} from './exchange.mjs'
import {listingQuote,priced,quoteJob} from './market-tools.mjs'

// 交易代碼始終以當前台服詞庫為準，別名只用來找到正式名稱。
const aliases=new Map([
  ['高級崇高石','高階崇高石'],['高級混沌石','高階混沌石'],['高級增幅石','高階增幅石'],
  ['高級富豪石','高階富豪石'],['高級蛻變石','高階蛻變石'],['剝離石','無效石'],
  ['催化崇高預兆','催化喜悅之兆'],['深淵迴響預兆','深淵迴響之兆'],
  ...['左旋','右旋'].flatMap(s=>[
    [s+'崇高預兆',s+'提升之兆'],[s+'結晶預兆',s+'結晶之兆'],
    [s+'剝離預兆',s+'廢止之兆'],[s+'抹除之兆',s+'抺除之兆']
  ])
])
const clock=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',
  hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).format(t)
const positive=n=>Number.isFinite(n)&&n>0
const invalid='市場、聯盟或版本已變更，請重新取價。'
const unknown=source=>({price:null,source})
const field=id=>globalThis.document?.getElementById(id)

// app.mjs 已將 8 億段導入 MarketPanel，借用頂端的獨立序號，不打擾主查詢及追價。
// Windows 的掛單回覆不附聯盟，須依請求 ID、送出及接收時的市場快照三者核對。
let serial=890000000
// 同一個 WebView 重新載入後，舊的非同步回覆仍可能送到新頁面。
function nextId(){
 try{
  const last=Number(sessionStorage.getItem('xingheng.price.serial'))
  if(Number.isSafeInteger(last)&&last>=serial&&last<900000000)serial=last
 }catch{}
 serial=serial>=899999999?890000001:serial+1
 try{sessionStorage.setItem('xingheng.price.serial',String(serial))}catch{}
 return serial
}
export function ask(bridge,league,params,signal){
  return new Promise((resolve,reject)=>{
    const id=nextId()
    const type=params.action==='exchangeValue'?'exchangeValue':'result'
    function done(error,msg){
      clearTimeout(timer)
      bridge.removeEventListener('message',receive)
      signal?.removeEventListener('abort',cancel)
      if(error)reject(error instanceof Error?error:Error(error))
      else resolve(msg)
    }
    function cancel(){done('已停止取價。')}
    function receive({data:m}){
      if(m?.id!==id||m.type!==type)return
      if(m.error||m.retry){
        const reason=typeof m.error==='string'?m.error:'台服暫時無法提供報價。'
        const error=Error(reason+(m.retry>0?' 請等 '+m.retry+' 秒再試。':''))
        if(Number.isFinite(m.retry)&&m.retry>0&&m.retry<=2147483647&&!/\b(?:400|401|403|404|503)\b/.test(reason))error.retry=m.retry
        else if(/\b429\b/.test(reason))error.retry=60
        return done(error)
      }
      if((type==='exchangeValue'||m.league!=null)&&m.league!==league)return done('聯盟回覆不符，已停止。')
      if(m.game!=null&&m.game!==2||m.realm!=null&&m.realm!=='tw')return done(invalid)
      done(null,m)
    }
    const timer=setTimeout(()=>done('取價逾時，請稍後重試。'),26000)
    if(signal?.aborted)return cancel()
    bridge.addEventListener('message',receive)
    signal?.addEventListener('abort',cancel,{once:true})
    try{bridge.postMessage(JSON.stringify({...params,id,game:2,league}))}
    catch{done('無法連線至星衡桌面版。')}
  })
}
function delay(ms,signal){
  return new Promise(resolve=>{
    const timer=setTimeout(finish,ms)
    function finish(){
      clearTimeout(timer)
      signal?.removeEventListener('abort',finish)
      resolve()
    }
    signal?.addEventListener('abort',finish,{once:true})
  })
}

export function valid(ctx,league,market){
  if(international||ctx.game!==2||ctx.market!==market||market?.game!==2||!market.db||
    market.global||market.db.trade?.international||ctx.db!==market.db||
    [ctx.realm,market.realm].some(r=>r!=null&&r!=='tw'))return false
  if(typeof league!=='string'||!league||league!==ctx.league||league!==league.trim()||
    league.length>60||/^[.]+$|[/\\?#\x00-\x1f]/.test(league))return false
  try{
    const realm=globalThis.localStorage?.getItem(realmKey)
    if(realm!=null&&realm!=='tw')return false
  }catch{return false}
  const current=field('league')?.value
  return (!field('realm')||field('realm').value==='tw')&&field('poe2')?.getAttribute('aria-pressed')!=='false'&&
    (current==null||(current==='*'?field('custom')?.value.trim():current)===league)
}

function dealFor(book,tag){
  const found=priced(book,tag,1,'exalted')
  if(!found||!positive(found.amount))return
  const day=found.deal.unit==='divine'?exchangeQuote(book,'divine'):null
  const via=day?' · 折算 1 D = '+day.price+' Ex（'+exchangeNote(day)+'）':''
  return {price:found.amount,source:'編年史成交 · '+exchangeNote(found.deal)+via}
}

/**
 * context 取 MarketPanel 的 this.context。可另傳 context.signal 供關窗時取消。
 * 僅傳尚未手填的材料名，按原名稱回傳每顆 Ex 單價。無持久快取、不讀取玩家資料。
 */
export async function fetchForgePrices(context,names,onProgress){
  const {market,league,db,signal,prefs}=context
  const list=[...new Set(names)].filter(name=>typeof name==='string')
  const result=Object.fromEntries(list.map(name=>[name,unknown('未取價')]))
  const failAll=reason=>Object.fromEntries(list.map(name=>[name,unknown(reason)]))
  const current=()=>valid(context,league,market)
  if(!current())return failAll(invalid)
  if(signal?.aborted)return failAll('已停止取價。')
  const bridge=globalThis.location?.host==='xingheng.local'&&globalThis.window?.chrome?.webview
  const queue=new Map()
  const stamp='台服 · '+league+' · '
  for(const original of list){
    const key=original.trim()
    const name=db.names.has(key)?key:aliases.get(key)||key
    const item=db.names.get(name),tag=item?.[1]
    if(item?.[0]!=='交換'||tag==='sep'||!(/^[a-z0-9][a-z0-9_-]{0,109}$/.test(tag||''))||db.currencies.get(tag)!==name){
      result[original]=unknown('無對應的台服交換代碼，請手填。')
    }else if(tag==='exalted'){
      result[original]={price:1,source:stamp+'基準幣 1 Ex'}
    }else if(!bridge){
      result[original]=unknown('網頁版請手填 Ex 單價。')
    }else{
      if(!queue.has(tag))queue.set(tag,{name,tag,keys:[]})
      queue.get(tag).keys.push(original)
    }
  }
  if(!queue.size)return result
  const store=(item,value)=>{
    for(const key of item.keys)result[key]={price:value.price,source:stamp+item.name+' · '+value.source}
    queue.delete(item.tag)
  }
  const check=()=>{
    if(signal?.aborted)throw Error('已停止取價。')
    if(!current())throw Error(invalid)
  }
  try{
    onProgress?.(stamp+'讀取材料成交資料…')
    check()
    const msg=await ask(bridge,league,{action:'exchangeValue',includeChance:queue.has('chance'),
      ...(queue.size===1?{currencyTag:queue.keys().next().value}:{})},signal)
    check()
    const book=exchangeBook(msg)
    for(const item of queue.values()){
      const quote=dealFor(book,item.tag)
      if(quote)store(item,quote)
    }
    if(context.snapshotOnly){
      for(const item of queue.values())store(item,unknown('成交表缺價，可在材料頁補價。'))
      return result
    }
    // 無成交資料的聯盟只查本聯盟 Ex 掛單。交易站失敗或限流即停止，不佯報零筆。
    const total=queue.size
    for(const item of queue.values()){
      if(queue.size<total)await delay(4600+1000*(Number(prefs?.buffer)||0),signal)
      check()
      onProgress?.(stamp+'查詢掛單 '+(total-queue.size+1)+'/'+total+' · '+item.name)
      check()
      const job=quoteJob(item,db,league,'exalted')
      const reply=await ask(bridge,league,{action:'price',op:job.op,body:JSON.stringify(job.body),sampleOnly:true},signal)
      check()
      if(!Array.isArray(reply.rows))throw Error('交易站回覆不完整。')
      const rows=reply.rows.filter(r=>r?.currency==='exalted'&&Number.isSafeInteger(r.seller)&&r.seller>=0&&
        positive(r.amount)&&positive(r.units)&&(r.stock==null||positive(r.stock)))
      const quote=listingQuote(rows,'exalted')
      store(item,quote&&positive(quote.price)?{
        price:quote.price,source:'台服交易站掛單 · '+clock(Date.now())+' 查詢 · '+quote.count+' 位賣家最低單價中位數'+
          (quote.count<3?' · 樣本少':'')
      }:unknown('無可用 Ex 掛單，請手填。'))
    }
  }catch(e){
    for(const item of queue.values())store(item,unknown(e.message||'取價失敗，請手填。'))
  }
  if(!current())return failAll(invalid)
  return signal?.aborted?failAll('已停止取價。'):result
}

// 同一搜尋每次取最多 10 個結果 ID，整批保留首次成交表，同一裝備不使用帳號作為識別。
export function listingPage(reply,previous=null){
 const start=previous?.offset??0
 const offset=reply.sample??reply.rows?.length,remaining=reply.remaining??0
 const total=reply.total??offset,ticket=reply.ticket||''
 if(!Array.isArray(reply.rows)||reply.rows.length>10||
    ![total,offset,remaining].every(n=>Number.isSafeInteger(n)&&n>=0)||
    (reply.start??0)!==start||offset<start+reply.rows.length||offset-start>10||
    offset+remaining>100||total<offset+remaining||
    (previous&&(offset<=start||total!==previous.total||offset+remaining!==start+previous.remaining))||
    (remaining&&(!/^[a-f0-9]{32}$/i.test(ticket)||!offset||previous&&ticket!==previous.ticket)))
    throw Error('分頁資料不一致，請重新搜尋。')
 const page=(previous?.page??0)+1
 const rows=reply.rows.map(({amount,units,currency,indexed,item,seller})=>({
  amount,units,currency,indexed,item,page,seller:Number.isSafeInteger(seller)&&seller>=0?seller:null
 }))
 return {rows:[...(previous?.rows||[]),...rows],total,offset,remaining,ticket:remaining?ticket:'',page,updated:Date.now()}
}
export async function fetchForgePage(context,batch){
 const {market,league,signal}=context
 const bridge=globalThis.location?.host==='xingheng.local'&&globalThis.window?.chrome?.webview
 const check=()=>{
  if(signal?.aborted)throw Error('已停止查詢。')
  if(!bridge||!valid(context,league,market)||batch?.league!==league||batch.sample||
   !(batch.remaining>0)||!batch.ticket||!(batch.offset>0))throw Error(invalid)
 }
 check()
 const reply=await ask(bridge,league,{action:'more',scout:true,ticket:batch.ticket,offset:batch.offset},signal)
 check()
 if(reply.league!==league)throw Error(invalid)
 return {...batch,...listingPage(reply,batch)}
}
export async function fetchForgeListings(context,job,names=[]){
 const {market,league,db,signal}=context
 const bridge=globalThis.location?.host==='xingheng.local'&&globalThis.window?.chrome?.webview
 const check=()=>{
  if(signal?.aborted)throw Error('已停止查詢。')
  if(!bridge||!valid(context,league,market)||job?.league!==league||job?.game!==2||job?.op!=='search'||
    !job.body?.query?.type||job.body.query.filters?.type_filters?.filters?.rarity?.option!=='rare')throw Error(invalid)
 }
 check()
 const book=exchangeBook(await ask(bridge,league,{action:'exchangeValue'},signal))
 check()
 const reply=await ask(bridge,league,{action:'price',op:'search',body:JSON.stringify(job.body),sampleOnly:true,scout:true},signal)
 check()
 if(!Array.isArray(reply.rows))throw Error('交易站沒有回傳有效的裝備清單。')
 const prices={}
 for(const name of new Set(names)){
  const item=db.names.get(name)||db.names.get(aliases.get(name))
  if(item?.[0]!=='交換'||item[1]==='exalted')continue
  const quote=dealFor(book,item[1])
  if(quote)prices[name]={...quote,source:'台服 · '+league+' · '+quote.source}
 }
 return {...listingPage(reply),book,prices,time:Date.now(),league}
}
