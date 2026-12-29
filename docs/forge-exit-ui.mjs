import {native,check} from './ui.mjs'
import {btn,div,row,head,small,txt,metric,grid,fmt,ex,pct,choice,num,details,tag,strength} from './forge-controls.mjs'
import {saleQuery,saleQuote,coreReference} from './forge-sale.mjs'
import {fetchForgeListings,fetchForgePage} from './forge-prices.mjs'
import {keyFor,value,missedItem} from './forge-balance.mjs'
import {treasure} from './forge-treasure.mjs'
import {evaluateMiss,saleChoice} from './forge-exit.mjs'

// 暫存只屬於這次計畫，不把售價、匿名賣家和查詢票據寫進玩家帳本。
const focus=()=>document.querySelector('.fgExit')?.scrollIntoView({block:'start'})
const when=t=>new Date(t).toLocaleTimeString('zh-TW',{hourCycle:'h23',timeZone:'Asia/Taipei'})
function breakdown(q,show){
 return details('查看每位賣家的折價明細 · '+q.count,...q.samples.map(a=>row(
  small((a.age<3600000?Math.floor(a.age/60000)+' 分鐘':Math.floor(a.age/3600000)+' 小時')+
   '前 · '+(a.fresh?'原價':a.percent===95?'九五折':'九折')+' '+a.percent+'%'),
  txt(a.fresh?show(a.price):show(a.raw)+' → '+show(a.price)))))
}
async function checkPrice(f,book,item,record,order,partial=false){
 if(f.worker||f.busy)return
 const ctx=f.context
 f.stop()
 const ticket=f.ticket
 const safe=()=>ticket===f.ticket&&book===f.saleBook&&f.dialog.open&&f.state().league===ctx.league&&f.state().market===ctx.market
 try{
  if(!safe())throw Error('聯盟已變更，請重新開啟天工。')
  const {job,omitted}=saleQuery(item,ctx.league,ctx.db.trade)
  if(order==='latest')job.body.sort={indexed:'desc'}
  f.controller=new AbortController();f.busy=true
  const context={...ctx,signal:f.controller.signal}
  f.message('正在核對同底材、詞階與掛單時間…');f.draw()
  const batch=order==='more'?await fetchForgePage(context,book.batch):await fetchForgeListings(context,job)
  if(!safe())throw Error('實物或聯盟已變更，未採用舊掛價。')
  const quote=(partial?coreReference:saleQuote)(item,batch,f.data,f.special,f.prices)
  book.batch=batch;book.last=record
  Object.assign(record,{quote,omitted,time:batch.time,read:batch.rows.length,total:batch.total,
   order:order==='more'?record.order:order})
  f.message(quote.price!=null?(partial?'已更新核心詞參考。請自行決定是否採用。':'已更新整件估價。手填價優先。'):'此批可比掛單不足，請核對樣本或手填。')
 }catch(e){if(ticket===f.ticket)f.message(e.message+' 未更新掛價。')}
 finally{if(ticket===f.ticket){f.stop();f.draw();if(partial)document.querySelector('.fgCore')?.scrollIntoView({block:'start'});else focus()}}
}

export function exitPanel(f,host,show,r,model){
 const s=f.s,forecast=f.prediction
 if(f.model.block||s.unknown?.length||s.corrupted||s.sanctified||s.mirrored||s.unid)return
 const book=f.saleBook??={entries:new Map(),unit:f.prices.神聖石>0?'D':'Ex',gross:forecast?.options.baseDefault?s.baseCost:null}
 const o=r?.outcomes
 const options={baseCost:s.baseCost,spent:f.spent(),mean:model?.summary.best?.net??forecast?.rows[0]?.mean,gross:book.gross,
  buy:forecast?.scope==='指定詞'?null:s.buy}
 const netText=n=>Number.isFinite(n)?(n<0?'餘 '+show(-n):show(n)):'待估'
 const profit=n=>Number.isFinite(n)?(n<0?'虧 '+show(-n):n===0?'打平':'賺 '+show(n)):'待估'
 const refresh=()=>{f.draw();focus()}
 const post=m=>({...missedItem(s,o,m),league:f.context.league})
 const prices=new Map(model?.active.priced)
 if(o&&book.floor!=null)for(const {mod} of [...o.first,...o.again])if(!prices.has(mod.id))prices.set(mod.id,book.floor)
 const report=evaluateMiss(r,options,prices)
 if(!report&&!s.mods.length)return
 const box=div('fgBill fgExit',row(head('拾金 · 骰歪也能賣'),small(s.forecastSample?'範例 · 手填試算':'台服 · 整件估價')))
 host.append(box)
 const current=(!report||book.current)&&s.mods.length
 let item=s,x
 if(report){
  const goal=s.goals.find(g=>g.text===forecast.goal)
  const list=report.results.slice().sort((a,b)=>Number(b.mod.group===goal?.group)-Number(a.mod.group===goal?.group)||
   a.mod.tier-b.mod.tier||b.p-a.p)
  x=list.find(a=>a.mod.id===book.selected)||list[0]
  const names=Object.fromEntries(list.map(a=>[a.mod.id,tag(a.mod)+'　'+strength(a.mod)+'　'+pct(a.p)+(a.net!=null?' · '+show(a.net):'')]))
  if(s.mods.length)box.append(row(btn('首手骰歪 · '+list.length+' 種',()=>{book.current=false;refresh()},!current),
   btn('估目前裝備',()=>{book.current=true;refresh()},!!current)))
  if(!current){
   item=post(x.mod)
   box.append(choice('沒中目標，改骰到…',names,x.mod.id,id=>{book.selected=id;refresh()}),
    row(small('首手出現 '+pct(x.p)+'　／　未中時占 '+pct(x.p/report.mass)),
     small(x.retry?'仍可補救 · '+r.repairLabel:'這條路線在此停手')))
  }
 }else if(r)box.append(small(r.firstP===1&&r.single?'這手必達指定階級。以下估目前實物。':'此路線無法逐一還原骰歪結果。請貼回實物估價，或選擇可逐階推算的指定詞路線。'))
 if(current)box.append(txt('估目前整件 · '+s.base+'　物等 '+s.level+'　'+s.mods.length+' 條詞綴'))
 const signal=treasure(item,current?undefined:x.mod)
 const gems=details('識寶 · '+(signal.builds.slice(0,2).join('、')||'查看同階數值與品質'),
  small(signal.quality),...signal.reasons.map(v=>txt(v)),...signal.rolls.map(v=>small(v)))
 gems.className='fgGems'
 if(!current&&report){
  const ranked=report.results.map(a=>({a,t:treasure(post(a.mod),a.mod)}))
   .sort((a,b)=>b.t.score-a.t.score||b.a.p-a.a.p)
  const picks=ranked.filter(y=>y.t.builds.length).slice(0,5)
  if(picks.length){
   gems.append(head('值得先查價的其他搭配'),small('依流派搭配、詞階和已知擲值排序。查價優先度不等於市價。'))
   for(const {a,t} of picks)gems.append(row(btn(tag(a.mod)+' '+strength(a.mod),()=>{book.selected=a.mod.id;f.draw()},a===x),
    small(t.builds.slice(0,2).join('、')+' · '+(a.net!=null?show(a.net):pct(a.p)))))
  }
 }
 box.append(gems)
 const key=keyFor(item)
 if(!book.entries.has(key))book.entries.set(key,{})
 const rec=book.entries.get(key),assumed=!current&&value(rec)==null&&x.net!=null,net=assumed?x.net:value(rec)
 const info=current?saleChoice({...options,net,continueCost:options.mean,gross:null}):x
 const d=f.prices.神聖石,unit=d>0?book.unit:'Ex',scale=unit==='D'?d:1
 const input=(name,v,fn)=>num(name+' '+unit,v==null?null:Number((v/scale).toPrecision(12)),n=>{fn(n==null?null:n*scale);f.draw()})
 const setPrice=input('手填整件可收回',rec.manual,n=>{rec.manual=n;rec.applied=false})
 box.append(grid(setPrice,...(d>0?[choice('金額單位',{D:'神聖石 D',Ex:'崇高石 Ex'},unit,v=>{book.unit=v;f.draw()})]:[]),
  ...(!current?[input('重買底材原價',book.gross,n=>{book.gross=n})]:[])))
 if(native&&!s.forecastSample&&item.rarity==='rare'){
  if(f.busy)box.append(btn('停止估價',()=>{f.stop();f.message('已停止估價。');f.draw()}))
  else box.append(row(btn('查台服同裝掛價',()=>checkPrice(f,book,item,rec,'latest'),true),
   btn('改從最低掛價查',()=>checkPrice(f,book,item,rec,'cheap')),
   ...(book.last===rec&&book.batch?.remaining?[btn('再查 '+Math.min(10,book.batch.remaining)+' 件',()=>checkPrice(f,book,item,rec,'more'))]:[])))
 }else box.append(small(s.forecastSample?'歷史範例不混入即時掛單。可手填假設售價。':'Windows 版可查台服稀有裝掛價，其他情況請手填。'))
 box.append(small('24 小時內按 100%，超過 24 小時且未滿 72 小時按 95%，滿 72 小時按 90%。優先取新單，賣家不足 3 位再往前補。'))
 if(rec.quote){
  const q=rec.quote
  box.append(small(when(rec.time)+' 快照 · '+(rec.order==='latest'?'最新':'低價')+'優先 · 已讀 '+rec.read+' / '+rec.total+
   ' 件　時間排除 '+q.excluded+' 件'),
   txt('可信度'+q.confidence+' · 台服參考 '+show(q.price)+(q.count?'　區間 '+show(q.low)+' ～ '+show(q.high):'')+(rec.manual!=null?' · 已手填覆蓋':'')),
   small(q.reason+(rec.omitted.length?' 另有 '+rec.omitted.length+' 組僅在本機核對。':'')))
  if(q.count)box.append(breakdown(q,show))
 }
 if(native&&!s.forecastSample&&item.rarity==='rare'&&item.mods.length>=2){
  const core=details('同裝太少？選核心詞查參考價',small('同底材、同來源，指定階級以上。其他詞與空位可能不同，需自行判斷。'))
  core.className='fgCore'
  rec.picks??=new Set([...(current?[]:[item.mods.length-1]),...item.mods.map((_,i)=>i)].filter((id,i,a)=>a.indexOf(id)===i).slice(0,Math.min(3,item.mods.length)))
  const target={...item,mods:item.mods.filter((_,i)=>rec.picks.has(i))}
  const sample=rec.sample??={}
  for(const [i,m] of item.mods.entries()){
   core.append(check((m.fracture?'破裂 · ':'')+tag(m)+'　'+strength(m),rec.picks.has(i),v=>{
    if(f.busy){f.draw();return}
    if(v)rec.picks.add(i);else rec.picks.delete(i)
    delete rec.sample;f.draw()
   }))
  }
  if(rec.picks.size<2)core.append(small('至少選兩條。'))
  else if(!f.busy)core.append(row(btn('查核心詞掛價',()=>checkPrice(f,book,target,sample,'latest',true)),
   btn('從低價查核心詞',()=>checkPrice(f,book,target,sample,'cheap',true)),
   ...(book.last===sample&&book.batch?.remaining?[btn('再查核心詞',()=>checkPrice(f,book,target,sample,'more',true))]:[])))
  const q=sample.quote
  if(q){
   core.append(txt(when(sample.time)+' · 已讀 '+sample.read+' / '+sample.total+' 件 · 時間排除 '+q.excluded+' 件'),
    small(q.reason),txt('可信度'+q.confidence+' · 核心詞中位 '+show(q.price)+(q.count?'　區間 '+show(q.low)+' ～ '+show(q.high):'')))
   if(q.count)core.append(breakdown(q,show))
   if(q.price!=null)core.append(btn('用核心詞中位數試算',()=>{rec.manual=q.price;rec.applied=true;core.open=false;refresh()}))
  }
  box.append(core)
 }
 const pnl=metric('賣出損益',profit(info.profit))
 if(info.profit<0)pnl.classList.add('fgLoss')
 box.append(grid(metric(assumed?'共同回收假設':rec.applied?'核心詞假設':rec.manual!=null?'手填可收回':'掛價估回收',show(net)),metric('回本要賣',show(info.sunk)),pnl))
 if(info.direct!=null||info.replace!=null||info.continueCost!=null)box.append(grid(
  metric(current?'繼續打造':'繼續補救',info.continueCost==null&&!current&&!x.retry?'停手':netText(info.continueCost)),
  ...(!current?[metric('賣後換底再做',netText(info.replace))]:[]),metric('賣後買成品',netText(info.direct))))
 let advice=''
 if(info.advantage!=null)advice=info.advantage>0?'建議賣出後'+info.via+'，比繼續做少花 '+show(info.advantage)+'。':
  info.advantage<0?'建議保留繼續做，比賣後'+info.via+'少花 '+show(-info.advantage)+'。':'兩者預計花費相同。'
 else if(!current&&!x.retry&&info.switchCost!=null)advice='本路線停手。賣出後'+info.via+'，'+(info.switchCost<0?'尚餘 '+show(-info.switchCost):'還需 '+show(info.switchCost))+'。'
 else if(info.profit>0)advice='若按此價賣出，可回本並有盈餘。'
 if(net==null&&info.threshold===0&&info.continueCost>info.next)advice='即使不計回收，'+info.via+'也比繼續做省 '+show(info.continueCost-info.next)+'。'
 if(advice)box.append(txt(advice,'fgHit'))
 if(!current&&r.firstCost!=null&&!f.busy)box.append(btn('以這個結果重算路線',()=>f.replanMiss(item,r,net)))
 if(!current&&model.active.m?.cut<Infinity&&x.net>=model.active.m.cut)box.append(small('若按衡策反覆重買的路線，此價已到出售門檻。'))
 if(info.threshold>0)box.append(small('出售後'+info.via+'的回收門檻約 '+show(info.threshold)+'。此處只比後續淨支出。'))
 if(assumed)box.append(small('此詞尚未單獨估價，暫用共同回收假設。'))
 if(net==null)box.append(small('尚無可靠售價，請先查價或手填可能賣出的整件金額。'))
 if(!current&&report){
  const e=report.expected
  const known=report.results.filter(a=>model.active.priced.has(a.mod.id)).sort((a,b)=>b.net-a.net)
  if(known.length||book.floor!=null){
   const best=known[0]
   if(best&&best!==x)box.append(btn('已估最高 · '+strength(best.mod)+'　'+show(best.net),()=>{book.selected=best.mod.id;refresh()}))
   if(known.length>1)box.append(details('已估的骰歪結果 · '+known.length+' 種',...known.map(a=>row(
    btn(tag(a.mod)+' '+strength(a.mod),()=>{book.selected=a.mod.id;refresh()}),
    small(pct(a.p)+' · '+show(a.net)+' · '+profit(a.profit))))))
   box.append(head('首手未中 · 按詞階機率加權'),grid(metric('已估機率占比',pct(report.known)),metric('直接賣已估回收',show(report.firstValue)),
    metric('擇優後平均還需',netText(e?.afterMiss))))
   if(e)box.append(small('從出手前算，含首手的預計追加 '+netText(e.total)+'。本件平均再補救 '+fmt(e.repairs)+' 次，預計回收 '+show(e.credit)+'。'))
   box.append(small('未填價採共同假設或不計收入。只估本件能賣一次，換底後採衡策最低淨追加。整批重做與單件換裝分開計算。'))
  }
 }
 box.append(details('核對估價的整件與假設',...item.mods.map(m=>small((m.fracture?'破裂 · ':'')+tag(m)+'　'+strength(m))),
  small('回本價含底材、已記帳支出'+(current?'':'與首手材料')+'。手填為可收回淨額，優先於掛價，清空還原。掛價不是成交保證。'),
  small('重買填未扣殘值的原價，以免重複扣款。只追指定詞時不與整件買價比較。若零回收換裝仍較省，就不再補救。換底和成品皆缺價時不推估換裝費。'),
  small('查價只讀同聯盟稀有裝，兩種排序分批估算。切換條件或重新預測會清空本次試算。')))
}
