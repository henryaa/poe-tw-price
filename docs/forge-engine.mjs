import {craftLimits} from './forge-crafts.mjs'
// All prices are per piece in Ex. This model never sends input to the game.
export const tiers=['','高階','完美']
export const sideName={P:'前綴',S:'後綴'}
const sides=['P','S'],spin=s=>s==='P'?'左旋':'右旋'
export const fits=(m,g)=>m.side===g.side&&m.group===g.group&&
 (g.season||m.season?!!g.season&&!!m.season&&g.id===m.id:g.mark?m.id===g.id:g.essence?m.id===g.id&&m.essence===g.essence:g.veiled?m.veiled&&m.id===g.id:!m.veiled&&(!m.essence||m.mode==="upgrade")&&(m.mode==="upgrade"?m.id===g.id:m.tier>0&&m.tier<=g.tier))
export const satisfied=(mods,goals)=>goals.filter(g=>mods.some(m=>fits(m,g)))
export function allowed(mods,m,cap=3){
 if(typeof cap==="object")cap=cap[m.side]
 let count=0
 for(const x of mods){
  if(x.group===m.group)return false
  if(x.side===m.side)count++
  if(count>=cap)return false
  if(m.blocks?.length&&x.grants?.length&&m.blocks.some(t=>x.grants.includes(t)))return false
 }
 return cap>0
}
export function expense(needs,prices){
 let cost=0
 for(const [n,k] of Object.entries(needs)){
  if(!k)continue
  if(!Number.isFinite(prices[n])||prices[n]<=0)return null
  cost+=prices[n]*k
 }
 return cost
}
export function validate(s){
 const {mods,goals,rarity,level}=s
 if(s.block)return s.block
 if(!Number.isInteger(level)||level<1||level>100)return '物品等級需要介於 1–100。'
 if(rarity==='rare'&&goals.some(g=>g.mode==='upgrade'&&!mods.some(m=>fits(m,g))))return '此精髓需魔法起手。請改用相同階級的一般詞目標或更換底材。'
 if(mods.some(m=>m.forgemark))return '尚有熔爐標記，請至「賽季與工藝」完成重鑄再貼裝。'
 if(goals.some(g=>g.season&&!mods.some(m=>fits(m,g))))return '賽季專屬詞請至「賽季與工藝」選擇取得方式，普通通貨不會抽到。'
 if(mods.some(m=>m.season&&!m.lock&&!m.fracture))return '賽季專屬詞須保詞，避免當作可重抽的一般詞。'
 if(mods.some(m=>m.mark&&!goals.some(g=>fits(m,g))))return '尚有鮮血標記，請至「賽季與工藝」確認血鍛結果。'
 if(mods.some(m=>m.mark&&!m.lock))return '鮮血標記須保詞。'
 if(mods.filter(m=>m.veiled||m.desecrated).length>1)return '僅支援一條褻瀆詞。'
 if(mods.some(m=>m.fracture&&(m.veiled||m.desecrated)))return '褻瀆詞不能破裂。'
 if(goals.filter(g=>g.mode==='upgrade').length>1)return '升稀有精髓只能選一條，其他請改為一般詞目標。'
 if(goals.some(g=>g.mark&&!mods.some(m=>fits(m,g))))return '血鍛前請先取得相符的鮮血標記，並確認原後綴可替換。'
 if(goals.some(g=>g.veiled&&!mods.some(m=>fits(m,g))))return '指定褻瀆特殊詞請使用揭露比對，沒有可驗證的完整權重。'
 if(goals.some(g=>g.mode==='upgrade'&&mods.some(m=>m.group===g.group&&!fits(m,g))))return '同組詞已佔用，不能直接使用此升階精髓。'
 if(goals.some(g=>g.genesis&&!mods.some(m=>fits(m,g))))return '創生之樹的特殊詞不能用一般通貨補回，請更換起點或移除目標。'
 if(!goals.length)return '先加入至少一條目標。'
 for(const list of [goals,mods]){
  if(new Set(list.map(m=>m.group)).size!==list.length)return '同組詞綴互斥，請核對重複項目。'
  const cap=craftLimits(s.base,list===goals?'rare':rarity)
  if(sides.some(side=>list.filter(m=>m.side===side).length>cap[side]))return '超出此稀有度的前後綴上限。'
  if(list.some(m=>!sideName[m.side]||m.level>level))return '有不符合物等或來源不明的詞綴。'
 }
 for(const m of mods)if(m.lock||m.fracture){
  if(goals.some(g=>g.group===m.group&&!fits(m,g)))return '保留詞擋住同組目標，請調整目標或更換起點。'
  if(mods.filter(x=>(x.lock||x.fracture)&&x.side===m.side&&!goals.some(g=>fits(x,g))).length+
    goals.filter(g=>g.side===m.side).length>craftLimits(s.base)[m.side])return '保留詞佔用必要空位，請調整目標。'
 }
 return ''
}
// 驗證完整輸入後才套用物等、空位、定向及互斥條件。不可藉篩選隱藏缺漏。
function poolError(pool){
 if(!Array.isArray(pool)||!pool.length)return '沒有可用的詞綴權重資料。'
 for(const m of pool)if(!Number.isFinite(m?.weight)||m.weight<=0)
  return '詞池權重缺漏或無效，無法推算。請補齊權重或明確選用等權情境。'
 return ''
}
export function eligible(pool,mods,side,minLevel,cap=3){
 return poolError(pool)?[]:eligibleRows(pool,mods,side,minLevel,cap)
}
// 同組若全低於通貨門檻，保留該組最高可用階級的全部同階條目。
function eligibleRows(pool,mods,side,minLevel,cap){
 const rows=pool.filter(m=>!m.season&&!m.forgemark&&!m.genesis&&!m.essence&&!m.mark&&!m.veiled&&!m.desecrated&&
  (!side||m.side===side)&&allowed(mods,m,cap))
 if(!minLevel)return rows
 const best={P:new Map(),S:new Map()}
 for(const m of rows){
  const group=best[m.side]
  if(!group.has(m.group)||group.get(m.group)<m.level)group.set(m.group,m.level)
 }
 return rows.filter(m=>m.level>=minLevel||best[m.side].get(m.group)===m.level)
}
function draw(pool,mods,side,min,cap,wants,boost){
 const rows=eligibleRows(pool,mods,side,min,cap),cdf=[],hits=new Map()
 let sum=0,hit=0
 for(const m of rows){
  const weight=m.weight*(boost&&m.tags?.includes(boost.tag)?boost.mult:1)
  sum+=weight;cdf.push(sum)
  const g=wants.find(g=>fits(m,g))
  if(g){hit+=weight;hits.set(g,(hits.get(g)||0)+weight)}
 }
 if(!sum||!Number.isFinite(sum))return
 return {sum,hit:hit/sum,hitWeight:hit,rows,cdf,hits:[...hits].map(([goal,w])=>({goal,p:w/sum}))}
}
function pick(d,rng){
 let lo=0,hi=d.cdf.length-1,r=rng()*d.sum
 while(lo<hi){const i=(lo+hi)>>1;if(r<d.cdf[i])hi=i;else lo=i+1}
 return d.rows[lo]
}
const mutableCount=mods=>mods.filter(m=>!m.lock&&!m.fracture&&!m.season).length
export function routes(s,pool,prices={}){
 const error=validate(s),{mods,goals,rarity,level}=s
 if(error||poolError(pool))return []
 pool=pool.filter(m=>m.level<=level)
 if(!pool.length)return []
 const needed=goals.filter(g=>!mods.some(m=>fits(m,g)))
 if(!needed.length)return []
 const capR=craftLimits(s.base),capM=craftLimits(s.base,'magic')
 const actions=[],rare=rarity==='rare',magic=rarity==='magic'
 const add=(type,materials,branches,to,reason,cat=false)=>{
  if(!branches.length)return
  const needs={}
  for(const part of materials)if(part){const [n,q]=Array.isArray(part)?part:[part,1];if(q)needs[n]=(needs[n]||0)+q}
  const risk=branches.filter(b=>b.remove&&goals.some(g=>fits(b.remove,g))).length/branches.length
  const p=branches.reduce((a,b)=>a+(b.p??b.draw?.hit??0),0)/branches.length
  const cost=expense(needs,prices)
  actions.push({type,needs,branches,p,cost,risk,to,cat,reason,
   label:Object.entries(needs).map(([k,v])=>k+(v>1?' ×'+v:'')).join(' → '),
   efficiency:cost!=null&&p>0?cost/p:null})
 }
 const missing=needed.filter(g=>!g.essence&&!g.veiled&&!g.mark)
 const room=side=>mods.filter(m=>m.side===side).length<capR[side]
 const free=sides.filter(room)
 const pools=(currency,to,cap,omen)=>{
  for(const [i,floor] of (to==='magic'?[0,44,70]:[0,35,50]).entries()){
   if(level<floor)continue
   for(const side of ['',...(omen&&free.length===2?free:[])]){
    const mat=[side&&spin(side)+omen+'之兆',tiers[i]+currency]
    const d=draw(pool,mods,side,floor,cap,missing)
    if(!d)continue
    if(d.hit||((!rare||!mutableCount(mods))&&!side&&!i))add('add',mat,[{draw:d}],to,
     currency==='富豪石'?'升稀有並加一詞':(side?'限定'+sideName[side]:'依可用空位加一詞')+(floor?' · 最低詞等 '+floor:''))
    if(rare&&s.type!=='Belt'&&(s.quality||0)<=20&&s.catalyst&&s.mult>1&&s.mult<=100){
     const boosted=draw(pool,mods,side,floor,cap,missing,{tag:s.catalyst.tag,mult:s.mult})
     if(boosted&&boosted.hit>d.hit)add('add',[[s.catalyst.name,20-(s.quality||0)],mat[0],'催化喜悅之兆',mat[1]],
      [{draw:boosted}],to,'先補至 20% 同類品質，啟用預兆再點通貨。品質耗盡 · 假設權重 ×'+s.mult,true)
    }
   }
  }
 }
 if(rare&&free.length&&(missing.length||needed.some(g=>g.mode==='replace')&&!mutableCount(mods)))pools('崇高石','rare',capR,'提升')
 if(magic&&!needed.some(g=>g.mode==='upgrade')){
  if(mods.length<capM.P+capM.S)pools('增幅石','magic',capM,'')
  if(mods.length)pools('富豪石','rare',capR,'加冕')
 }
 if(rarity==='normal')pools('蛻變石','magic',capM,'')
 const mutable=mods.filter(m=>!m.fracture)
 for(const g of needed.filter(g=>g.essence)){
  if(g.mode==='upgrade'&&magic&&mods.length&&allowed(mods,g,capR))add('essence',[g.essence],[{fixed:g,p:1}],'rare','魔法升稀有，保證指定精髓詞')
 }
 if(rare)for(const side of ['',...sides]){
  const removals=mutable.filter(m=>!side||m.side===side)
  if(!removals.length||removals.some(m=>m.lock)||(side&&removals.length===mutable.length))continue
  const omen=type=>side&&spin(side)+type+'之兆'
  const branches=removals.map(remove=>({remove,left:mods.filter(m=>m!==remove)}))
  for(const g of needed.filter(g=>g.mode==='replace')){
   if(branches.every(b=>allowed(b.left,g,capR)))add('essence',[omen('結晶'),g.essence],branches.map(b=>({...b,p:1,fixed:g})),'rare','先移除一詞，再附加精髓詞。')
  }
  const clear=branches.map(b=>({...b,p:+(!goals.some(g=>fits(b.remove,g))&&needed.some(g=>!allowed(mods,g,capR)&&allowed(b.left,g,capR)))}))
  if(clear.some(b=>b.p))add('clear',[omen('廢止'),'無效石'],clear,'rare','成功指騰出目標空位，仍須另行加詞。')
  if(!missing.length||!mods.length)continue
  for(const [i,floor] of [0,35,50].entries()){
   if(level<floor)continue
   const variants=branches.map(b=>({...b,draw:draw(pool,b.left,'',floor,capR,missing)}))
   if(variants.every(b=>b.draw)&&variants.some(b=>b.draw.hit))add('chaos',[omen('抺除'),tiers[i]+'混沌石'],variants,'rare','隨機移除後再新增一詞。定向只控制移除端。')
  }
 }
 return actions.sort((a,b)=>rank(a)-rank(b))
}
function rank(a){
 // Safety first; clear a blocked slot only if adding cannot progress.
 return (a.risk?1e9+a.risk*1e7:0)+(a.type==='clear'?1e6:!a.p?2e6:0)+
  (a.efficiency==null?5e5-a.p*1000:Math.min(499999,a.efficiency))
}
export function step(s,action,rng=Math.random){
 const b=action.branches[Math.floor(rng()*action.branches.length)]
 const mods=s.mods.filter(m=>m!==b.remove)
 if(b.draw||b.fixed)mods.push(b.fixed||pick(b.draw,rng))
 return {...s,mods,rarity:action.to,quality:action.cat?0:s.quality}
}
export function finance({spent=0,baseCost,sale,remaining,buy,resale,budget}){
 const total=[baseCost,spent,remaining].every(Number.isFinite)?baseCost+spent+remaining:null
 const profit=Number.isFinite(sale)&&total!=null?sale-total:null
 const switchCost=[buy,resale].every(Number.isFinite)?buy-resale:null
 const message=remaining==null?'缺少完整路線估算，暫不判定停損。':remaining===0?'已達標，停止投入。':
  Number.isFinite(budget)&&remaining>budget?'剩餘預算低於估算，建議暫停。':
  switchCost!=null&&remaining>switchCost?'賣出半成品再購買的估計支出較低。':
  switchCost!=null?'繼續打造的估計支出較低。':'補入成品買價與半成品可售價可比較停損。'
 return {total,profit,switchCost,message}
}


// 籌星只觀察已執行的操作，不另抽樣。首手沿用本檔 routes / draw 的解析值：
// 普通詞按傳入的社群或自訂權重，清位按可移除分支；外部未註明的機率不從勝率猜測。
const billLabel=bill=>Object.entries(bill).map(([name,n])=>name+(n>1?' ×'+n:'')).join(' → ')
const modLabel=m=>m.actual||m.text||m.label||m.id||m.group
function traceRecorder(s,pool,prices,fixed){
 const first={firstLabel:'',firstP:null,firstClearP:null,firstCost:null,firstNeeds:{},firstKind:''}
 const rounds=[]
 let repair=0,repairSpend=0,misses=0,losses=0,active=false,round
 const diff=(a,b)=>a.filter(g=>!b.includes(g)).map(modLabel)
 return {
  begin(){
   active=false
   round={steps:0,example:[]}
   rounds.push(round)
  },
  opening(bill,reveal){
   if(first.firstLabel)return
   // 褻瀆失敗才產生的清除費不屬於事前確定的首手價格。揭露機率由玩家指定。
   const needs=reveal?{[s.bone]:1,...(s.echo?{'深淵迴響之兆':1}:{})}:bill
   const action=fixed||(!reveal&&routes(s,pool,prices).find(a=>
    Object.keys(a.needs).length===Object.keys(needs).length&&
    Object.keys(a.needs).every(k=>a.needs[k]===needs[k])))
   first.firstNeeds={...needs}
   first.firstLabel=action?.label||billLabel(needs)
   first.firstCost=expense(needs,prices)
   first.firstKind=reveal?'reveal':action?.type||'other'
   // 與籌星的目標命中率一致：清位成功僅表示能繼續做，當手不會新增目標詞。
   if(action?.type==='clear'){
    first.firstP=0
    first.firstClearP=action.p
   }else if(Number.isFinite(action?.p)&&action.p>=0&&action.p<=1)first.firstP=action.p
  },
  record(need,mods,rarity,next,bill,value){
   const left=s.goals.filter(g=>!next.mods.some(m=>fits(m,g)))
   let lost=0
   for(const g of left)if(!need.includes(g))lost++
   const hit=need.length-left.length+lost
   const transition=rarity!==next.rarity
   const clear=next.mods.length<mods.length
   // 必要升階與單純清位不當成抽詞落空，但在補救期間同樣計手數及花費。
   const miss=!hit&&!transition&&!clear
   if(!round.steps&&miss){round.firstMiss=true;round.firstCost=value;round.repairs=0;round.repairMoney=0}
   if(round.firstMiss&&active){round.repairs++;round.repairMoney+=value||0}
   if(active){
    repair++
    if(value==null)repairSpend=null
    else if(repairSpend!=null)repairSpend+=value
   }
   if(miss)misses++
   losses+=lost
   if(round.steps<6){
    const added=next.mods.filter(m=>!mods.includes(m)).map(modLabel)
    const removed=mods.filter(m=>!next.mods.includes(m)).map(modLabel)
    round.example.push({label:!round.steps&&fixed?.label||billLabel(bill),needs:{...bill},cost:value,
     hit,lost,miss,repair:active,transition,clear,added,removed,gained:diff(need,left),lostGoals:diff(left,need),
     before:s.goals.length-need.length,after:s.goals.length-left.length})
   }
   round.steps++
   // 觸發手不計入自己的補救，重複失手也只計一手；淨增加當手仍算補救。
   if(left.length<need.length)active=false
   else if(miss||lost)active=true
   return left
  },
  finish(cost,won){round.cost=cost;round.won=won},
  result(){
   const n=rounds.length
   const failures=rounds.filter(r=>r.firstMiss)
   const mean=fn=>failures.reduce((a,r)=>a+fn(r),0)/failures.length
   const after=failures.length?{count:failures.length,stop:mean(r=>Number(!r.won)),repairs:mean(r=>r.repairs),
    repairSpend:mean(r=>r.repairMoney),cost:mean(r=>r.cost-r.firstCost),steps:mean(r=>r.steps-1)}:null
   const median=rounds.sort((a,b)=>a.steps-b.steps)[(n-1)>>1]
   return {...first,after,settled:rounds.map(({cost,won})=>[cost,won]),repair:repair/n,repairSpend:repairSpend==null?null:repairSpend/n,
    misses:misses/n,losses:losses/n,example:median?.example||[],exampleSteps:median?.steps||0}
  }
 }
}

// 使用固定種子，依當前空位與互斥條件做加權抽樣，不改動傳入的裝備或詞池。
export function simulate(s,pool,prices,{trials=500,limit=1000,seed=1789,budget=null,grade=0,directed=true,first,opening,chaos=false,trace=false}={}){
 const error=poolError(pool)||validate(s)
 if(error)return {error}
 pool=pool.filter(m=>m.level<=s.level)
 if(!pool.length)return {error:'本物等沒有可抽取的詞綴。'}
 const capR=craftLimits(s.base),capM=craftLimits(s.base,'magic')
 const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 const mats={},missing=new Set(),wins=[],tables=new Map(),goals=s.goals
 const restricted=new Map()
 const hasBlocks=pool.some(m=>m.blocks?.length)
 let blocked=0,over=0,timeout=0,spend=0,used=0
 function randomMod(mods,cap,side,floor,boost){
  if(!side){
   const prefix=mods.filter(m=>m.side==='P').length
   if(prefix>=cap.P)side='S'
   else if(mods.length-prefix>=cap.S)side='P'
  }
  const key=[cap.P,cap.S,side,floor,boost].join()
  const cat=boost?{tag:s.catalyst.tag,mult:s.mult}:null
  // 高階通貨若遇封鎖標籤，當前可用的最高階可能已改變，不可沿用空白底材表。
  if(!(floor&&hasBlocks&&mods.some(m=>m.grants?.length))){
   if(!tables.has(key))tables.set(key,draw(pool,[],side,floor,cap,[],cat))
   const d=tables.get(key)
   if(!d)return
   for(let n=0;n<8;n++){
    const m=pick(d,rng)
    if(allowed(mods,m,cap))return m
   }
  }
  // 大權重已佔用時，限制拒絕抽樣次數，直接依單步相同分母抽取。
  const state=key+JSON.stringify(mods.map(m=>[m.side,m.group,m.grants]))
  if(!restricted.has(state)){
   if(restricted.size>=128)restricted.clear()
   restricted.set(state,draw(pool,mods,side,floor,cap,[],cat))
  }
  const small=restricted.get(state)
  return small&&pick(small,rng)
 }
 const roll=a=>a[Math.floor(rng()*a.length)]
 const fixed=opening||(first?routes(s,pool,prices).find(a=>a.label===first):null)
 if(first&&!fixed)return {error:'所選的第一手已不適用，請重新選擇。'}
 const recorder=trace?traceRecorder(s,pool,prices,fixed):null
 for(let i=0;i<trials;i++){
  let {mods,quality=0,rarity}=s,cost=0,pending
  recorder?.begin()
  for(let j=0;;j++){
   const need=pending||goals.filter(g=>!mods.some(m=>fits(m,g)))
   if(!need.length){wins.push(cost);break}
   if(j>=limit){timeout++;break}
   const bill={}
   let next,cat=false,reveal=false
   if(fixed&&!j){
    next=step(s,fixed,rng)
    Object.assign(bill,fixed.needs)
    cat=fixed.cat
   }else{
    const rare=rarity==='rare',normal=rarity==='normal'
    // Finish the side already closest to its goal before exposing more good mods.
    const priority=side=>mods.filter(m=>m.side===side&&goals.some(g=>fits(m,g))).length
    const focus=directed&&rare&&need.some(g=>g.side==='S')&&
      (!need.some(g=>g.side==='P')||priority('S')>=priority('P'))?'S':'P'
    const target=directed&&rare?need.filter(g=>g.side===focus):need
    const special=need.find(g=>g.mode==='upgrade')
    const ess=target.find(g=>g.mode==='replace')
    const open=target.filter(g=>!g.essence&&allowed(mods,g,capR))
    let left=mods.slice(),to=rarity
    const removable=mods.filter(m=>!m.fracture)
    function remove(type,test){
     const options=['',...(directed?sides:[])].map(side=>({side,list:removable.filter(m=>!side||m.side===side)}))
       .filter(o=>o.list.length&&!o.list.some(m=>m.lock||s.keepHits&&(s.protectGoals||goals).some(g=>fits(m,g)))&&o.list.every(m=>test(mods.filter(x=>x!==m))))
     for(const o of options)o.benefit=o.list.filter(m=>!goals.some(g=>fits(m,g))&&target.some(g=>allowed(mods.filter(x=>x!==m),g,capR))).length/o.list.length
     options.sort((a,b)=>b.benefit-a.benefit)
     const opt=options[0]
     if(!opt||!opt.benefit)return false
     if(opt.side)bill[spin(opt.side)+type+'之兆']=1
     const removed=roll(opt.list);left=mods.filter(m=>m!==removed)
     return true
    }
    if(!rare&&!normal&&special&&!allowed(mods,special,capR)){blocked++;break}
    if(!rare&&!normal&&mods.length&&special&&allowed(mods,special,capR)){
     bill[special.essence]=1;left.push(special);to='rare'
    }else if(rare&&s.revealChance>0&&s.revealChance<=100&&s.bone&&s.level>=40&&
      mods.length===capR.P+capR.S-1&&need.length===1&&!need[0].essence&&!mods.some(m=>m.veiled||m.desecrated)&&allowed(mods,need[0],capR)){
     // Scenario input is the chance of the whole reveal, including any echo.
     reveal=true
     bill[s.bone]=1
     if(s.echo)bill['深淵迴響之兆']=1
     if(rng()*100<s.revealChance)left.push({...need[0],desecrated:true})
     else {bill['光明之兆']=1;bill['無效石']=1}
    }else if(rare&&ess&&mods.length&&remove('結晶',rest=>allowed(rest,ess,capR))){
     bill[ess.essence]=1;left.push(ess)
    }else{
     if(rare&&special){blocked++;break}
     let currency=normal?'蛻變石':!rare?(mods.length<capM.P+capM.S&&!special?'增幅石':'富豪石'):'崇高石'
     if(rare&&!open.length&&!(ess&&allowed(mods,ess,capR))){
      if(!remove(chaos?'抺除':'廢止',()=>true)){blocked++;break}
      currency=chaos?'混沌石':'無效石'
     }
     const blue=currency==='蛻變石'||currency==='增幅石'
     const floor=(blue?[0,44,70]:[0,35,50])[grade]
     const idx=s.level>=floor?grade:0
     if(currency==='無效石')bill[currency]=1
     else{
      to=blue?'magic':'rare'
      let side=''
      if(directed&&currency==='崇高石'&&open.length&&sides.every(t=>left.filter(m=>m.side===t).length<capR[t])){
       side=open[0].side;bill[spin(side)+'提升之兆']=1
      }
      if(currency==='崇高石'&&s.type!=='Belt'&&quality<=20&&s.catalyst&&s.mult>1&&s.mult<=100&&open.some(g=>(!side||g.side===side)&&g.tags?.includes(s.catalyst.tag))){
       cat=true
       if(quality<20)bill[s.catalyst.name]=20-quality
       bill['催化喜悅之兆']=1
      }
      bill[tiers[idx]+currency]=1
      const m=randomMod(left,blue?capM:capR,side,idx?floor:0,cat)
      if(!m){blocked++;break}
      left.push(m)
     }
    }
    next={mods:left,rarity:to}
   }
   const value=expense(bill,prices)
   if(recorder&&!j)recorder.opening(bill,reveal)
   if(value==null)for(const k of Object.keys(bill))if(!(prices[k]>0))missing.add(k)
   if(budget!=null&&cost+(value||0)>budget){over++;break}
   if(recorder)pending=recorder.record(need,mods,rarity,next,bill,value)
   cost+=value||0;used++
   for(const [k,v] of Object.entries(bill))mats[k]=(mats[k]||0)+v
   mods=next.mods;rarity=next.rarity
   if(cat)quality=0
  }
  recorder?.finish(cost,pending?.length===0)
  spend+=cost
 }
 const known=!missing.size
 wins.sort((a,b)=>a-b)
 const q=p=>known&&wins.length?wins[Math.ceil(wins.length*p)-1]:null
 if(!known&&budget!=null)return {trials,error:'缺少 '+[...missing].join('、')+' 的價格，無法計算預算成功率。',missing:[...missing]}
 return {...(recorder?{trace:recorder.result()}:{}),trials,blocked,over,timeout,wins:wins.length,rate:known||budget==null?wins.length/trials:null,
  median:q(.5),p90:q(.9),mean:known&&wins.length?wins.reduce((a,b)=>a+b,0)/wins.length:null,
  spend:known?spend/trials:null,steps:used/trials,materials:Object.fromEntries(Object.entries(mats).map(([k,v])=>[k,v/trials])),missing:[...missing]}
}
