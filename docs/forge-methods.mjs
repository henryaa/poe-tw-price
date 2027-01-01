// 特殊工藝只提供核對與可選情境。p 是 0..1，未知用 null，絕不寫回 s。
// 本機 CoE 1.0.1.1 的深淵與血鍛記錄皆標 1，不能據此假設等權。
import {allowed,eligible,fits,routes,validate} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'
import {seasonActions} from './forge-season.mjs'

export const methodLinks=[
 ['揭露樣本 · 563 次戒指實測','https://www.reddit.com/r/PathOfExile2/comments/1uslcts/'],
 ['揭露分組與版本限制','https://craftgaz.com/guides/desecration/'],
 ['古老與保存良好的骨頭','https://craftgaz.com/guides/preserved-or-ancient-bone/'],
 ['催化倍率 · 社群模型','https://exiledesk.com/en/blog/catalysing-exaltation-multiplier/'],
 ['催化與結晶預兆','Omen'],['精髓效果','Stackable_Currency'],['最小詞等','Minimum_Modifier_Level'],
 ['熔爐標記','Forgemarks'],['升級熔爐標記','Upgrading_Forgemarks'],['鮮血標記','Bloodmarks']
].map(([label,u])=>({label,url:u.startsWith('https:')?u:'https://poe2db.tw/tw/'+u}))

// 只在社群試算可對照的 1–20% 內使用。消耗全部現有品質，非命中率直接乘倍數。
export function catalystModel(quality=20){
 if(!Number.isInteger(quality)||quality<1||quality>20)return null
 return {method:'model',quality,mult:1+quality/5,reason:'催化喜悅之兆消耗全部品質，同標籤相對權重 ×'+(1+quality/5)+'，再重算分母。',
  warning:'社群公式，遊戲未公開倍率。'}
}

const ready=s=>s?.base&&Array.isArray(s.mods)&&Array.isArray(s.goals)&&!s.block&&!s.unknown?.length&&
 !s.corrupted&&!s.mirrored&&!s.unidentified&&!s.sanctified&&Number.isInteger(s.level)&&s.level>0&&s.level<=100
const natural=m=>m&&!m.essence&&!m.veiled&&!m.mark&&!m.forgemark&&!m.season&&!m.genesis&&!m.desecrated
const calibrated=(s,pool)=>!s.equal&&Array.isArray(pool)&&pool.length>0&&
 pool.every(m=>natural(m)&&!m.manual&&Number.isFinite(m.weight)&&m.weight>1&&(!('reference' in m)||m.reference===m.weight))
const missing=s=>s.goals.filter(g=>!s.mods.some(m=>fits(m,g)))

// 0.5 保存良好的鎖骨實測中，畫面有 0、1、2 條一般詞的次數。只取彙總，不收錄第三方原庫。
const counts={P:[1,37,198],S:[4,41,282]}
export function ringReveal(s,pool,goal,options={}){
 if(!ready(s)||s.type!=='Ring'||s.rarity!=='rare'||!natural(goal)||!calibrated(s,pool)||
    validate({...s,goals:[goal]})||s.mods.some(m=>m.veiled||m.desecrated||m.mark||m.forgemark))return null
 const cap=craftLimits(s.base),bone=options.bone??s.bone??'古老的鎖骨',echo=!!(options.echo??s.echo)
 if(s.mods.length!==cap.P+cap.S-1||!allowed(s.mods,goal,cap)||!['古老的鎖骨','保存良好的鎖骨'].includes(bone))return null
 const floor=bone==='古老的鎖骨'?40:0
 if(s.level<floor||!pool.some(m=>m.id===goal.id&&m.level<=s.level&&m.group===goal.group&&m.side===goal.side&&m.tier===goal.tier))return null
 const rows=eligible(pool.filter(m=>m.level<=s.level),s.mods,goal.side,floor,cap)
 const groups=new Map()
 let total=0,hit=0
 for(const m of rows){
  total+=m.weight
  if(fits(m,goal))hit+=m.weight
  groups.set(m.group,(groups.get(m.group)||0)+m.weight)
 }
 if(!hit||!Number.isFinite(total)||groups.size<2)return null
 // 同畫面不重複抽同組。若先抽到同組低階，第二格也無法再補該組。
 const one=hit/total
 let two=one
 for(const [group,w] of groups)if(group!==goal.group)two+=w/total*(hit/(total-w))
 const [zeroN,oneN,twoN]=counts[goal.side],sample=zeroN+oneN+twoN
 const firstP=(oneN*one+twoN*two)/sample,p=echo?firstP*(2-firstP):firstP
 if(!Number.isFinite(p)||p<0||p>1)return null
 return {id:'reveal',label:bone+(echo?' → 深淵迴響之兆':''),method:'model',p,firstP,percent:p*100,
  hit,total,sample,bone,echo,needs:{[bone]:1,...(echo?{'深淵迴響之兆':1}:{})},
  reason:'戒指最後一格 · '+sample+' 次同側揭露樣本。一般詞依社群權重按組不重複抽取。'+(echo?'重骰視為獨立再看一次。':''),
  warning:'舊版 0.5 樣本，未計特殊詞與一般詞之間的交叉排除。'+(floor?'古老鎖骨另假設沿用相同選項數分布，套用最低詞等 40。':'')}
}

// 已標記時直接依重鑄台的可用選項計算，不把血瓶候選數當分母。
function benchRule(s,pool,pending){
 const a=seasonActions(s,pool).find(x=>x.id==='season:reveal')
 if(!a)return []
 const base={id:a.id,label:a.label,needs:a.needs,p:null,method:'unknown',reason:a.reason,warning:a.warning||''}
 if(a.next)return [{...base,method:'fixed',p:1,reason:'已核對升級標記，原詞各升一階。數值仍需重貼實物。'}]
 if(pending.length!==1||pending[0].mark||!calibrated(s,pool)||!a.choices?.length)return [base]
 const index=s.mods.indexOf(pending[0]),goals=missing(s).filter(natural)
 if(!goals.length)return [base]
 let hit=0,total=0
 for(const choice of a.choices){
  const m=choice.next?.mods[index]
  if(!m?.fracture||!(m.weight>0))return [base]
  total+=m.weight
  if(goals.some(g=>fits(m,g)))hit+=m.weight
 }
 return [{...base,method:'model',hit,total,p:hit/total,reason:'同側單標記，依最低詞等及同組排除試算命中任一缺詞。',
  warning:'假設沿用一般詞相對權重。重鑄後會破裂。'}]
}

export function methodRules(s,pool){
 if(!ready(s))return []
 const pending=s.mods.filter(m=>m.mark||m.forgemark)
 if(pending.length)return benchRule(s,pool,pending)
 const out=[],goals=missing(s)
 if(!goals.length)return out
 if(goals.length===1){
  const estimate=ringReveal(s,pool,goals[0])
  if(estimate)out.push(estimate)
  else if(goals[0].veiled)out.push({id:'reveal',label:'褻瀆特殊詞',method:'unknown',p:null,
   reason:'請在靈魂之井核對揭露選項。',warning:'缺少可驗證的特殊詞分布，不能以三選一當成三分之一。'})
 }
 if(goals.some(g=>g.essence)){
  for(const a of routes(s,pool).filter(a=>a.type==='essence')){
   const risk=a.branches.filter(b=>b.remove&&s.goals.some(g=>fits(b.remove,g))).length
   out.push({id:'essence',label:a.label,needs:a.needs,method:'fixed',p:1,
    reason:a.reason+'保證新增指定詞，不保證頂值。',warning:risk?'可能洗掉已達標詞。':'',
    safeP:risk===0?1:risk===a.branches.length?0:null})
  }
 }
 if(['Ring','Amulet'].includes(s.type)&&s.rarity==='rare'&&s.catalyst?.tag&&s.catalyst.name&&
    (s.quality??0)<=20&&calibrated(s,pool)){
  const model=catalystModel()
  for(const a of routes({...s,mult:model.mult},pool).filter(a=>a.cat)){
   const draw=a.branches[0].draw
   out.push({...model,id:'catalyst',label:a.label,needs:a.needs,p:a.p,total:draw.sum,
    hit:draw.hits.reduce((n,v)=>n+v.p*draw.sum,0),warning:model.warning+'以同類品質補至 20% 試算，請核對實際用量。'})
  }
 }
 return out
}
