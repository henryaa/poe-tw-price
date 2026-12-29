import {check,node} from './ui.mjs'
import {btn,row,grid,div,head,small,txt,ex,pct,fmt,num,choice,details} from './forge-controls.mjs'
import {shortlist,marketReference} from './forge-shortlist.mjs'
import {fitReport} from './forge-fit.mjs'

const statuses={all:'全部',ready:'已達標',craft:'可加工',blocked:'保詞卡位',uncertain:'待評估'}
const sorts={rank:'綜合',price:'底價低至高',matched:'達標數優先',total:'含底總額低至高',rate:'完成率優先'}
const at=selector=>document.querySelector(selector)?.scrollIntoView({block:'start'})
const pageSize=10
export function newView(){
 return {index:0,picks:[],filter:'all',sort:'rank',minMatched:0,onePerSeller:false,withinBudget:false,maxPrice:null}
}
export function enrich(rows,candidates,batch){
 const byId=new Map(candidates.map(c=>[c.id,c]))
 return rows.map(r=>{
  if(r.fit)return r
  const c=byId.get(r.id),listing=batch.rows[r.id]
  const fit=fitReport(c.state,c.pool)
  return {...r,fit,hardBlocked:fit.blocked,page:listing.page||1,seller:listing.seller??null}
 })
}
export function togglePick(scout,id){
 const view=scout.view
 if(view.picks.includes(id))view.picks=view.picks.filter(n=>n!==id)
 else if(view.picks.length<3)view.picks.push(id)
 else return scout.f.message('最多並排三件，請先移除一件。')
 scout.confirm=null
 scout.f.draw()
 scout.f.message(view.picks.length?'已選 '+view.picks.length+' 件，可在比較區逐詞核對。':'已取消比較。')
}
function comparison(scout){
 const {batch,report,view}=scout
 const picks=view.picks.map(id=>report.ranked.find(r=>r.id===id)).filter(Boolean)
 const root=div('fgVersus')
 const off=()=>{view.picks=[];scout.f.draw()}
 root.append(row(head('並排比較 · '+picks.length+' / 3'),btn('清空選取',off)))
 if(picks.length<2){
  root.append(small('再選一件可比較每條目標。切換頁次和本機篩選會保留選取。'));return root
 }
 const cols=(...cells)=>{const line=div('fgColumns',...cells);line.style.gridTemplateColumns='repeat('+picks.length+',minmax(0,1fr))';return line}
 const amount=n=>Number.isFinite(n)&&report.prices.神聖石?fmt(n/report.prices.神聖石)+' D':ex(n)
 const names=cols(...picks.map(r=>{
  const item=batch.rows[r.id].item
  return div('fgCompareCell',node('strong',item.name||scout.s.base),small('物等 '+item.ilvl+' · '+r.matched+'/'+scout.s.goals.length),
   btn('移除比較',()=>togglePick(scout,r.id)))
 }))
 names.classList.add('fgCompareNames')
 root.append(names)
 for(const [title,value] of [
  ['底價',r=>amount(r.price)],['含底總額',r=>amount(r.total)],
  ['第一手',r=>r.hardBlocked?'保詞卡位':r.first||'待核對'],
  ['買入加本手',r=>r.first==='已達標'?amount(r.price):r.firstCost!=null&&r.price!=null?amount(r.firstCost+r.price):'待估'],
  ['本手命中',r=>r.first==='已達標'?'無須加工':pct(r.firstP)],
  ['整輪完成',r=>r.direct?'按階級':r.first==='已達標'?'已達標':pct(r.rate)]
 ])root.append(cols(...picks.map(r=>div('fgCompareCell',small(title),txt(value(r))))))
 const priority=i=>picks.some(r=>r.fit.goals[i].blocked)?0:picks.some(r=>!r.fit.goals[i].hit)?1:2
 const goals=[...scout.s.goals.entries()].sort(([i],[j])=>priority(i)-priority(j))
 for(const [i,goal] of goals){
  root.append(txt(goal.text,'fgGoalTitle'),cols(...picks.map(r=>{
   const g=r.fit.goals[i]
   return div('fgCompareCell',txt(g.hit?'達標':g.blocked?'卡位':'待補',g.hit?'fgHit':g.blocked?'fgWarn':''),
    small(g.actual||''),...(!g.hit?[small(g.reason)]:[]))
  })))
 }
 root.append(cols(...picks.map(r=>btn('預演這件',()=>scout.take(report.candidates.find(c=>c.id===r.id),r,true)))))
 return root
}
export function viewResults(scout,host){
 const {f,batch:b,report:r,view:v}=scout
 const {rows,counts,summary}=shortlist(r.ranked,{...v,budget:scout.budget})
 const pages=Math.max(1,Math.ceil(rows.length/pageSize))
 v.index=Math.min(v.index,pages-1)
 const change=(patch,scroll=false)=>{
  scout.confirm=null
  Object.assign(v,{index:0},patch)
  f.message('');f.draw()
  if(scroll)at('.fgShortlist')
 }
 const ref=marketReference(r.ranked)
 const stats=div('fgShortlist')
 const chips=div('fgCounts')
 for(const [key,name] of Object.entries(statuses)){
  const b=btn(name+' '+counts[key],()=>change({filter:key}),key===v.filter)
  b.setAttribute('aria-pressed',key===v.filter)
  chips.append(b)
 }
 stats.append(chips)
 if(ref){
  const source=details('已達標掛價 · '+ref.count+' 位賣家　最低 '+ex(ref.min),
   txt('每位賣家只取最低價，中位數 '+ex(ref.median)+'。只計已讀取且確認達標的實物，未套用下方本機篩選。'+(ref.count<3?'樣本少，僅供核對。':'')),
   btn('用最低掛價比較',()=>{scout.reference=ref.min;scout.run()}))
  stats.append(source)
 }
 const more=details('本機篩選 · 不另查交易站',
  grid(num('底價上限 Ex',v.maxPrice,n=>change({maxPrice:n})),num('至少達標幾條',v.minMatched,n=>change({minMatched:n??0}),0,scout.s.goals.length,1)),
  row(check('每位賣家只看一件',v.onePerSeller,on=>change({onePerSeller:on})),
   check('只看總額可估且在預算內',v.withinBudget,on=>change({withinBudget:on}))),
   small('完成率只比較整輪試算，首手命中率不替代整輪結果。未知賣家各自列出。'))
 const clear=()=>change({...newView(),picks:v.picks})
 stats.append(row(choice('排序',sorts,v.sort,sort=>change({sort})),btn('重設本機篩選',clear)),more,small(summary))
 const pager=()=>row(...(v.index?[btn('前一頁',()=>change({index:v.index-1},true))]:[]),
  small('本機第 '+(v.index+1)+' / '+pages+' 頁'),...(v.index+1<pages?[btn('下一頁',()=>change({index:v.index+1},true))]:[]))
 if(pages>1)stats.append(pager())
 host.append(stats)
 if(v.picks.length){
  if(v.picks.length>1)stats.append(btn('查看並排比較 · '+v.picks.length+' 件',()=>at('.fgVersus')))
  host.append(comparison(scout))
 }
 if(!rows.length&&r.ranked.length)host.append(txt('本機篩選後沒有符合的裝備，可調整條件或重設篩選。','fgWarn'))
 return {visible:rows.slice(v.index*pageSize,(v.index+1)*pageSize),bottom:pages>1?pager():null}
}
