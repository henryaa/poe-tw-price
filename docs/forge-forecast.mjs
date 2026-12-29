import {validate,routes,simulate,fits} from './forge-engine.mjs'
import {chainForecast} from './forge-chain.mjs'
import {repeatForecast} from './forge-repeat.mjs'
import {recoveryForecast} from './forge-recovery.mjs'

const valid=n=>Number.isFinite(n)&&n>=0
const times=(cost,n)=>n===0?0:valid(cost)&&valid(n)?cost*n:null
const plus=(...ns)=>ns.every(valid)?ns.reduce((s,n)=>s+n,0):null
const unit=(n,r)=>valid(n)&&r>0?n/r:null
const upper=n=>valid(n)?n:Infinity
const miss=(needs,prices)=>Object.keys(needs).filter(k=>needs[k]>0&&!(prices[k]>0))
const locked=(s,m)=>m.lock||m.fracture||s.goals.some(g=>fits(m,g))
const label=([grade,directed,chaos])=>['普通','高階','完美'][grade]+'通貨 · '+(directed?'可定向':'無定向')+' · '+(chaos?'混沌換詞':'無效清位')

// 總花費的期望等於每輪平均花費除以單輪成功率，再加每次失敗重買的淨額。
// 只有每次失敗能以相同淨成本取得完全相同起點，才可作此換算。重買不計為原件補救。
export function completion(row,{restart,spent=0,baseCost,buy}={}){
 const p=row.rate,usable=p>0&&p<=1&&(row.method==='exact'||row.wins>=25)
 const rate=usable?p:null
 const starts=unit(1,rate),resets=starts==null?null:(1-rate)/rate
 const supplies=unit(row.spend,rate),replacement=times(restart,resets)
 const mean=plus(supplies,replacement),total=plus(mean,spent,baseCost)
 const repairs=unit(row.repair,rate),repairCost=unit(row.repairSpend,rate),stepsTotal=unit(row.steps,rate)
 const materialsTotal=Object.fromEntries(Object.entries(row.materials||{}).map(([name,count])=>[name,unit(count,rate)]))
 const confidence=rate==null?null:rate===1?1:Math.ceil(Math.log(.1)/Math.log1p(-rate))
 const saving=valid(buy)&&valid(total)?buy-total:null
 // 第一手必付且命中即結束時，扣除其成本後的無條件期望除以失手機率。
 const failed=row.single&&row.method==='exact'&&row.firstP>0&&row.firstP<1&&rate!=null?1-row.firstP:null
 let afterMiss=failed?{
  cost:valid(mean)&&valid(row.firstCost)?Math.max(0,mean-row.firstCost)/failed:null,
  itemRepairs:unit(row.repair,failed),itemSpend:unit(row.repairSpend,failed),
  repairs:unit(repairs,failed),repairCost:unit(repairCost,failed),resets:unit(resets,failed),
  steps:unit(Math.max(0,stepsTotal-1),failed)
 }:null
 if(row.method==='sample'&&row.after?.count>=25){
  const a=row.after
  const paid=row.spend!=null&&!row.missing?.length
  afterMiss={itemRepairs:a.repairs,itemSpend:paid?a.repairSpend:null,
   cost:plus(paid?a.cost:null,times(plus(restart,mean),a.stop)),
   repairs:plus(a.repairs,times(repairs,a.stop)),resets:times(starts,a.stop),
   steps:plus(a.steps,times(stepsTotal,a.stop)),sample:a.count}
 }
 return {...row,starts,resets,supplies,replacement,mean,total,saving,repairs,repairCost,stepsTotal,materialsTotal,confidence,afterMiss}
}

function order(a,b){
 const band=r=>r.mean!=null?0:r.supplies!=null?1:r.rate>0?2:r.rate===0?3:4
 return band(a)-band(b)||upper(a.mean)-upper(b.mean)||upper(a.supplies)-upper(b.supplies)||(b.rate??0)-(a.rate??0)||
  upper(a.spend)-upper(b.spend)||upper(a.steps)-upper(b.steps)
}
function rawFirst(a,goal){
 // 清位的 p 指騰空，對指定目標的第一手命中率為零。
 if(a.type==='clear')return 0
 if(!goal)return a.p
 return a.branches.reduce((n,b)=>n+(b.fixed?Number(fits(b.fixed,goal)):
  b.draw?.hits.filter(x=>fits(x.goal,goal)).reduce((v,x)=>v+x.p,0)||0),0)/a.branches.length
}
function modelRoll(s,pool,prices,opts,a,policy,trials,seed){
 const [grade,directed,chaos]=policy
 const sim=simulate(s,pool,prices,{opening:a,trace:true,limit:opts.limit,budget:opts.budget,grade,directed,chaos,trials,seed})
 const t=sim.trace||{}
 const missing=sim.missing||miss(a.needs,prices)
 const rate=sim.error?null:sim.rate
 const warning=[sim.error,sim.blocked?'無路 '+sim.blocked+' 輪':'',sim.over?'超支 '+sim.over+' 輪':'',
  sim.timeout?'達手數上限 '+sim.timeout+' 輪':'',!sim.error&&sim.wins<25?'成功樣本不足 25 輪，不外推完成均價。':''].filter(Boolean).join('　')
 return {label:a.label,policy:{grade,directed,chaos},strategy:label(policy),method:'sample',needs:a.needs,
  firstP:a.type==='clear'?0:a.p,firstCost:a.cost,missing,rate,spend:sim.spend??null,
  steps:sim.steps??null,repair:t.repair??null,repairSpend:t.repairSpend??null,
  trials,wins:sim.wins||0,settled:trials>=300&&!missing.length?t.settled:undefined,materials:sim.materials||{},example:t.example,after:t.after,misses:t.misses,losses:t.losses,
  reason:a.reason+'。未命中先核對同組與空位，'+(chaos?'卡位時改用混沌石換詞':'卡位時先以無效石清位再補')+'，'+
    (directed?'必要時配合定向預兆。':'不加定向預兆。')+'遇到可能移除受保護詞的操作就停。',warning}
}
function samplePlans(s,pool,prices,opts,actions,exact,progress){
 // 先廣搜，再用獨立種子重測。策略相同且有解析式的重試不再拿短期抽樣低價競爭。
 const initial=new Set()
 for(const kind of ['add','clear','chaos','essence']){
  const a=actions.find(x=>x.type===kind)
  if(a)initial.add(a)
 }
 const starts=[...new Set([...initial,...actions.slice().sort((a,b)=>b.p-a.p).slice(0,2),...actions])].slice(0,8)
 const choices=[[0,false,false],[0,true,false],[0,true,true],[1,false,true],[1,true,false],[1,true,true],[2,true,true],[2,true,false]]
 const screened=[]
 for(const [i,a] of starts.entries()){
  if(a.p===1&&a.type!=='clear'&&opts.single)continue
  if(opts.single&&exact.some(r=>r.label===a.label&&r.rate>=1-1e-10&&r.spend!=null))continue
  const variants=[]
  for(const plan of choices){
   if(plan[0]===1&&s.level<35||plan[0]===2&&s.level<50)continue
   const trial=modelRoll(s,pool,prices,opts,a,plan,12,681)
   const score=trial.rate>0&&trial.spend!=null&&(trial.rate===1||valid(opts.restart))?
    (trial.spend+(1-trial.rate)*(opts.restart||0))/trial.rate:null
   variants.push({a,plan,trial:{...trial,mean:score}})
   if(opts.limit===1||trial.firstCost==null&&opts.budget!=null)break
  }
  variants.sort((x,y)=>order(x.trial,y.trial))
  if(variants.length)screened.push(variants[0])
  progress?.('初篩首手 '+(i+1)+' / '+starts.length)
 }
 screened.sort((x,y)=>order(x.trial,y.trial))
 const selected=screened.slice(0,5),trials=Math.max(300,Math.min(1000,Math.floor(850000/Math.max(1,selected.length)/opts.limit)))
 const out=[]
 for(const [i,{a,plan}] of selected.entries()){
  progress?.('複核路線 '+(i+1)+' / '+selected.length+' · 各 '+trials+' 輪')
  const row=modelRoll(s,pool,prices,opts,a,plan,trials,339271)
  // 單手即終止的策略應使用解析式。避免抽樣誤差讓同一首手出現兩個成本。
  if(opts.single&&row.steps===1&&exact.some(r=>r.label===row.label&&r.steps===1))continue
  out.push(row)
 }
 return out
}
export function forecast(s,pool,prices,options={},progress){
 const stop=error=>({error,rows:[]})
 if(!s||s.unknown?.length||s.block||s.corrupted||s.mirrored||s.sanctified||s.unid)return stop(s?.block||'請先核對實物。')
 if(!s.goals.length)return stop('請先設定目標詞。')
 const outstanding=s.goals.filter(g=>!s.mods.some(m=>fits(m,g)))
 const chosen=options.target==null?null:s.goals[options.target]
 if(options.target!=null&&!chosen)return stop('指定詞已變更，請重新選擇。')
 if(!outstanding.length||chosen&&!outstanding.includes(chosen))return {done:true,rows:[]}
 const goal=chosen||(outstanding.length===1?outstanding[0]:null)
 const opts={...options,continuous:options.continuous??(options.limit==null&&options.budget==null),limit:options.limit??300,single:!!goal}
 if(!Number.isInteger(opts.limit)||opts.limit<1||opts.limit>1000)return stop('手數須為 1–1000。')
 for(const k of ['budget','restart','baseCost','spent','buy'])if(opts[k]!=null&&!valid(opts[k]))return stop('請核對花費及預算。')
 if(s.equal||pool?.some(m=>m.manual))return stop('要按社群機率預測，請先還原社群權重。')
 if(!pool?.length||pool.some(m=>!Number.isFinite(m.weight)||m.weight<=0))return stop('普通權重缺漏，請補齊再算。')
 const model={...s,protectGoals:s.goals,catalyst:null,mult:1,revealChance:null,goals:goal?[goal]:s.goals,keepHits:true,mods:s.mods.map(m=>locked(s,m)?{...m,lock:true}:m)}
 const issue=validate(model)
 if(issue)return stop(issue)
 const actions=routes(model,pool,prices).filter(a=>!a.risk)
 let rows=goal?[]:chainForecast(model,pool,prices,opts)
 if(goal){
  const full={...model,goals:s.goals}
  rows=[...repeatForecast(full,pool,prices,goal,opts),...recoveryForecast(full,pool,prices,goal,opts)]
  for(const a of actions){
   const p=rawFirst(a,goal)
   if(!p||rows.some(r=>r.label===a.label&&r.steps===1&&r.rate===p))continue
   const missing=miss(a.needs,prices),over=opts.budget!=null&&a.cost!=null&&a.cost>opts.budget
   // 多種可移除詞會產生不同的整件，不能僅憑新增詞合併估價。
   const b=a.branches.length===1?a.branches[0]:null
   const outcomes=opts.outcomes&&b?.draw&&p<1?{left:b.left||model.mods,rarity:a.to,again:[],
    first:b.draw.rows.filter(m=>!fits(m,goal)).map(mod=>({mod,p:mod.weight/b.draw.sum,retry:false}))}:undefined
   rows.push({outcomes,label:a.label,method:'exact',strategy:'單手停損',needs:a.needs,firstP:p,firstCost:a.cost,
    reason:a.reason+(p<1?'。未命中即停止本輪，不在這件上繼續消耗。':'。命中後停止。'),
    warning:over?'本手超出預算。':'',steps:over?0:1,spend:over?0:a.cost,materials:over?{}:a.needs,missing,
    rate:over?0:opts.budget!=null&&missing.length?null:p,repair:0,repairSpend:0})
  }
 }
 if(opts.limit>1||!goal)rows.push(...samplePlans(model,pool,prices,opts,actions,rows,progress))
 if(!rows.length)return stop('沒有能保住現有目標的推算路線。請檢查同組、空位、特殊來源或換底材。')
 const ranked=rows.map(r=>completion({...r,single:!!goal},opts)).sort(order)
 const missing=[...new Set(ranked.flatMap(r=>r.missing||[]))]
 return {rows:ranked,missing,goal:goal?.text,limit:opts.limit,scope:chosen?'指定詞':'整件',target:options.target,
  comparable:ranked.filter(r=>r.mean!=null).length,simulation:ranked.some(r=>r.method==='sample')}
}
