// 《籌星》同一起點、同一指定詞的一輪。restart 在上層計，不能混入單輪消耗。
// 使用 forge-rescue 的定向條件、轉抗表和 forge-engine 的底材限制及相對權重。
// https://poe2db.tw/tw/Omen  削切移除最低詞等；光明只移除褻瀆詞。
// https://poe2db.tw/tw/Stackable_Currency  高階、完美混沌與崇高石的最低詞等。
// https://poe2db.tw/tw/Void_Flux  依單抗階級轉換，數值未必相同。
// exact 表示在指定權重與停手規則下逐分支加總，不代表官方公佈的機率。
import {eligible,expense,fits,tiers} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'
import {rescueRoutes} from './forge-rescue.mjs'

const costKnown=x=>Number.isFinite(x)&&x>0
const isVeil=m=>m.veiled||m.desecrated
const validLevel=m=>Number.isInteger(m.level)&&m.level>=1&&m.level<=100
const hasGoal=(m,goals)=>goals.some(g=>fits(m,g))
const plain=m=>!m.genesis&&!m.essence&&!m.season&&!m.forgemark&&!m.mark&&!m.crafted&&!m.veiled
const sourceWarning='依所選詞池相對權重推算至指定階級，不含階內擲值或重買。'
const money=(needs,prices)=>{
 const cost=expense(needs,prices)
 return costKnown(cost)?cost:null
}
const unknown=(needs,prices)=>Object.keys(needs).filter(k=>!costKnown(prices[k]))
const affordable=(cost,budget)=>cost<=budget||cost-budget<=Number.EPSILON*Math.max(cost,budget)*4

// 刪除目標外唯一最低詞後，若新詞仍是唯一最低且不是任何目標，下一次
// 安全削切會回到同一組 left。失敗不是全數可重試，不能按 1 / p 無限重抽。
function kernel(s,pool,goal,left,outcomes){
 const cap=craftLimits(s.base)
 const mutable=left.filter(m=>!m.fracture)
 const threshold=mutable.every(m=>plain(m)&&validLevel(m))?
  Math.min(...mutable.map(m=>m.level)):0
 const available=pool.filter(m=>m.level<=s.level)
 const table=[]
 for(const [grade,floor] of [0,35,50].entries()){
  if(floor>s.level)continue
  const rows=eligible(available,left,'',floor,cap)
  const misses=outcomes?[]:null
  let sum=0,win=0,retry=0
  for(const m of rows){
   sum+=m.weight
   if(fits(m,goal)){win+=m.weight;continue}
   const can=m.level<threshold&&plain(m)&&!m.desecrated&&!m.lock&&!m.fracture&&!hasGoal(m,s.goals)
   if(can)retry+=m.weight
   if(misses)misses.push({mod:m,p:m.weight,retry:can})
  }
  if(!(sum>0&&Number.isFinite(sum)&&win>0))continue
  // 拾金按每次抽取的原始分母計價，未命中分支不得重新正規化。
  if(misses)for(const entry of misses)entry.p/=sum
  const name=tiers[grade]+'混沌石'
  table.push({grade,name,threshold,p:win/sum,q:retry/sum,needs:{'削切之兆':1,[name]:1},misses})
 }
 return table
}

// 首手與續做可以用不同材料，先看整手的錢是否足夠，再算可到達的手數。
function maxRepairs(limit,budget,firstCost,againCost){
 const cap=limit-1
 if(budget==null)return cap
 if(firstCost==null)return null
 if(firstCost>=budget)return 0
 if(againCost==null)return null
 if(!affordable(firstCost+againCost,budget))return 0
 let n=Math.min(cap,Math.floor((budget-firstCost)/againCost))
 if(n<cap&&affordable(firstCost+(n+1)*againCost,budget))n++
 if(n>0&&!affordable(firstCost+n*againCost,budget))n--
 return Math.max(0,n)
}
function geometric(q,n){
 if(n===0||q===1)return n
 if(q===0)return 1
 return -Math.expm1(n*Math.log(q))/(1-q)
}
function single(a,prices,budget){
 const needs={...a.needs},firstCost=money(needs,prices),missing=unknown(needs,prices)
 const base={label:a.label,needs,method:'exact',strategy:'單手停損',repairLabel:'',firstCost,firstP:a.p,missing,repair:0,repairSpend:0,maxRepairs:0,
  reason:a.reason+(a.p===1?'達到指定階級即停。':'只試一手，未中也停手。'),
  warning:(a.warning||'')+' '+(a.verifiedFluxTier?'只比對轉換後階級，確切數值以實物為準。':sourceWarning)+
   (missing.length?'缺少 '+missing.join('、')+' 報價。':'')}
 if(budget!=null&&firstCost==null){
  return {...base,steps:null,materials:{},spend:null,rate:null,warning:'缺價，無法核對首手預算。'+base.warning}
 }
 if(budget!=null&&!affordable(firstCost,budget)){
  return {...base,steps:0,materials:{},spend:0,rate:0,warning:'預算不足以支付首手，尚未消耗材料。'+base.warning}
 }
 return {...base,steps:1,materials:{...needs},spend:firstCost,rate:a.p}
}

function continued(first,a,firstDraw,retry,prices,limit,budget){
 const {firstCost,firstP,needs}=first
 const againCost=money(retry.needs,prices)
 const max=maxRepairs(limit,budget,firstCost,againCost)
 if(max===0)return
 const repairLabel='削切之兆 → '+retry.name
 const missing=[...new Set([...first.missing,...unknown(retry.needs,prices)])]
 const threshold=firstDraw.threshold
 const condition=Number.isFinite(threshold)?'低於詞等 '+threshold:'為唯一可移除詞'
 const warning=(needs['光明之兆']?'先核對唯一褻瀆詞，無效石後確認空位才補崇高。光明之兆僅用一次。':'')+
  '每手重新貼裝，核對遊戲高亮僅指向待替換詞。命中其他目標、並列最低、需動保詞或下一手超支即停。'+sourceWarning+
  (missing.length?'缺少 '+missing.join('、')+' 報價。':'')
 const reason=a.reason+'若未中，僅限新詞'+condition+'且不需保留時，啟用削切之兆再用'+retry.name+
  '。'+(max==null?'請先補齊材料價格。':'本輪至多追加 '+max+' 手。')
 const base={method:'exact',label:a.label,strategy:'補救 · '+repairLabel,repairLabel,needs,firstCost,firstP,missing,reason,warning,
  repairNeeds:retry.needs,repairUnitCost:againCost,canRepair:firstDraw.q,repeat:retry.q,maxRepairs:max}
 if(first.outcomes)base.outcomes={...first.outcomes,first:firstDraw.misses,again:retry.misses}
 if(max==null)return {...base,steps:null,rate:null,spend:null,repair:null,repairSpend:null,materials:{},
  warning:'缺價，無法核對續做預算。'+warning}
 // q0 為首手未中且可繼續的無條件機率。第 j 次補救可到達機率為 q0*q^(j-1)。
 const repair=firstDraw.q*geometric(retry.q,max)
 const materials={...needs}
 for(const [name,n] of Object.entries(retry.needs))materials[name]=(materials[name]||0)+n*repair
 const repairSpend=againCost==null?null:repair*againCost
 return {...base,rate:Math.min(1,firstP+repair*retry.p),steps:1+repair,repair,materials,repairSpend,
  spend:firstCost==null||repairSpend==null?null:firstCost+repairSpend}
}

export function recoveryForecast(s,pool,prices,goal,options={}){
 const {limit=100,budget=null}=options
 if(!Number.isSafeInteger(limit)||limit<1||budget!=null&&(!Number.isFinite(budget)||budget<0)||
    !s||!goal||!Array.isArray(s.goals)||!Array.isArray(s.mods)||!Array.isArray(pool)||
    !goal.group||!['P','S'].includes(goal.side)||!plain(goal)||isVeil(goal)||goal.bloodforged||
    !Number.isInteger(goal.tier)||goal.tier<1||s.goals.some(g=>!g)||
    s.mods.some(m=>!m||fits(m,goal))||pool.some(m=>!m))return []
 prices??={}
 // 本輪只計指定詞。保留其他已中詞，若新擲出其他目標，寧可暫停也不視為可刪。
 const mods=s.mods.map(m=>m.bloodforged?{...m,fracture:true}:
  hasGoal(m,s.goals)&&!m.lock?{...m,lock:true}:m)
 const state={...s,mods,goals:[goal]}
 const routes=rescueRoutes(state,pool,prices),out=[]
 const trusted=!s.equal&&pool.every(m=>!m.manual&&
  (m.reference===undefined||m.reference===m.weight)&&costKnown(m.weight))
 const tables=new Map()
 const outcomes=options.outcomes===true
 for(const a of routes){
  if(!(a.p>0&&a.p<=1))continue // 不將未知權重、未核定的多抗轉換當成等機率。
  if(!trusted&&!a.verifiedFluxTier&&!a.next)continue // 已核定的轉抗階級不依賴普通詞池權重。
  const first=single(a,prices,budget)
  out.push(first)
  const stop=limit===1||first.steps!==1||first.rate===1
  if(stop&&!outcomes)continue
  const light=!!a.needs['光明之兆']
  if(!light&&!a.needs['削切之兆']){
   // 已驗證單一轉抗來源時必定達標。若可轉換詞不唯一，不能臆造剩餘詞。
   const changed=a.next||a.tierNext
   if(outcomes&&changed&&a.p===1){
    const left=s.mods.filter((_,i)=>mods[i]===changed.mods[i])
    if(left.length===mods.length-1)first.outcomes={left,rarity:s.rarity,first:[],again:[]}
   }
   continue
  }
  // 首手合法性已由 rescueRoutes 核實；褻瀆詞只能用光明指定一次。
  if(!tables.has(light)){
   const victim=light?mods.find(isVeil):mods.filter(m=>!m.fracture).sort((x,y)=>x.level-y.level)[0]
   const table=kernel(s,pool,goal,mods.filter(m=>m!==victim),outcomes)
   tables.set(light,{table,left:outcomes?s.mods.filter((_,i)=>mods[i]!==victim):null})
  }
  const {table,left}=tables.get(light)
  const grade=tiers.findIndex(t=>a.needs[t+(light?'崇高石':'混沌石')])
  const start=table.find(x=>x.grade===grade)
  if(!start||Math.abs(start.p-a.p)>1e-12)continue
  if(outcomes)first.outcomes={left,rarity:s.rarity,first:start.misses.map(x=>({...x,retry:false})),again:[]}
  if(stop)continue
  if(!start.q){
   first.reason+='未中時沒有能確認為唯一最低、且不影響其他目標的新詞，不能安全續削。'
   continue
  }
  for(const retry of table){
   const row=continued(first,a,start,retry,prices,limit,budget)
   if(row)out.push(row)
  }
 }
 return out
}
