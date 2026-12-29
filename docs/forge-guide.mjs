import {craftLimits} from './forge-crafts.mjs'
import {allowed,expense,fits,satisfied} from './forge-engine.mjs'

export const modes={cheap:'省錢',safe:'穩健保詞',fast:'快速完成',season:'賽季優先',merchant:'商人毛利'}
const ordinary=m=>!m.season&&!m.mark&&!m.forgemark&&!m.genesis&&!m.veiled&&!m.essence
export function startOptions(s,pool){
 const goals=s.goals.filter(ordinary)
 const sum=pool.reduce((v,m)=>v+(m.weight||0),0)
 const known=sum&&pool.every(m=>m.weight>0)
 const options=goals.map(g=>{
  const weight=pool.filter(m=>fits(m,g)).reduce((v,m)=>v+(m.weight||0),0)
  return {id:g.id,label:'破裂 · '+g.text,mod:g,share:known?weight/sum:null,mods:[{...g,fracture:true}],rarity:'rare'}
 }).sort((a,b)=>a.share-b.share)
 return [{id:'blank',label:'普通白底',mods:[],rarity:'normal'},...options]
}
// Thresholds are for shopping, not currency commitments. Round only after subtracting stock.
export function shopping(needs,stock={},prices={}){
 const rows=Object.entries(needs).filter(([,n])=>Number.isFinite(n)&&n>0).map(([name,n])=>{
  const count=Math.ceil(n),have=stock[name]||0,buy=Math.max(0,count-have)
  return {name,count,have,buy,total:expense({[name]:buy},prices)}
 })
 return {rows,total:rows.every(m=>m.total!=null)?rows.reduce((sum,m)=>sum+m.total,0):null}
}
export function logCharge(s,a,total,time){
 if(!Number.isFinite(total)||total<=0)return false
 const used={}
 for(const [k,n] of Object.entries(a.needs)){
  if(s.stock?.[k]>0){used[k]=Math.min(s.stock[k],n);s.stock[k]-=used[k]}
 }
 s.ledger.push({label:a.label,needs:a.needs,total,time,used})
 return true
}
export function undoCharge(s){
 const last=s.ledger.pop()
 for(const [k,n] of Object.entries(last?.used||{}))s.stock[k]=(s.stock[k]||0)+n
}
export function reassess(old,next){
 const matches=mods=>satisfied(mods,old.goals)
 const prev=matches(old.mods),now=matches(next.mods)
 return {lost:prev.filter(g=>!now.includes(g)).map(g=>g.text),gained:now.filter(g=>!prev.includes(g)).map(g=>g.text)}
}
export function nextStep(s,a,prices){
 const left=s.goals.filter(g=>!s.mods.some(m=>fits(m,g)))
 const due=a&&expense(a.needs,prices)
 const step=(stage,title,why,page)=>({stage,title,why,page,left})
 if(s.block||s.unknown?.length)return step(0,'先核對實物',s.block||'有未辨識詞綴，暫停操作。',0)
 if(!s.goals.length)return step(0,'選一條想要的詞','在底材與目標搜尋詞綴，點選最低可接受的階級。',0)
 if(s.mods.some(m=>m.forgemark))return step(2,'先完成重鑄','確認全部標記與可能變化，重鑄後重新貼裝。',4)
 if(s.mods.some(m=>m.mark&&!s.goals.some(g=>fits(m,g))))return step(2,'先完成血鍛','在重鑄台核對鮮血標記的實際結果，完成後重新貼裝。',4)
 if(!left.length)return step(4,'已達標，停止投入','確認實物數值、已付材料及售價，收尾工藝另行評估風險。',3)
 if(left.some(m=>m.season||m.mark))return step(2,'核對賽季專屬來源','先選擇對應部位的材料與要替換的詞，普通通貨不能取得指定賽季詞。',4)
 if(left.some(m=>m.veiled))return step(2,'核對褻瀆揭露','到特殊工藝選擇骨材，到打造建議比對揭露結果。',4)
 const stuck=left.filter(g=>!allowed(s.mods,g,craftLimits(s.base)))
 if(!a)return step(1,'檢查起點與保詞',stuck.length?'同組或同側空位不足，先核對保留條件。':'沒有可推薦的下一手，嘗試更換起點。',0)
 if(due!=null&&s.budget!=null&&due>s.budget)return step(3,'本手超過剩餘預算','先比較出售、重買及更便宜的下一手。',3)
 if(due==null)return step(1,'補齊本手價格',a.label+'。請先查價或手填缺少的材料。',2)
 return step(2,a.label,a.reason+(a.risk?' 有失去已達標詞的風險。':'')+(stuck.length?' 尚有 '+stuck.length+' 條目標被同組或空位限制。':''),1)
}
export function protectTransition(before,after){
 if(!after||after.base!==before.base||after.level!==before.level||!Array.isArray(after.mods))return false
 if(before.mods.some(m=>(m.fracture||m.lock&&!m.mark&&!m.forgemark)&&!after.mods.some(n=>n.id===m.id&&(!m.fracture||n.fracture))))return false
 const cap=craftLimits(after.base,after.rarity)
 return cap!=null&&after.mods.every((m,i)=>['P','S'].includes(m.side)&&allowed(after.mods.slice(0,i),m,cap))
}


// 玩家按已揭露的實物逐一比對。多標記的聯合分布未知，不推定揭露順序或等機率。
export function revealOptions(s,pool,season,chosen=[]){
 const pending=s.mods.filter(m=>m.forgemark||m.mark)
 const kept=s.mods.filter(m=>!m.forgemark&&!m.mark)
 const left=[...kept,...chosen]
 const mark=pending[chosen.length]
 if(!mark)return {done:true,mods:left}
 let result
 if(mark.mark)result=season.filter(m=>m.bloodforged&&m.vials?.includes(mark.vial))
 else if(mark.grade===3){
  const from=mark.original
  result=pool.filter(m=>from&&m.group===from.group&&m.tier===from.tier-1)
 }else{
  const legal=pool.filter(m=>ordinary(m)&&m.side===mark.side&&m.level<=s.level&&allowed(left,m,craftLimits(s.base,s.rarity)))
  const best=new Map()
  for(const m of legal)best.set(m.group,Math.max(m.level,best.get(m.group)||0))
  result=legal.filter(m=>m.level>=[0,35,50][mark.grade]||m.level===best.get(m.group))
 }
 const rows=result.filter(m=>m.side===mark.side&&m.level<=s.level&&allowed(left,m,craftLimits(s.base,s.rarity)))
  .map(m=>({...m,fracture:true,lock:true}))
 return {mark,rows}
}
