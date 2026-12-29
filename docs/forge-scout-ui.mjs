import {node,native,go,check} from './ui.mjs'
import {publicLink} from './analysis.mjs'
import {scoutMaterials,scoutCandidates,scoutQuery,searchFields} from './forge-scout.mjs'
import {scoutExample,caseNames} from './forge-bench.mjs'
import {newView,viewResults,enrich,togglePick} from './forge-compare-ui.mjs'
import {fetchForgeListings,fetchForgePage} from './forge-prices.mjs'
import {cutEstimate} from './forge-rescue.mjs'
import {fits} from './forge-engine.mjs'
import {btn,row,grid,div,head,small,txt,metric,ex,pct,fmt,num,choice,details,input,tag,strength} from './forge-controls.mjs'

const coin=c=>({divine:'D',exalted:'Ex',chaos:'C',chance:'Ch'})[c]||c
const stamp=t=>new Date(t).toLocaleString('zh-TW',{hour12:false})
const signature=(s,ctx)=>JSON.stringify([ctx.league,s.base,s.goals.map(g=>[g.id,g.essence,g.tier]),s.equal,s.weights])
function cuts(action,base,budget){
 const table=details('削切停手試算 · 1、3、11 手',small('只在新詞仍為唯一最低且未命中時再做。每手重新核對，均值包含未完成的輪次。'))
 for(const n of [1,3,11]){
  const x=cutEstimate(action,n,budget)
  if(!x){table.append(small('缺單價，無法按此預算限制手數。'));break}
  const sum=v=>v==null?null:base!=null?v+base:v
  table.append(div('fgLine',txt('最多 '+x.limit+' 手 · '+pct(x.rate)),small((base!=null?'含底':'材料')+'平均 '+ex(sum(x.spend))+' ／ 最高 '+ex(sum(x.max)))))
  if(x.limit<n||x.limit===n&&action.cost&&budget!=null&&budget<action.cost*(n+1))break
 }
 return table
}
export function rescuePanel(f,host,options){
 const panel=div('fgRows')
 for(const a of [...options].sort((a,b)=>Number(b.label===f.rescueFirst)-Number(a.label===f.rescueFirst))){
  const entry=details(a.label+'　'+pct(a.p)+' · '+ex(a.cost),txt(a.reason))
  if(a.label===f.rescueFirst)entry.open=true
  if(a.repeat!=null)entry.append(cuts(a,f.s.baseCost,f.s.budget))
  if(a.warning)entry.append(txt(a.warning,'fgWarn'))
  entry.append(btn('核對這組材料',()=>{f.order={label:a.label,needs:a.needs};f.jump(2)}))
  panel.append(entry)
 }
 host.append(head('保詞補救 · 單次命中率'),panel,small('先在遊戲核對可改動的詞。任何結果都請重新貼裝，下一手可能已不安全。'))
}

export class Scout{
 constructor(f){
  this.f=f
  this.signature=signature(f.s,f.context)
  this.reset()
 }
 reset(example){
  this.view=newView();this.example=example
  this.batch=null
  this.report=null
  this.budget=null
  this.reference=example?null:this.f.s.buy
  this.confirm=null
  const s=this.s,fields=searchFields(s.goals,this.f.context.db.trade).fields
  this.filters={required:[],level:Math.max(1,...s.goals.map(g=>g.level||1)),minimum:Math.max(0,fields.length-1)}
 }
 get s(){return this.example?.target||this.f.s}
 matches(){return this.signature===signature(this.f.s,this.f.context)}
 live(ctx){
  const now=this.f.state()
  return now.game===2&&now.league===ctx.league&&now.db===ctx.db&&now.market===ctx.market&&this.f.dialog.open
 }
 invalidate(){this.report=null;this.confirm=null}
 cancel(){
  this.f.stop();this.confirm=null;this.f.message('已停止比較。');this.f.draw()
 }
 load(index){
  const f=this.f
  if(f.worker||f.busy)return f.message('請先停止目前的查詢或試算。')
  if(index==null){this.reset();f.message('已回到自己的目標。');f.draw(true);return}
  this.reset(scoutExample(index,f.data))
  this.batch=this.example.scope
  this.run()
 }
 editFilters(next){
  const f=this.f
  f.stop();this.view=newView();this.batch=null;this.invalidate();Object.assign(this.filters,next)
  f.draw();f.message('條件已更新，請重新查詢。')
 }
 async fetch(job){
  const f=this.f,ctx=f.context
  if(f.worker||f.busy)return f.message('請先停止目前的工作。')
  if(!this.live(ctx))return f.message('聯盟已變更，請重新開啟天工。')
  f.stop();this.view=newView();this.batch=null;this.invalidate()
  const ticket=f.ticket
  f.busy=true;f.controller=new AbortController()
  f.message('正在讀取台服掛單及材料成交表…');f.draw()
  try{
   const names=[...scoutMaterials,...this.s.goals.map(g=>g.essence).filter(Boolean)]
   const batch=await fetchForgeListings({...ctx,signal:f.controller.signal},job,names)
   if(ticket!==f.ticket)return
   if(!this.live(ctx))throw Error('聯盟已變更，已捨棄舊回覆。')
   f.stop()
   this.batch=batch
   this.run()
  }catch(e){if(ticket===f.ticket){f.stop();f.message(e.message);f.draw()}}
 }
 async more(){
  const f=this.f,b=this.batch,ctx=f.context
  if(!b?.remaining||f.worker||f.busy)return
  if(!this.live(ctx))return f.message('聯盟已變更，請重新開啟天工。')
  f.stop();this.confirm=null
  const ticket=f.ticket
  f.busy=true;f.controller=new AbortController()
  f.message('正在讀取下一批掛單，已讀結果會保留。');f.draw()
  try{
   const next=await fetchForgePage({...ctx,signal:f.controller.signal},b)
   if(ticket!==f.ticket||this.batch!==b)return
   if(!this.live(ctx))throw Error('聯盟已變更，已捨棄舊回覆。')
   f.stop()
   this.run(next)
  }catch(e){if(ticket===f.ticket){f.stop();f.message(e.message);f.draw()}}
 }
 run(next=null){
  const f=this.f,b=next||this.batch,ctx=f.context
  if(!b||f.worker||f.busy)return
  const target=this.s
  const prices=b.sample?b.prices:{...Object.fromEntries(Object.entries(b.prices).map(([k,v])=>[k,v.price])),...f.s.prices,崇高石:1}
  const cached=next?this.report:null
  const start=cached?this.batch.rows.length:0
  if(!next)this.invalidate()
  const fresh=scoutCandidates({...target,prices:b.sample?prices:f.s.prices},b,f.data,f.special,prices,ctx.db.trade,this.filters,start)
  const candidates=[...(cached?.candidates||[]),...fresh.candidates]
  const review=[...(cached?.review||[]),...fresh.review]
  const w=f.worker=new Worker('./forge-worker.mjs',{type:'module'})
  w.onmessage=({data})=>{
   if(f.worker!==w)return
   if(data.progress){f.message('已比較 '+data.progress+' / '+candidates.length+' 件，可隨時停止。');return}
   f.stop()
   if(data.error||!this.live(ctx)){f.message(data.error||'目前聯盟已變更，已捨棄結果。');f.draw();return}
   this.batch=b
   if(next)this.view.index=0
   this.report={ranked:enrich(data.ranked,candidates,b),candidates,review,prices}
   f.message('半成品比較完成 · 可核對 '+candidates.length+' 件，待確認 '+review.length+' 件。')
   f.draw()
   if(f.page===6)document.querySelector('.fgScoutResult')?.scrollIntoView({block:'start'})
  }
  w.onerror=()=>{if(f.worker===w){f.stop();f.message('比較無法啟動，請重新開啟天工。');f.draw()}}
  w.postMessage({prices,scout:{candidates:fresh.candidates,previous:cached?.ranked,options:{budget:this.budget,buy:this.reference}}})
  f.message('依每件實物的物等與保詞條件比較中…');f.draw()
 }
 take(c,r,preview,predict=false){
  const f=this.f,b=this.batch
  if(f.worker||f.busy||f.trail?.length)return f.message('請先結束其他試算與預演。')
  if(!preview&&b.sample)return
  if(!this.live(f.context))return f.message('已切換聯盟，請重新查詢。')
  if(!preview&&this.confirm!==c.id){
   this.confirm=c.id
   return f.message('再按一次「另開此計畫」會換掉原實物並重設帳本。原計畫可在底材頁復原一次。')
  }
  const money=b.sample?this.report.prices:f.s.prices
  const target=this.s
  const ready=this.report.ranked.filter(x=>x.first==='已達標'&&x.price>0).sort((a,b)=>a.price-b.price)[0]
  const state={...structuredClone(c.state),type:target.type,prices:{...money},unknown:[],weights:{...target.weights},equal:!!target.equal,
   ledger:[],starts:{},stock:b.sample?{}:{...f.s.stock},baseCost:c.price,baseCostSource:(b.sample?'歷史範例':'台服掛價 · '+stamp(b.time))+'，請按實付修正',
   buy:this.reference??ready?.price,buySource:this.reference==null&&ready?(b.sample?'歷史範例':'本批掛單')+'中已達標的最低價':undefined,
   forecastSample:!!b.sample,budget:this.budget!=null&&c.price!=null?Math.max(0,this.budget-c.price):null,
   grade:r.policy?.grade??0,directed:r.policy?.directed??true,chaos:!!r.policy?.chaos,quality:0,mult:1,guided:true,
   supplies:[...new Set([...Object.keys(r.needs),...r.missingPrices])]}
  if(preview){
   f.scoutPaste=f.changedText;f.original=f.s;f.oldPrevious=f.previous;f.oldOrder=f.order;f.oldChosen=f.chosen;f.trail=[f.s];f.previous=null
   f.scoutTrial=true;f.scoutLive=f.live;f.live=b.sample?{}:{...b.prices}
  }else{
   f.previous=structuredClone(f.s);f.live={...b.prices};f.scout=null
  }
  f.s=state;f.order=null;f.chosen=r.first;f.changedText=null;f.word='';f.mode='mods';f.page=1
  f.rescueFirst=r.first;f.prepare();f.change(preview?'候選預演 · 結束即可返回清單，不會變更原計畫。':'已另開計畫，掛單價暫列底價。請核對實物與實付金額。',true)
  if(predict)f.jump(7)
 }
 render(host,card){
  const f=this.f,s=this.s,b=this.batch,r=this.report
  const ctx=f.context,trade=ctx.db.trade
  const {fields,omitted}=searchFields(s.goals,trade)
  const buttons=caseNames.map((name,i)=>btn(name,()=>this.load(i),s.base===name&&!!this.example))
  card.replaceChildren(small('搜尋目標　／　'+(this.example?'範例條件':'當前計畫')),node('h2',s.base))
  for(const g of s.goals)card.append(div('fgMod',small(tag(g)),txt(g.text)))
  if(this.example)card.append(small(this.example.note))
  card.append(small('底材固定，按詞綴階級比較。固定詞、插槽、符文與實際擲值請另行核對。'))
  host.append(row(head('拾璞 · 找半成品'),btn('使用我的目標',()=>this.load(null),!this.example)),
   div('fgOrigin',small('載入上次試算的範例，不會覆寫現有裝備。'),row(...buttons)))
  if(!s.goals.length){
   host.append(txt('先選上方範例，或設定想做的裝備及詞綴。'),btn('設定我的目標',()=>f.jump(0),true));return
  }
  const floor=Math.max(1,...s.goals.map(g=>g.level||1))
  const {job}=scoutQuery(s,ctx.league,trade,this.filters)
  const control=details('查詢條件 · '+s.base+'　物等 ≥ '+this.filters.level+'　至少 '+Math.max(this.filters.required.length,this.filters.minimum)+' / '+fields.length+' 組',
   grid(num('最低物等',this.filters.level,n=>this.editFilters({level:n??floor}),floor,100,1),
    choice('至少符合幾組',Object.fromEntries(Array.from({length:fields.length+1},(_,i)=>[i,i?i+' 組':'不限'])),this.filters.minimum,v=>this.editFilters({minimum:+v}))),
    small('勾選不可缺少的詞。交易站同碼數值會合計，回傳後再逐條核對，當前實物的破裂與保詞不限制新底材。'))
  for(const field of fields){
   const label=field.goals.map(i=>s.goals[i].text).join(' 或 ')
   control.append(check('必備 · '+label,this.filters.required.includes(field.id),v=>{
    const rest=this.filters.required.filter(k=>k!==field.id)
    this.editFilters({required:v?[...rest,field.id]:rest})
   }))
  }
  if(omitted.length)control.append(txt('只在本機核對 · '+omitted.join('、'),'fgWarn'))
  if(!b)control.open=true
  host.append(control)
  const web=btn('查看交易站條件 ↗',()=>{
   if(!window.forgeReview)return go(publicLink(job))
   const link=input('複製台服查詢連結',publicLink(job));link.readOnly=true;control.open=true;control.append(link);link.select()
  })
  host.append(row(...(f.worker||f.busy?[btn('停止搜尋與比較',()=>this.cancel())]:native?[btn('搜尋台服半成品',()=>this.fetch(job),true)]:[]),web))
  if(!native)host.append(small('網頁版可開啟交易站與離線範例。讀取掛單請使用 Windows 版。'))
  if(!b)return
  const nextButton=()=>btn('再取 '+Math.min(10,b.remaining)+' 件',()=>this.more(),true)
  host.append(div('fgScoutResult',node('strong',b.sample?'歷史範例 · 2026-12-29，非即時報價':b.league+' · '+stamp(b.time)),
   small(b.sample?'採用 14:41 範例匯率。可按「搜尋台服半成品」改查現在的價格。':'交易站符合 '+b.total+' 件 · 已查 '+b.offset+' / '+(b.offset+b.remaining)+' 筆，取得 '+b.rows.length+' 件。'+(b.total>b.offset+b.remaining?'本次查詢只比較交易站提供的前 '+(b.offset+b.remaining)+' 筆。':''))))
  if(b.remaining&&!f.worker&&!f.busy)host.append(row(small('沿用本批匯率與條件，續查期限約兩分鐘。'),nextButton()))
  if(!b.rows.length){host.append(txt(b.remaining?'此頁掛單已失效，仍可繼續取下一批。':'本次沒有掛單。放寬至少符合組數後可重新搜尋。'));return}
  const set=(key,v)=>{f.stop();this[key]=v;this.run()}
  host.append(grid(num('含底總預算 Ex',this.budget,v=>set('budget',v)),num('成品對照價 Ex',this.reference,v=>set('reference',v))))
  if(!r){if(!f.worker&&!f.busy)host.append(btn('重算這批掛單',()=>this.run(),true));return}
  const rate=r.prices.神聖石
  if(!b.sample&&(!rate||r.ranked.some(x=>x.missingPrices.length||x.price==null))){
   host.append(row(small('缺漏單價不會用零代替。補入後可重算本批。'),btn('補材料與匯率',()=>{
    f.scoutNeeds=[...new Set(['神聖石','混沌石','機會石',...r.ranked.flatMap(x=>x.missingPrices)])];f.jump(2)
   })))
  }
  host.append(small((rate?'1 D ≈ '+fmt(rate)+' Ex':'缺 D 匯率')+' · '+(s.equal?'等權對照':Object.keys(s.weights).length?'自訂權重':'CoE 社群權重')+'。先列能估含底總額的裝備，保護已達標詞。單次命中率與整輪完成率分開。補救首手按預算內每單位命中率的花費排序。'))
  const showPrice=n=>Number.isFinite(n)&&rate?fmt(n/rate)+' D · '+ex(n):ex(n)
  const {visible,bottom}=viewResults(this,host)
  if(visible.length>1){
   const overview=div('fgOverview',row(head('快速比較'),small('點選可查看完整條件')))
   for(const rec of visible){
    const l=b.rows[rec.id]
    const line=btn('',()=>document.getElementById('fgCandidate'+rec.id)?.scrollIntoView({block:'start'}))
    line.append(node('span',l.item.name||s.base),node('strong',fmt(l.amount)+' '+coin(l.currency)),small(rec.matched+' / '+s.goals.length),
     small(rec.first==='已達標'?'已達標':rec.hardBlocked?'保詞卡位':rec.first||'待核對'))
    const picked=this.view.picks.includes(rec.id)
    const pin=btn(picked?'已選':'選取',()=>togglePick(this,rec.id),picked)
    pin.setAttribute('aria-label',(picked?'取消選取 ':'選取 ')+l.item.name)
    pin.setAttribute('aria-pressed',picked)
    overview.append(div('fgChoice',line,pin))
   }
   host.append(overview)
  }
  for(const rec of visible){
   const c=r.candidates.find(x=>x.id===rec.id),listing=b.rows[rec.id]
   const box=div('fgPick',row(head(listing.item.name||s.base),node('strong',fmt(listing.amount)+' '+coin(listing.currency))),
    small('物等 '+c.state.level+' · 達標 '+rec.matched+' / '+s.goals.length+'　'+(rec.missing.length?'缺 '+rec.missing.join('、'):'所有目標階級已達成')))
   box.id='fgCandidate'+rec.id
   if(rec.hardBlocked)box.append(txt(rec.fit.summary,'fgWarn'))
   if(rec.first&&rec.missing.length&&!rec.hardBlocked)box.append(txt(rec.first,'fgHit'))
   box.append(grid(metric('含底總額',showPrice(rec.total)),metric('單次命中',rec.first==='已達標'?'無須加工':pct(rec.firstP)),metric('整輪完成',rec.direct?'按階級':rec.first==='已達標'?'已達標':pct(rec.rate))))
   if(rec.firstCost!=null&&rec.missing.length)box.append(small('本手材料 '+ex(rec.firstCost)+(c.price!=null?'　／　買入加本手 '+showPrice(c.price+rec.firstCost):'')+(rec.mean!=null?'　／　估計追加 '+ex(rec.mean):'')))
   box.append(small(rec.message))
   if(rec.missingPrices.length)box.append(txt('缺價 · '+rec.missingPrices.join('、'),'fgWarn'))
   const repeat=c.extras.find(x=>x.label===rec.first&&x.repeat!=null)
   if(repeat)box.append(cuts(repeat,c.price,this.budget!=null&&c.price!=null?Math.max(0,this.budget-c.price):null))
   const info=details('核對實物與補救方法')
   if(listing.indexed)info.append(small('第 '+rec.page+' 批 · 刊登於 '+stamp(listing.indexed)))
   for(const g of rec.fit.goals.filter(g=>!g.hit))info.append(div('fgOrigin',txt(g.text),small(g.reason)))
   const other=listing.item.mods.filter(m=>['固定','附魔','增幅'].includes(m.label))
   if(other.length)info.append(small('未計入達標 · '+other.map(m=>m.label+' '+m.text).join(' ／ ')))
   for(const m of c.state.mods)info.append(txt((m.fracture?'破裂 · ':m.desecrated?'褻瀆 · ':'')+tag(m)+'　'+strength(m),s.goals.some(g=>fits(m,g))?'fgHit':''))
   for(const a of rec.repairs)info.append(div('fgOrigin',txt(a.label+'　'+pct(a.p)+' · '+ex(a.cost)),small(a.reason),small(a.warning)))
   if(Object.keys(rec.materials).length)info.append(small('每輪平均用量 · '+Object.entries(rec.materials).map(([k,n])=>k+' × '+fmt(n)).join('、')))
   box.append(info,row(btn(this.view.picks.includes(rec.id)?'取消並排':'加入並排',()=>togglePick(this,rec.id)),btn('帶入預演',()=>this.take(c,rec,true)),...(rec.missing.length&&!rec.hardBlocked?[btn('預測花費',()=>this.take(c,rec,true,true),true)]:[]),...(!b.sample?[btn('另開此計畫',()=>this.take(c,rec,false))]:[])))
   host.append(box)
  }
  if(bottom)host.append(bottom)
  if(b.remaining&&!f.worker&&!f.busy&&visible.length)host.append(row(small('再取掛單後會重新合併排名。'),nextButton()))
  if(r.review.length){
   const box=details('待核對 · '+r.review.length+' 件未列入排名')
   for(const {id,reason} of r.review){
    const l=b.rows[id]
    box.append(div('fgOrigin',txt((l.item?.name||'未知裝備')+'　'+fmt(l.amount)+' '+coin(l.currency)),small(reason),small((l.item?.mods||[]).map(x=>x.text).join(' ／ '))))
   }
   if(!r.ranked.length)box.open=true
   host.append(box)
  }
  host.append(small('每件按實際物等推演，入選策略 128 輪，每輪最多 180 手。缺價或未全數完成時不估完整成本。價格取成交表，手填優先。掛單可能下架。'))
 }
}
