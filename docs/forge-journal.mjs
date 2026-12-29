// 盈虧只記玩家確認的實戰。和 forge.2.weights.*、正式 ledger 完全分開。
// 首手的分母是確認記錄的次數。整件多詞只比較「新增任一缺詞」，清位只計費。
// 不存剪貼簿原文、賣家或角色名稱，也不從現價回填過去的實付。
import {node,labeled} from './ui.mjs'
import {international} from './realm.mjs'
import {fits} from './forge-engine.mjs'
import {div,row,grid,txt,small,head,btn,fmt,ex,pct,tag,input,choice,details,metric} from './forge-controls.mjs'

const kinds={single:'指定單詞',multi:'任一缺詞',expense:'只記費用'}
const validCost=x=>Number.isFinite(x)&&x>=0&&x<=1e12
const probability=p=>Number.isFinite(p)&&p>=0&&p<=1
const active=(s,item)=>s.base===item.base&&s.level===item.level
const brief=g=>({id:g.id,group:g.group,side:g.side,tier:g.tier,essence:g.essence,
 mode:g.mode,mark:g.mark,season:g.season,veiled:g.veiled,text:g.text||g.label||g.group})
const keyOf=m=>[m.id,m.side,m.group,m.tier,m.essence||'',!!m.veiled,!!m.desecrated,!!m.fracture].join('|')
const signatures=mods=>mods.map(keyOf).sort()
const time=t=>new Date(t).toLocaleString('zh-TW',{hour12:false})
const title=t=>t.base+' · 物等 '+t.level
const targets=t=>t.kind==='expense'?'清位或準備手，不計入命中率':t.goals.map(g=>tag(g)+' '+g.text).join('、')
const success=t=>t.kind==='expense'?'只記費用':t.hit?'命中':'失誤'
const estimate=t=>t.estimate===null?'首手價格待補':'首手預估 '+ex(t.estimate)
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const successRate=x=>x.n?x.hits/x.n:null
const expected=x=>x.n?x.expected/x.n:null
function ensure(ok,why){if(!ok)throw Error(why)}
function available(f,league){
 return !international&&!!league&&f.context?.league===league&&f.context.game===2&&
  (!f.state||f.state().league===league&&f.state().game===2)&&
  !f.trail?.length&&!f.scoutTrial&&!f.s?.forecastSample&&!f.s?.preview&&!f.s?.sample
}
function ready(f){
 return !f.changedText&&!f.s.unknown?.length&&!f.s.block&&!f.busy&&!f.forecastBusy
}

// 固定當時預測，避免貼裝後 resetForecast 把理論欄位換成下一手。
export function journalTicket(f,r){
 const s=f.s
 if(!r||!ready(f)||!r.label||r.steps===0||!s?.mods||!s.goals?.length||!s.base||
    !Number.isInteger(s.level)||!available(f,f.context?.league))return null
 const outstanding=s.goals.filter(g=>!s.mods.some(m=>fits(m,g)))
 if(!outstanding.length)return null
 const index=f.prediction?.target??f.prediction?.options?.target
 const chosen=Number.isInteger(index)&&index>=0?s.goals[index]:null
 if(index!=null&&index>=0&&(!chosen||!outstanding.includes(chosen)))return null
 const single=r.single??(!!chosen||outstanding.length===1)
 const goal=chosen||(outstanding.length===1?outstanding[0]:null)
 if(single&&!goal)return null
 // 單獨無效石不算一次補詞；「光明 → 無效 → 崇高」則為完整的首手組合。
 const clear=!!r.needs?.['無效石']&&!Object.keys(r.needs).some(n=>n!=='無效石'&&!n.endsWith('之兆'))
 const kind=clear||!probability(r.firstP)||r.firstP===0?'expense':single?'single':'multi'
 return {base:s.base,level:s.level,label:r.label,kind,goals:kind==='expense'?[]:(single?[goal]:outstanding).map(brief),
  p:kind==='expense'?null:r.firstP,estimate:validCost(r.firstCost)?r.firstCost:null,
  weights:String(f.data?.weightVersion||'未標示'),before:signatures(s.mods),
  protected:signatures(s.mods.filter(m=>m.lock||m.fracture||s.goals.some(g=>fits(m,g))))}
}

// 僅提示差異，不會因貼裝、切換頁面或回讀存檔自動入帳。
export function journalComparison(ticket,s){
 if(!ticket||ticket.kind==='expense'||!active(s,ticket)||s.block||s.unknown?.length||!Array.isArray(s.mods))return null
 const now=signatures(s.mods)
 if(same(now,ticket.before)||ticket.protected.some(k=>!now.includes(k)))return null
 // 僅對照一次加詞或移除再加詞可解釋的變化。
 if(now.filter(k=>!ticket.before.includes(k)).length!==1||ticket.before.filter(k=>!now.includes(k)).length>1)return null
 return ticket.goals.some(g=>s.mods.some(m=>fits(m,g)))
}

function bucket(){return {n:0,hits:0,expected:0,paid:0}}
function record(b,r){
 b.n++;b.hits+=Number(r.hit);b.expected+=r.p;b.paid+=r.paid
}
export function journalStats(entries){
 const report={single:bucket(),multi:bucket(),expense:0,hands:0,handPaid:0,
  sold:0,closed:0,paid:0,revenue:0,soldCost:0,profit:0,openPaid:0,openCount:0,open:null,groups:[]}
 const groups=new Map()
 for(const e of entries){
  if(e.type==='close'){
   report.closed++;report.paid+=e.paid
   if(e.sale!==null){report.sold++;report.revenue+=e.sale;report.soldCost+=e.paid}
   report.open=null;report.openCount=0;report.openPaid=0
   continue
  }
  report.hands++;report.handPaid+=e.paid
  report.open=e;report.openCount++;report.openPaid+=e.paid
  if(e.kind==='expense'){report.expense++;continue}
  record(report[e.kind],e)
  const id=JSON.stringify([e.kind,e.base,e.level,e.label,e.weights,signatures(e.goals)])
  if(!groups.has(id))groups.set(id,{...bucket(),entry:e})
  record(groups.get(id),e)
 }
 report.groups=Array.from(groups.values()).reverse()
 report.profit=report.revenue-report.soldCost
 return report
}

function isTicket(t){
 return !!t&&typeof t.label==='string'&&!!t.label&&typeof t.base==='string'&&!!t.base&&
  Number.isInteger(t.level)&&t.level>=1&&t.level<=100&&Object.hasOwn(kinds,t.kind)&&
  Array.isArray(t.goals)&&t.goals.every(g=>g&&typeof g.group==='string'&&['P','S'].includes(g.side))&&
  (t.kind==='expense'?t.p===null&&t.goals.length===0:probability(t.p)&&t.p>0&&
    (t.kind==='single'?t.goals.length===1:t.goals.length>1))&&
  (t.estimate===null||validCost(t.estimate))
}
const isPending=t=>isTicket(t)&&Array.isArray(t.before)&&Array.isArray(t.protected)&&
 t.before.every(k=>typeof k==='string')&&t.protected.every(k=>typeof k==='string')
function validDoc(data,league){
 return data?.version===1&&data.league===league&&Number.isSafeInteger(data.rev)&&data.rev>=0&&
  (data.pending===null||isPending(data.pending))&&Array.isArray(data.entries)&&data.entries.every(e=>
   e&&Number.isFinite(e.time)&&validCost(e.paid)&&(e.type==='shot'?isPending(e)&&
   (e.kind==='expense'?e.hit===null:typeof e.hit==='boolean'):e.type==='close'&&typeof e.base==='string'&&
    Number.isInteger(e.level)&&(e.sale===null||validCost(e.sale))))
}
export function journalLoad(league,storage=localStorage){
 ensure(typeof league==='string'&&league.trim(),'無法確認台服聯盟。')
 const key='xingheng.tw.forge.journal.v1.'+league
 const raw=storage.getItem(key)
 let data
 try{data=raw===null?{version:1,league,rev:0,entries:[],pending:null}:JSON.parse(raw)}catch{}
 ensure(validDoc(data,league),'紀錄格式異常，已保留原資料並停止寫入。')
 return data
}
// 同一時間僅開立一個實作批次，結案後另開。使用版本號攔截舊畫面重複送出。
export function journalCommit(snapshot,command,storage=localStorage){
 const {league}=snapshot
 const doc=journalLoad(league,storage)
 ensure(doc.rev===snapshot.rev&&same(doc,snapshot),'紀錄已變更，請重新開啟此頁。')
 const stats=journalStats(doc.entries)
 const {type,paid,sale}=command
 if(type==='arm'){
  const ticket=command.ticket
  ensure(!doc.pending&&isPending(ticket),'請先完成或取消上一手。')
  ensure(!stats.open||active(ticket,stats.open),'請先結案前一件裝備。')
  doc.pending=ticket
 }else if(type==='cancel'){
  ensure(doc.pending,'沒有待核對的首手。')
  doc.pending=null
 }else if(type==='shot'){
  const t=doc.pending
  ensure(t&&validCost(paid),'請填入本手實付，免費請填 0。')
  ensure(t.kind==='expense'?command.hit===null:typeof command.hit==='boolean','請確認實際結果。')
  doc.entries.push({...t,type,paid,hit:command.hit,time:Date.now()})
  doc.pending=null
 }else if(type==='close'){
  ensure(!doc.pending,'請先完成或取消待核對的首手。')
  const item=stats.open||command.item
  ensure(item?.base&&Number.isInteger(item.level)&&validCost(paid)&&(sale===null||validCost(sale)),'請核對結案總實付及售價。')
  ensure(paid+1e-8>=stats.openPaid,'總實付不可低於本件已記首手費用。')
  doc.entries.push({type,base:item.base,level:item.level,paid,sale,time:Date.now()})
 }else if(type==='undo'){
  ensure(!doc.pending&&doc.entries.length,'請先取消待核對首手，或確認有可復原的紀錄。')
  const last=doc.entries.pop()
  if(last.type==='shot'){
   const {type,paid,hit,time,...pending}=last
   doc.pending=pending
  }
 }else throw Error('不支援的紀錄操作。')
 doc.rev++
 ensure(validDoc(doc,league),'資料未通過核對，未寫入。')
 const key='xingheng.tw.forge.journal.v1.'+league
 const payload=JSON.stringify(doc)
 storage.setItem(key,payload)
 ensure(storage.getItem(key)===payload,'無法確認本機儲存結果，請重新開啟。')
 return doc
}

const moneyInput=label=>{
 const el=input(label)
 el.type='number';el.inputMode='decimal';el.min='0';el.max='1000000000000';el.step='any'
 el.placeholder='輸入實付';el.autocomplete='off'
 return el
}
const signed=n=>(n>0?'+':'')+ex(n)
const probabilityText=p=>p>0&&p<0.00001?(p*100).toPrecision(3)+'%':pct(p)
function performance(title,b){
 const mean=expected(b)
 return div('fgOrigin',txt(title+' · '+b.hits+' / '+b.n+' 手命中'),
  grid(metric('實際命中率',pct(successRate(b))),metric('理論平均',probabilityText(mean)),
   metric('預期命中數',fmt(b.expected))),
  small('合計實付 '+ex(b.paid)+'，每手平均 '+ex(b.paid/b.n)+'。'))
}
function summary(doc,stats){
 const box=details('聯盟統計 · '+stats.hands+' 手，已售 '+stats.sold+' 件')
 if(stats.single.n)box.append(performance(kinds.single,stats.single))
 if(stats.multi.n)box.append(performance(kinds.multi,stats.multi))
 box.append(small('理論平均採每手登記時的機率等權平均。清位與準備手 '+stats.expense+' 次只計費。個人樣本可能偏少，不能據以推定遊戲權重。'))
 if(stats.groups.length){
  const groupBox=details('按首手、起點與目標分組')
  for(const b of stats.groups){
   const t=b.entry
   groupBox.append(div('fgLine',txt(title(t)+' · '+t.label),small(targets(t)+' · CoE '+t.weights),
    small('命中 '+b.hits+'/'+b.n+'，實際 '+pct(successRate(b))+'，理論 '+probabilityText(expected(b))+'，首手實付 '+ex(b.paid))))
  }
  box.append(groupBox)
 }
 box.append(grid(metric('已售實付',ex(stats.soldCost)),metric('實收',ex(stats.revenue)),
  metric('已售淨利',signed(stats.profit))),
  small('已結案 '+stats.closed+' 件，總實付 '+ex(stats.paid)+'。未售 '+(stats.closed-stats.sold)+' 件不計盈虧。已售回報率 '+
    (stats.soldCost?pct(stats.profit/stats.soldCost):'—')+'。'),
  small('所有實戰首手共 '+ex(stats.handPaid)+'，已結案件的首手包含在總實付內，不重複累加。'))
 const log=details('歷次紀錄 · 最新在前'),more=btn('再看 20 筆',render)
 let end=doc.entries.length
 function render(){
  more.remove()
  for(let from=Math.max(0,end-20);end>from;){
   const e=doc.entries[--end]
   const info=e.type==='shot'?e.label+' · '+success(e)+' · '+ex(e.paid):
    '結案 · 實付 '+ex(e.paid)+(e.sale==null?' · 未售':' · 實收 '+ex(e.sale)+' · 淨利 '+signed(e.sale-e.paid))
   log.append(div('fgOrigin',small(time(e.time)+' · '+title(e)),txt(info),
    ...(e.type==='shot'?[small(targets(e)+(e.p==null?'':' · 理論 '+probabilityText(e.p)))]:[])))
  }
  if(end)log.append(more)
 }
 render()
 box.append(log)
 return box
}

export function journalPanel(f,host,r){
 const league=f.context?.league
 if(!available(f,league)){
  host.append(div('fgOrigin',head('盈虧 · 實戰紀錄'),small('僅供台服實戰使用。預演或歷史範例不讀寫實戰紀錄。')))
  return
 }
 const wrap=div('fgBill fgJournal'),body=div('fgRows'),notice=txt('')
 notice.setAttribute('role','status')
 wrap.append(row(head('盈虧 · 實戰紀錄'),small('台服 · '+league)),body,notice)
 host.append(wrap)
 const flash=(message,error=false)=>{
  notice.className=error?'fgWarn':'fgHit'
  notice.textContent=message
  notice.hidden=!message
 }
 const showError=e=>flash(e instanceof Error&&e.name==='Error'?e.message:'無法存取本機紀錄，請檢查儲存空間與權限。',true)
 function draw(message=''){
  body.replaceChildren()
  flash(message)
  let doc
  try{doc=journalLoad(league)}catch(e){showError(e);return}
  const stats=journalStats(doc.entries),pending=doc.pending
  const ticket=journalTicket(f,r)
  const item=stats.open||f.s
  const commit=(command,message)=>{
   try{
    ensure(available(f,league)&&body.isConnected,'聯盟、預演狀態或頁面已變更，請重新核對。')
    if(command.type==='arm'){
     ensure(same(ticket,journalTicket(f,r)),'操作已變更，請重新預測。')
    }
    if(command.type==='shot')ensure(ready(f)&&active(f.s,pending),'請先回到登記的底材及物等，並核對實物。')
    journalCommit(doc,command)
    draw(message)
   }catch(e){showError(e)}
  }
  function ask(panel,command,info,message){
   const prompt=div('fgOrigin',txt(info,'fgWarn'),row(
    btn('確認'+({shot:'記錄',close:'結案',undo:'復原',cancel:'取消登記'})[command.type],()=>commit(command,message),true),
    btn('返回修改',()=>prompt.remove())))
   body.querySelector('.fgJournalConfirm')?.remove()
   prompt.classList.add('fgJournalConfirm')
   panel.append(prompt)
   prompt.scrollIntoView({block:'nearest'})
  }
  body.oninput=()=>body.querySelector('.fgJournalConfirm')?.remove()
  if(pending){
   const panel=div('fgRows',txt('待核對 · '+title(pending)+' · '+pending.label),
    small(targets(pending)+(pending.p==null?'':' · 首手理論 '+probabilityText(pending.p))+' · '+estimate(pending)))
   if(ready(f)&&active(f.s,pending)){
    const suggested=journalComparison(pending,f.s)
    const paid=moneyInput('本手實付 Ex')
    let outcome=null
    const controls=grid(labeled('本手實付 Ex',paid))
    if(pending.kind!=='expense'){
     controls.append(choice('實際結果',{'':'請選擇',hit:'命中',miss:'失誤'},'',v=>{outcome=v===''?null:v==='hit'}))
     panel.append(small(suggested==null?'請核對實物後手動選擇，不會自動記帳。':
       '目前詞綴對照顯示「'+(suggested?'命中':'失誤')+'」。請確認是同一件裝備且只做了這一手。'))
    }
    panel.append(controls,btn('核對本手',()=>{
     const n=paid.valueAsNumber
     if(!validCost(n))return flash('請輸入非負的實付金額，免費請填 0。',true)
     if(pending.kind!=='expense'&&outcome==null)return flash('請先選擇實際結果。',true)
     const note=suggested!=null&&suggested!==outcome?'與目前詞綴對照不符，請再次確認。':''
     ask(panel,{type:'shot',paid:n,hit:outcome},note+'確認已在遊戲完成「'+pending.label+'」 · '+
      success({...pending,hit:outcome})+' · 實付 '+ex(n)+'？','已記錄實戰首手，未變更材料帳本。')
    },true))
   }else panel.append(txt('目前裝備未核對或底材、物等不符。請返回原件再記錄。','fgWarn'))
   panel.append(row(btn('取消本手登記',()=>ask(panel,{type:'cancel'},'取消待核對操作？已記錄的實戰不變。','已取消待核對操作。'))))
   body.append(panel)
  }else if(ticket&&(!stats.open||active(f.s,stats.open))){
   body.append(row(txt(ticket.label+' · '+kinds[ticket.kind]),btn('登記本手',()=>commit({type:'arm',ticket},
    '已保存首手。操作後可貼回實物，再回此頁確認結果與實付。'),true)),
    small(targets(ticket)+(ticket.p==null?'':' · 首手理論 '+probabilityText(ticket.p))+' · '+estimate(ticket)))
  }else body.append(small(stats.open&&!active(f.s,stats.open)?'上一件 '+title(stats.open)+' 尚未結案。':'選好預測路線再登記本手，也可以直接記錄結案。'))
  body.append(small('每次只追蹤一件。即使底材相同，換件前也請先結案。紀錄只存本機，不影響材料帳本。'))
  if(!pending){
   const close=details('記錄結案 · '+title(item))
   close.append(small('本件已記 '+stats.openCount+' 手，共 '+ex(stats.openPaid)+'。總實付包含底材、這些首手、補救和其他成本。未出售請將實收留空。'))
   const total=moneyInput('結案總實付 Ex'),sale=moneyInput('售出實收 Ex')
   sale.placeholder='未售留空'
   close.append(grid(labeled('結案總實付 Ex',total),labeled('售出實收 Ex',sale)),btn('核對結案',()=>{
    const paid=total.valueAsNumber,sold=sale.value===''&&!sale.validity.badInput?null:sale.valueAsNumber
    if(!validCost(paid)||sold!==null&&!validCost(sold))return flash('請核對金額。總實付必填，實收可留空。',true)
    if(paid+1e-8<stats.openPaid)return flash('請把本件已登記的首手費用也算入總實付。',true)
    ask(close,{type:'close',item,paid,sale:sold},title(item)+' · 總實付 '+ex(paid)+
     (sold===null?' · 未售，不計盈虧。':' · 實收 '+ex(sold)+' · 淨利 '+signed(sold)),'已結案，下一手另起一件。')
   }))
   body.append(close)
  }
  if(doc.entries.length){
   body.append(summary(doc,stats))
   if(!pending){
    const last=doc.entries.at(-1)
    body.append(row(small('最近 '+time(last.time)+' · '+title(last)),btn('復原上一筆',()=>ask(body,{type:'undo'},
     '復原「'+(last.type==='shot'?last.label+' · '+success(last):'結案')+'」實付 '+ex(last.paid)+'？',
     last.type==='shot'?'首手已退回待核對，可修正或取消。':'已復原結案。'))))
   }
  }
 }
 draw()
}
