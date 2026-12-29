import {node,native} from './ui.mjs'
import {btn,row,grid,div,head,small,txt,metric,ex,pct,fmt,num,choice,details,tag} from './forge-controls.mjs'
import {scoutMaterials} from './forge-scout.mjs'
import {fetchForgePrices} from './forge-prices.mjs'
import {exitPanel} from './forge-exit-ui.mjs'
import {analysisFor,strategyPanel,netList} from './forge-balance-ui.mjs'
import {journalPanel} from './forge-journal.mjs'
import {fits} from './forge-engine.mjs'

const precise=n=>n>0&&n<.0005?n.toExponential(2):fmt(n)
const count=n=>n==null?'待估':precise(n)+' 次'
const type=r=>r.continuous?'連續重抽期望':r.method==='sample'?'加權模擬':'權重計算'
const pLabel=n=>n>0&&n<.00001?(n*100).toPrecision(3)+'%':n<1&&n>.99999?'>99.999%':pct(n)
const repairName=r=>r.repairLabel||r.strategy||'未中停手'
const title=r=>r.label
const current=(s,g)=>s.mods.some(m=>fits(m,g))
const firstMissing=s=>s.goals.findIndex(g=>!current(s,g))
const materialNames=f=>[...new Set([...scoutMaterials,...f.names(),...['','高階','完美'].flatMap(t=>['富豪石','增幅石','蛻變石'].map(k=>t+k)), '左旋加冕之兆','右旋加冕之兆'])]
export function resetForecast(f){
 f.saleBook=null
 f.prediction=null
 f.predictionIndex=0
 f.forecastBusy=false
}
function options(f){
 const s=f.s
 const baseDefault=s.restart==null&&!s.noRebuy&&s.baseCost>0&&!f.spent()
 return {outcomes:true,continuous:s.forecastLimit==null&&s.budget==null,limit:s.forecastLimit??300,budget:s.budget,spent:f.spent(),baseCost:s.baseCost,buy:s.buy,
  restart:baseDefault?s.baseCost:s.restart,baseDefault,target:s.goals.findIndex(g=>g.id===s.predictId&&!current(s,g))}
}
export async function predict(f,live=false){
 if(f.worker||f.busy)return f.message('請先停止目前的查詢或推演。')
 const s=f.s,ctx=f.context
 if(firstMissing(s)<0||f.model.block)return f.message(f.model.block||'請先設定尚未達標的目標。')
 f.stop();resetForecast(f);f.forecastBusy=true
 const ticket=f.ticket
 const active=()=>ticket===f.ticket&&s===f.s&&ctx.league===f.state().league&&f.dialog.open
 const fail=m=>{if(ticket===f.ticket){f.stop();resetForecast(f);f.message(m);f.draw()}}
 try{
  if(live){
   f.busy=true;f.controller=new AbortController()
   f.message('正在讀取台服材料成交表…');f.draw()
   const list=materialNames(f).filter(n=>!s.prices[n]&&n!=='崇高石')
   const updates=await fetchForgePrices({...ctx,signal:f.controller.signal,snapshotOnly:true},list)
   if(!active())return fail('聯盟或計畫已變更。')
   Object.assign(f.live,updates)
   f.plan=null;f.sims=[];f.startResults=null
   f.busy=false;f.controller=null;f.draw()
  }
  const opts=options(f)
  if(opts.target<0)opts.target=null
  const w=f.worker=new Worker('./forge-worker.mjs',{type:'module'})
  w.onmessage=({data})=>{
   if(f.worker!==w)return
   if(!active())return fail('聯盟或計畫已變更。')
   if(data.progress)return f.message(data.progress)
   if(data.error)return fail('無法預測 · '+data.error)
   f.stop();f.forecastBusy=false
   f.prediction={...data.result,options:opts}
   f.message(data.result.error||'預測完成。每次實作後請重新貼裝核對。')
   f.draw()
   if(f.page===7&&data.result?.rows?.length)document.querySelector('.fgProjection')?.scrollIntoView({block:'start'})
  }
  w.onerror=()=>fail('無法啟動花費預測。')
  w.postMessage({estimate:{state:{...f.model,ledger:[],stock:{},starts:{},prices:{},weights:{}},options:opts},pool:f.pool,prices:f.prices})
  f.message('正在計算首手機率與補救路線…');f.draw()
 }catch(e){fail(e.message)}
}

function totals(r,show){
 const list=details('材料與補救成本明細',
  small('材料均量包含失敗輪次。補救費已包含在材料費內，重買費另外計算。'))
 const done=r.starts!=null
 const materials=done?r.materialsTotal:r.materials
 list.append(txt(done?'直至達標 · 平均材料用量':'單輪 · 平均材料用量'))
 for(const [key,n] of Object.entries(materials||{}))list.append(row(txt(key),node('strong',fmt(n)+' 件')))
 list.append(grid(metric(done?'平均材料費':'本輪材料費',show(done?r.supplies:r.spend)),
   metric('其中補救費',show(done?r.repairCost:r.repairSpend)),metric('另計重買費',show(r.replacement))))
 if(!r.continuous&&r.confidence!=null)list.append(small('若可獨立重建同一起點，累計達標率達 90% 約需 '+fmt(r.confidence)+' 輪。這是輪數，不是保證。'))
 if(r.method==='sample')list.append(small('每輪平均落空 '+fmt(r.misses)+' 手、失去達標詞 '+fmt(r.losses)+' 條。必要升階與清位不觸發補救計數。'))
 return list
}
function trace(r){
 const box=details('模擬紀錄 · 中間手數的一輪，最多顯示前六手')
 for(const [i,x] of r.example.entries()){
  box.append(div('fgOrigin',txt((i+1)+'　'+(x.repair?'補救 · ':'')+x.label+'　'+ex(x.cost)),
   small(x.before+' → '+x.after+' 條達標'+(x.added.length?'　新增 '+x.added.join('、'):'')+(x.removed.length?'　移除 '+x.removed.join('、'):''))))
 }
 return box
}
export function predictionPage(f,host,card){
 const s=f.s,result=f.prediction,opts=options(f),d=f.prices.神聖石
 const show=n=>Number.isFinite(n)&&d>0&&n>=d*.1?fmt(n/d)+' D':ex(n)
 const clear=(message='設定已更新，請重新預測。')=>{resetForecast(f);f.change(message)}
 const remaining=s.goals.map((g,i)=>[i,g]).filter(([,g])=>!current(s,g))
 if(f.missFrames?.length)host.append(txt('已將首手列入預演支出。原起點重買價已清除，請按現在的裝備重估。','fgHit'))
 if(s.changes&&!f.trail?.length&&(s.changes.gained.length||s.changes.lost.length))host.append(small('貼裝變化 · 新增 '+s.changes.gained.length+' 條達標，失去 '+s.changes.lost.length+' 條。'))
 if(!remaining.length){
  host.append(head('衡策 · 花費預測'),txt(s.goals.length?'已達標，無須再投入。':'先選擇目標詞，或從「找半成品」載入三組裝備範例。'),
   row(btn('設定目標',()=>f.jump(0)),...(!f.trail?.length?[btn('從半成品開始',()=>f.jump(6),true)]:[])));exitPanel(f,host,show);journalPanel(f,host,null);return
 }
 const list={'all':'整件達標 · '+remaining.length+' 條待補'}
 for(const [i,g] of remaining)list['g'+i]=tag(g)+'　'+g.text
 host.append(row(head('衡策 · 花費預測'),small(s.forecastSample?'歷史範例價格 · 非即時行情':d?'1 D ≈ '+ex(d):'單位 Ex · 可補神聖石匯率')),
  choice('預測目標',list,opts.target<0?'all':'g'+opts.target,v=>{
   s.predictId=v==='all'?null:s.goals[Number(v.slice(1))].id
   clear();predict(f)
  }))
 if(f.model.block||s.equal||f.scenario.edited){
  const actions=[]
  if(s.equal||f.scenario.edited)actions.push(btn('還原社群權重',()=>{s.equal=false;s.weights={};f.prepare();clear()}))
  host.append(txt(f.model.block||'目前使用手動或等權對照，請先還原 CoE 社群權重。','fgWarn'),
   row(...actions,btn('回到打造建議',()=>f.jump(1))));journalPanel(f,host,null);return
 }
 const settings=details('預算、底材與重買假設 · '+(opts.continuous?'一般 300 手，另算安全連抽':'每輪最多 '+opts.limit+' 手'),
  grid(num('底材實付 Ex',s.baseCost,n=>{s.baseCost=n;delete s.baseCostSource;clear()}),
   num('單輪材料預算 Ex',s.budget,n=>{s.budget=n;clear()}),
   num('單輪手數上限',s.forecastLimit,n=>{s.forecastLimit=n;clear()},1,1000,1)),
  grid(num('重買同等起點淨額 Ex',opts.restart,n=>{s.restart=n;s.noRebuy=n==null;clear()}),
   num('成品對照價 Ex',s.buy,n=>{s.buy=n;delete s.buySource;clear()})),
  small('手數與預算留空時，普通路線每輪至多 300 手。若每種失誤都可安全還原，另比較不設上限的理論連抽。'),
  small('重買淨額＝再買同等實物的價格減去失敗品殘值。留空不估跨輪成本，填 0 表示可免費重來。預算限制每輪，不含重買。'))
 if(s.baseCost>0)settings.append(btn('假設以底價重買',()=>{s.restart=s.baseCost;s.noRebuy=false;clear()}))
 host.append(settings,small('底材 '+show(s.baseCost)+'　已記帳 '+show(f.spent())+'　重買 '+show(opts.restart)+(opts.baseDefault?'（暫按底價，不計殘值）':'')+(opts.budget!=null?'　每輪預算 '+show(opts.budget):'')))
 if(f.forecastBusy){
  host.append(btn('停止花費預測',()=>{f.stop();resetForecast(f);f.draw();f.message('已停止預測。')}));return
 }
 host.append(row(btn('計算預計花費',()=>predict(f),true),
   ...(native&&!s.forecastSample?[btn('更新台服成交價並重算',()=>predict(f,true))]:[]),btn('材料與帳本',()=>f.jump(2))))
 if(!result?.rows?.length){
  host.append(txt(result?.error||'按目前單價比較。缺價會列出需要補齊的材料。',result?.error?'fgWarn':''));exitPanel(f,host,show);journalPanel(f,host,null);return
 }
 const model=analysisFor(f)
 const r=model.active.r
 const best=r===result.rows[0],known=r.mean!=null,priced=result.comparable
 const titleText=best&&known?'原始成本最低 · 未另扣售價':best?(r.supplies!=null?'材料均價最低 · 重買費待估':'尚無完整成本排名'):'已選路線'
 const panel=div('fgProjection',row(head(titleText),small(type(r)+' · '+priced+' / '+result.rows.length+' 組可估')),
  small((s.forecastSample?'歷史範例 · ':'')+result.scope+' · '+(result.goal||'全部未達標詞綴')),node('h2',title(r)))
 if(r.repairLabel)panel.append(txt('未中可補救時 → '+repairName(r),'fgHit'))
 else if(r.strategy)panel.append(small(r.strategy))
 panel.append(grid(metric('預計追加',show(r.mean)),metric('含底與帳本總額',show(r.total)),metric('本輪平均支出',show(r.spend))),
   grid(metric('首手命中',pLabel(r.firstP)),metric('單輪達標',r.continuous?'不限手數':r.method==='sample'&&r.rate===0?'未觀察到':pLabel(r.rate)),metric('首手花費',show(r.firstCost))))
 if(r.method==='sample')panel.append(small('獨立複核 '+r.trials+' 輪，完成 '+r.wins+' 輪。首手命中指新增任一缺詞，清位手不算命中。'))
 if(known&&r.total==null)panel.append(small('尚缺底材價。已有免費起點可填 0。'))
 if(r.saving!=null&&result.scope==='整件'&&!model.active.m?.recovery)panel.append(txt(r.saving<0?'含底比較，直接買成品可少花 '+show(-r.saving)+'。':'比成品對照價預計少花 '+show(r.saving)+'。',r.saving<0?'fgWarn':'fgHit'))
 if(model.active.net!=null&&(model.active.m.recovery||model.summary.best!==model.active))panel.append(txt('衡策重排 · 目前淨追加 '+(model.active.net<0?'餘 ':'')+show(Math.abs(model.active.net))+(model.summary.best!==model.active?'，另有更省的候選。':'，為目前最低。'),'fgHit'))
 if(r.saving!=null&&result.scope==='整件')panel.append(small('成品對照 '+show(s.buy)+(s.buySource?' · '+s.buySource:'')+'。僅比較目標階級。'))
 if(r.mean!=null&&d>0)panel.append(small('預計追加 '+ex(r.mean)+'　／　含底 '+ex(r.total)))
 if(r.mean==null&&r.resets>0&&opts.restart==null){
  panel.append(txt('平均需重買 '+precise(r.resets)+' 次。請填重買淨額，再比較做到達標的成本。','fgWarn'))
  if(r.supplies!=null)panel.append(small('追加估值＝材料 '+show(r.supplies)+' ＋ '+precise(r.resets)+' × 每次重買淨額。'))
 }
 if(r.steps===0&&opts.budget!=null)panel.append(txt('本輪預算不足，首手未執行。','fgWarn'))
 if(r.resets>=100)panel.append(txt('預計重買超過百次，同等起點的數量與價格很可能不足以支持此估算。','fgWarn'))
 if(result.missing.length&&known)panel.append(small('另有材料未定價，缺價路線未參與最低成本比較。'))
 if(r.warning)panel.append(small(r.warning))
 if(opts.restart!=null&&r.resets>0)panel.append(small('每次重買 '+show(opts.restart)+(opts.baseDefault?'（按起手價、不計殘值）':'')+'。假設能反覆買到相同起點。'))
 if(!known&&r.missing.length)panel.append(txt('缺價 · '+r.missing.join('、')+'。請補單價再比較。','fgWarn'))
 if(s.mods.length||r.outcomes?.first.length)panel.append(btn('骰歪了，賣掉還是補救？',()=>document.querySelector('.fgExit')?.scrollIntoView({block:'start'})))
 const goto=cls=>document.querySelector(cls)?.scrollIntoView({block:'start'})
 const jump=row(btn('衡策 · 淨成本',()=>goto('.fgStrategy'),true),...(model.active.m?[btn('預算與盈虧',()=>goto('.fgRisk'))]:[]),
  btn('補救步驟',()=>goto('.fgFix')),...(!f.trail?.length?[btn('實戰紀錄',()=>goto('.fgJournal'))]:[]))
 panel.prepend(jump)
 host.append(panel)
 strategyPanel(f,host,card,show,model)
 const fix=div('fgBill fgFix',head(r.firstP===1&&r.single?'達標後停手':'未命中時怎麼做'),txt(r.reason))
 if(r.afterMiss){
  const a=r.afterMiss
  if(a.sample)fix.append(txt('在首手失誤的 '+a.sample+' 輪中，本件平均再補救 '+count(a.itemRepairs)+'，補救花費 '+show(a.itemSpend)+'。','fgHit'))
  if(r.canRepair!=null)fix.append(txt('首手失誤後，仍能安全補救的機率 '+pLabel(r.canRepair/(1-r.firstP))+'。本件平均再做 '+count(a.itemRepairs)+'，另花 '+show(a.itemSpend)+'。','fgHit'))
  fix.append(grid(metric('含重買還需',show(a.cost)),metric('後續補救',count(a.repairs)),metric('後續重買',count(a.resets))),
   small('假設第一手已花掉且沒中。以上只計之後的支出，跨輪重買另起一件。'))
 }
 fix.append(head(r.starts!=null?'從現在到達標 · 平均':'本輪 · 平均'),
  grid(metric('補救操作',count(r.starts!=null?r.repairs:r.repair)),metric('補救費用',show(r.starts!=null?r.repairCost:r.repairSpend)),
   metric('另買起點',count(r.resets))),
  small('解析路線將移除加重抽視為一組，模擬則按實際操作計手。重買另計，失誤後請重新貼裝核對。'))
 if(r.repairUnitCost!=null)fix.append(small('每次補救需 '+show(r.repairUnitCost)+'。'))
 fix.append(totals(r,show))
 if(r.example?.length)fix.append(trace(r))
 if(r.chain?.length)fix.append(details('成功分支示例 · 依實際結果調整',...r.chain.map((v,i)=>txt((i+1)+'　'+v))))
 if(r.steps>0&&Object.keys(r.needs).length)fix.append(btn('核對這條路線的首手帳單',()=>{
   f.order={label:title(r),needs:r.needs};f.chosen=title(r);if(r.policy)Object.assign(s,r.policy)
   f.jump(2)
 }))
 host.append(fix)
 exitPanel(f,host,show,r,model)
 netList(f,host,show,model)
 journalPanel(f,host,r)
 if(result.missing.length){
  const missing=details('待補單價 · '+result.missing.length+' 項',small('已有手填價優先。補齊後請重新預測。'))
  const edits={}
  for(const key of result.missing)missing.append(num(key+' 單價 Ex',s.prices[key],n=>{if(n)edits[key]=n;else delete edits[key]},.000001))
  missing.append(btn('套用單價並重算',()=>{
   Object.assign(s.prices,edits);if(!f.trail?.length)f.scout?.invalidate()
   clear();predict(f)
  }))
  host.append(missing)
 }
 host.append(small('依 CoE '+f.data.weightVersion+' 社群相對權重計算，非官方機率。使用普通池，不套用假設的催化倍率、揭露率與隨機賽季權重。只比較可推算的候選，不保證全域最低。'),
  details('計算方式與限制',txt('原始成本用重買淨額。衡策另外以重買原價減去停手時的實際估值，計算每輪成本後除以單輪達標率。未估價先按零收入，預算不動用未成交的收入。每輪從相同實物起步。達標、卡位、手數或預算到頂即停。按有效機率估計平均材料費與重買次數。完成平均＝每輪平均支出 ÷ 單輪達標率 ＋ 每次重買淨額 × 平均重買次數。未成功輪次的消耗也計入。'),
   txt('移除端在合法候選中採等機率假設。指定詞只追該條，保護已有達標詞。整件模擬中，未命中後到下一次淨增達標詞為止都計入補救。模擬成功不到 25 輪不外推總價。成品比較只看指定的階級條件，不包含插槽、品質及實際擲值。')))
 card.append(head('預測追加'),node('strong',show(r.mean)),small(result.scope+' · '+type(r)))
}
