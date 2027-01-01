// 單手比較與多步推薦分開。預兆效果 https://poe2db.tw/tw/Omen
// 均勻的「同類」採共用標籤情境，大幅提升按先後兩抽推算，均非官方分布。
import {allowed,eligible,expense,fits,tiers,validate} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'
import {markRoutes} from './forge-plan.mjs'

export function branchOdds(a){
 return a.branches.map(({draw,p,remove,fixed})=>({
  remove,fixed,p:p??draw?.hit,hitWeight:draw?.hitWeight,sum:draw?.sum,
  rows:draw?.rows.length
 }))
}
function distribution(rows,match){
 let sum=0,hitWeight=0
 for(const m of rows){
  sum+=m.weight
  if(match(m))hitWeight+=m.weight
 }
 if(sum>0&&Number.isFinite(sum))return {sum,hitWeight,p:hitWeight/sum}
}
// 同組及空位隨第一抽改變，第二抽的分母也會變。不能用兩次獨立抽取近似。
function twice(pool,mods,first,cap,floor,match){
 const one=distribution(first,match)
 if(!one)return
 let p=0,both=0
 const seen=new Map()
 for(const m of first){
  const key=JSON.stringify([m.side,m.group,m.grants])
  if(!seen.has(key)){
   const second=eligible(pool,[...mods,m],'',floor,cap)
   seen.set(key,distribution(second,match))
  }
  const two=seen.get(key)
  if(!two)return
  const weight=m.weight/one.sum
  p+=weight*(match(m)?1:two.p)
  if(match(m))both+=weight*two.p
 }
 return {p:Math.min(1,p),both:Math.min(1,both),first:one}
}
export function otherOdds(s,pool,prices={}){
 if(s.unknown?.length||s.corrupted||s.mirrored||s.sanctified||s.unid||validate(s)||
   !pool?.length||pool.some(m=>!Number.isFinite(m.weight)||m.weight<=0))return []
 const {mods,goals,level,rarity}=s,cap=craftLimits(s.base)
 const rare=rarity==='rare'
 const missing=goals.filter(g=>!mods.some(m=>fits(m,g)))
 if(!missing.length||!rare&&!(rarity==='magic'&&mods.length&&!missing.some(g=>g.mode==='upgrade')))return []
 const out=[],match=m=>missing.some(g=>fits(m,g))
 const add=(kind,needs,odds,reason)=>out.push({kind,needs,label:Object.keys(needs).join(' → '),cost:expense(needs,prices),...odds,reason})
 const normal=pool.filter(m=>m.level<=level)
 const tags=new Set(mods.flatMap(m=>m.tags||[]))
 const canMatch=tags.size&&mods.every(m=>Array.isArray(m.tags)&&!m.mark&&!m.forgemark&&!m.season&&!m.crafted)
 const room=cap.P+cap.S-mods.length
 if(room)for(const [index,floor] of [0,35,50].entries()){
  if(floor>level)continue
  const first=eligible(normal,mods,'',floor,cap)
  const currency=tiers[index]+(rare?'崇高石':'富豪石')
  if(canMatch){
   const same=first.filter(m=>m.tags?.some(t=>tags.has(t)))
   const omen=rare?'均勻喜悅之兆':'均勻加冕之兆'
   for(const side of ['',...(rare&&same.some(m=>m.side==='P')&&same.some(m=>m.side==='S')?['P','S']:[])]){
    const d=distribution(same.filter(m=>!side||m.side===side),match)
    if(!d?.p)continue
    const needs=side?{[(side==='P'?'左旋':'右旋')+'提升之兆']:1}:{}
    add('same',{...needs,[omen]:1,[currency]:1},d,'假設與現有詞共用任一標籤，每個階級只計一次。請確認聯盟可取得及預兆能併用。')
   }
  }
  if(rare&&room>=2&&first.some(match)){
   const d=twice(normal,mods,first,cap,floor,match)
   if(d?.p)add('double',{'大幅提升之兆':1,[currency]:1},d,'逐次重算空位、互斥和權重。一次填兩格，可能擋住其他目標。')
  }
 }
 if(!rare)return out
 const mutable=mods.filter(m=>!m.fracture)
 const hit=m=>goals.some(g=>fits(m,g))
 if(mutable.length>=2&&!mutable.some(m=>m.lock||m.season||m.genesis)){
  let sum=0,hitWeight=0,loss=0
  for(const [i,a] of mutable.entries())for(const b of mutable.slice(i+1)){
   const left=mods.filter(m=>m!==a&&m!==b)
   sum++
   if(hit(a)||hit(b))loss++
   else if(missing.some(g=>!allowed(mods,g,cap)&&allowed(left,g,cap)))hitWeight++
  }
  if(hitWeight)add('clear',{'大幅廢止之兆':1,'無效石':1},{sum,hitWeight,p:hitWeight/sum,risk:loss/sum},'假設每對可移除詞等機率，清位成功須保住達標詞並解除至少一個阻擋。')
 }
 if(!mods.some(m=>m.fracture||m.forgemark||m.mark||m.season)){
  const eligibleMods=mods.filter(m=>!m.veiled&&!m.desecrated)
  const sum=eligibleMods.length,hitWeight=eligibleMods.filter(hit).length
  if(sum>=4&&hitWeight)add('fracture',{'破裂石':1},{sum,hitWeight,p:hitWeight/sum},'假設每條可破裂詞等機率，命中已達標詞。')
  for(const a of markRoutes(s,normal,prices,!!s.modelMarks)){
   const sum=a.markTotal,hitWeight=a.markHit
   out.push({kind:'mark',label:a.label,needs:a.needs,cost:a.cost,reason:sum?'單一標記，假設沿用同側普通權重。重鑄後會破裂。':'升一階並破裂，請核對實際預覽。',sum,hitWeight,p:sum?hitWeight/sum:1})
  }
 }
 return out
}
