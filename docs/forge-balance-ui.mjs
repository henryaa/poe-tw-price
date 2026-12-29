import {node} from './ui.mjs'
import {btn,row,grid,div,head,small,txt,metric,ex,pct,fmt,num,details} from './forge-controls.mjs'
import {valid,budgetOdds,merchant,keyFor,value,rankNet} from './forge-balance.mjs'

const go=selector=>document.querySelector(selector)?.scrollIntoView({block:'start'})
const label=r=>r.label+(r.repairLabel?r.repairLabel===r.label?' · 原法補救':' ／ 補救 '+r.repairLabel:r.strategy?' ／ '+r.strategy:'')+(r.continuous?' · 連抽':'')
const kind=s=>s.mods.some(m=>m.fracture)?'破裂底':s.mods.length?'半成品':'白底'
const rate=x=>x>0&&x<.00001?(x*100).toPrecision(3)+'%':pct(x)
const signed=(n,show)=>n==null?'待估':n<0?'−'+show(-n):show(n)
const edit=(f,name,value,fn)=>{
 const d=f.prices.神聖石,unit=d>0?d:1
 return num(name+(d>0?' D':' Ex'),value==null?null:Number((value/unit).toPrecision(12)),n=>{fn(n==null?null:n*unit);f.draw()})
}

export function analysisFor(f){
 const t=f.prediction,s=f.s
 const book=f.saleBook??={entries:new Map(),unit:f.prices.神聖石>0?'D':'Ex',gross:t.options.baseDefault?s.baseCost:null}
 const summary=rankNet(s,t,book)
 const active=summary.rows.find(x=>x.index===f.predictionIndex)||summary.rows[0]
 return {book,summary,active}
}

function startingPoints(f,active,show){
 const s=f.s,res=f.prediction
 const key=JSON.stringify([f.context.league,s.base,s.goals.map(g=>[g.id,g.essence,g.veiled]).sort(),res.scope,res.goal,!!s.forecastSample])
 const stash=f.netPins??=new Map(),list=stash.get(key)||[]
 const box=details('起點比較 · 暫存 '+list.length+' 組',
  small('可切換白底、破裂底或半成品，暫存相同底材、同一組目標的試算。各次使用當時單價，關閉天工即清除。'))
 if(active.m?.total!=null)box.append(btn('暫存此起點與路線',()=>{
  const id=JSON.stringify([keyFor(s),label(active.r)])
  const keep=list.filter(x=>x.id!==id)
  stash.set(key,[{id,name:kind(s)+' · 物等 '+s.level+' · '+s.mods.length+' 詞',route:label(active.r),
   total:active.m.total,base:active.m.start,credit:active.m.recovery},...keep].slice(0,8));f.draw()
 }))
 const options=list.slice()
 if(res.scope==='整件'&&valid(s.buy))options.push({name:'直接買成品',total:s.buy})
 for(const x of options.sort((a,b)=>a.total-b.total)){
  const line=div('fgOrigin',row(txt(x.name),node('strong',signed(x.total,show))))
  if(x.route)line.append(small('含底與已付 '+show(x.base)+' · 回收 '+show(x.credit)+' · '+x.route),
   btn('移除此筆',()=>{stash.set(key,list.filter(y=>y!==x));f.draw()}))
  box.append(line)
 }
 return box
}

export function strategyPanel(f,host,card,show,model){
 const {book,summary,active}=model,{best}=summary,{m,r}=active
 const s=f.s,whole=f.prediction.scope==='整件',d=f.prices.神聖石
 const box=div('fgBill fgStrategy',row(head('衡策 · 淨成本排名'),small(summary.count+' / '+summary.rows.length+' 組可估')))
 host.append(box)
 const select=index=>{f.predictionIndex=index;book.current=false;f.draw();go('.fgProjection')}
 const owned=value(book.entries.get(keyFor(s)))
 if(best){
  box.append(row(node('strong',best.r.label),btn(best===active?'目前為最低淨成本':'查看最低淨成本',()=>select(best.index),true)))
  if(best!==active)box.append(small('最佳候選預計再付 '+signed(best.net,show)+' · '+label(best.r)))
  if(whole&&valid(s.buy)){
   const diff=best.net-(s.buy-(owned??0))
   box.append(txt('從現在起，'+(diff>0?(owned!=null?'賣現裝再買成品':'直接買成品'):'繼續打造')+'預計省 '+show(Math.abs(diff))+
    (owned==null?'。現裝未估價，暫不計回收。':'。現裝可收回 '+show(owned)+'。'),diff>0?'fgWarn':'fgHit'))
  }
 }
 if(!best)box.append(small('暫無完整淨成本。先補齊材料與重買價格，仍可查單件風險。'))
 box.append(grid(edit(f,'重買相同起點原價',book.gross,n=>{book.gross=n}),
  edit(f,'未估失敗品預計收回',book.floor,n=>{book.floor=n})))
 if(!valid(book.gross))box.append(small('尚未填原價。售價只計入單件盈虧。跨輪沿用重買淨額，不再扣回收。'))
 if(m){
  box.append(row(small('目前選擇 · '+label(r)),small('每輪達標 '+rate(m.rate))),
   grid(metric('達標前追加支出',show(m.gross)),metric('平均回收',show(m.recovery)),metric('平均淨追加',signed(m.net,show))),
   grid(metric('含底淨成本',signed(m.total,show)),metric('每件平均補救',fmt(m.repair)+' 次'),metric('平均重買',m.resets==null?'待估':fmt(m.resets)+' 次')))
  if(m.coverage!=null)box.append(small('停手分支已估 '+pct(m.coverage)+'，包含手填假設。其餘不計收入。'))
  if(m.cut<Infinity)box.append(txt('這條路線若骰歪且可收回至少 '+show(m.cut)+'，即使能補救也先出售換底。','fgHit'))
  if(m.net<0||m.resets>=100)box.append(txt('此預測高度依賴反覆成交與同價供應，請先核對市場深度。','fgWarn'))
  if(m.net!=null)card.append(head('衡策 · 淨追加'),node('strong',signed(m.net,show)),small('扣除失誤品回收 · 原材料帳單不變'))
 }
 box.append(small('同一件只在停手時出售一次。假設每輪可重買同等起點，按同價賣出。成交與供應均無保證。'),
  row(...(s.mods.length||r.outcomes?.first.length?[btn('填歪詞售價',()=>go('.fgExit'))]:[]),btn('比較所有淨成本',()=>go('.fgNetList')),...(m?[btn('看盈虧',()=>go('.fgRisk'))]:[])))
 box.append(startingPoints(f,active,show))
 if(!m)return
 const custom=book.custom
 const unit=d>0?d:1
 const values=[...new Set([10,30,50,100].map(x=>x*unit).concat(valid(custom)?[custom]:[]))].sort((a,b)=>a-b)
 const risk=div('fgBill fgRisk',row(head('預算內達標率'),small('選定路線 · '+(whole?'整件':'指定詞'))))
 host.append(risk)
 const chances=budgetOdds(m,values)
 if(chances){
  const bars=div('fgOdds')
  for(const [i,n] of values.entries()){
   const p=chances.rates[i]
   const bar=node('progress');bar.max=1;bar.value=p;bar.setAttribute('aria-label',show(n)+' 達標機率')
   bars.append(div('fgOddsRow',small(show(n)),bar,node('strong',rate(p))))
  }
  risk.append(bars,small((chances.single?'只計本件'+(chances.limited?'（重買輪數過大）':''):'含重買')+
   ' · '+(chances.trials?fmt(chances.trials)+' 次重抽估計':r.method==='sample'?'按模擬樣本估計':'依權重計算')+
   '。從現在算，底材與已付不重計，不先動用售出款。'))
  if(!valid(book.gross)&&valid(m.back)&&m.rate<1)risk.append(small('重買按填入的淨額，若已扣殘值，請另填原價核對現金需求。'))
  if(r.method==='sample')risk.append(small('採樣本花費分布，未觀察到不代表機率為零。'))
 }
 risk.append(edit(f,'自訂追加預算',custom,n=>{book.custom=n}))
 if(valid(custom)&&r.firstCost>custom)risk.append(txt('停損提醒 · 剩餘預算不足以支付首手。','fgWarn'))
 if(whole){
  const sale=book.sale===undefined?s.sale:book.sale
  risk.append(head('出售盈虧 · 本件做完或停手即賣'),edit(f,'達標整件預計售出',sale,n=>{book.sale=n}))
  const z=merchant(m,sale)
  if(z){
   risk.append(grid(metric('平均投入',show(z.cost)),metric('平均售出',show(z.revenue)),metric('平均利潤',signed(z.profit,show))),
    grid(metric('投報率',z.roi==null?'待估':pct(z.roi)),metric('虧損機率',pct(z.loss)),metric('達標回本售價',show(z.breakEven))))
   if(z.profit<0)risk.querySelectorAll('.fgMetric')[2].classList.add('fgLoss')
   if(z.roi<0)risk.querySelectorAll('.fgMetric')[3].classList.add('fgLoss')
   if(z.loss>.5)risk.querySelectorAll('.fgMetric')[4].classList.add('fgLoss')
   if(z.unknown>1e-9)risk.append(small('未估價停手占 '+pct(z.unknown)+'，暫按無收入計算，虧損機率可能偏高。'))
   const future=z.revenue-m.spend
   risk.append(txt(valid(owned)&&owned>=future?'建議停手出售現裝。續做後的預期淨回收未高於目前售價。':
    future<0?'建議停手。後續材料已超過預計回收。':z.profit<0?'整件預期虧損。若已持有，請先估現裝售價再決定。':'預期有盈餘，仍須核對回收價和虧損機率。',
    z.profit<0||valid(owned)&&owned>=future?'fgWarn':'fgHit'))
   risk.append(small('投報率＝平均利潤 ÷ 平均投入。按單件各分支計算，含底與已付，未扣時間與交易摩擦。'))
  }else risk.append(small('請填底材成本及達標後的預計售價。自用買價與出售估值分開。'))
 }else risk.append(small('只追單詞不代表整件完成，請切回整件估算出售盈虧。'))
}

export function netList(f,host,show,model){
 const choices=div('fgList fgForecastList')
 for(const [i,{r,index,m,net}] of model.summary.rows.entries()){
  const b=btn('',()=>{f.predictionIndex=index;model.book.current=false;f.draw();go('.fgProjection')},index===f.predictionIndex)
  b.append(node('span',(net==null?'':i+1+'　')+label(r)),small(signed(net,show)+' · '+(m?rate(m.rate):'待估')))
  choices.append(b)
 }
 host.append(div('fgRows fgNetList',row(head('候選路線 · '+model.summary.rows.length),small('淨追加 ／ 單輪達標')),choices,
  small('依淨追加排序。只比較可估路線與已填售價的停手門檻。多詞與無法還原的分支只採未估失敗品的共同回收假設。')))
}
