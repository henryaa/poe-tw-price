export const paceText=(tw,en)=>globalThis.document?.documentElement?.lang==='en'?en:tw

// 原生層負責判斷能否送出，畫面僅依截止時間排程。短暫的忙碌不當作全站限流。
const limits={globalUntil:0,searchUntil:0,exchangeUntil:0,backgroundUntil:0}
const pending=new Map()
let backgroundRequests=0
// 已送出的圖鑑請求不能撤回。手動查價只等這一筆結束，後續圖鑑工作則等待手動查價。
export async function backgroundRequest(run){
 backgroundRequests++
 try{return await run()}finally{backgroundRequests--}
}
let manual=()=>false,quietUntil=0
export function manualActivity(check){manual=check}
export function sentTrade(m){
 if(!['price','more'].includes(m.action))return
 const now=Date.now()
 pending.set(m.id,{op:m.op||'search',expires:now+30000})
 quietUntil=now+1200
}
export function noteTrade(m){
 if(m.type==='tradeLimit'){
  for(const key of Object.keys(limits)){
   const t=m[key]
   if(Number.isSafeInteger(t)&&t>=0&&t<8.64e15)limits[key]=Math.max(limits[key],t)
  }
  return
 }
 if(m.type!=='result')return
 const previous=pending.get(m.id)
 if(previous){pending.delete(m.id);quietUntil=Date.now()+1000}
 if(/\b(?:400|401|403|404|503)\b/.test(m.error))return
 const limited=/\b429\b/.test(m.error)||m.status===429
 const retry=Number.isFinite(m.retry)&&m.retry>0&&m.retry<=2147483647?m.retry:limited?60:0
 if(!retry||(!previous&&!limited))return
 const key=limited?'globalUntil':previous?.op==='exchange'?'exchangeUntil':'searchUntil'
 limits[key]=Math.max(limits[key],Date.now()+retry*1000)
}
export function waitSeconds(op='search',background=false){
 const t=op==='exchange'?limits.exchangeUntil:limits.searchUntil
 const until=Math.max(t,limits.globalUntil,background?limits.backgroundUntil:0)
 return Math.max(!background&&backgroundRequests?1:0,Math.ceil((until-Date.now())/1000))
}
export function manualBusy(){
 const now=Date.now()
 for(const [id,p] of pending)if(p.expires<=now)pending.delete(id)
 return !!(pending.size||quietUntil>now||manual())
}
export function formatWait(seconds){
 const n=Math.max(0,Math.ceil(seconds)),pad=x=>String(x).padStart(2,'0')
 const text=(n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60)
 const date=new Date(Date.now()+n*1000)
 const at=(date.toDateString()===new Date().toDateString()?'':(date.getMonth()+1)+'/'+date.getDate()+' ')+pad(date.getHours())+':'+pad(date.getMinutes())+':'+pad(date.getSeconds())
 return paceText('剩餘 '+text+' · 預計 '+at+' 恢復',text+' remaining · resumes at '+at)
}
