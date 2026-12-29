// 多詞保守路線。只走新增目標的分支，允許一條保證替換的精髓救回唯一可移除壞詞。
// 未命中且不能安全補救時立即停手。不假設每次加詞都有相同的分母。
import {eligible,allowed,expense,fits,tiers} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'
const spin={P:'左旋',S:'右旋'}
const sideName={P:'前綴',S:'後綴'}
export function chainForecast(s,pool,prices,{limit,budget}){
 const need=s.goals.filter(g=>!s.mods.some(m=>fits(m,g)))
 if(s.rarity!=='rare'||need.length<2||need.length>6||need.some(g=>g.veiled||g.mark||g.season||g.genesis||g.essence&&g.mode!=='replace')||
   need.filter(g=>g.essence).length>1)return []
 const cap=craftLimits(s.base),table=pool.filter(m=>m.level<=s.level)
 const output=[]
 for(const [grade,floor] of [0,35,50].entries())for(const direction of ['','P','S']){
  if(floor>s.level)continue
  let rate=0,repair=0,repairSpend=0,steps=0,firstP=0,nodes=0,first=null,limited=false
  // 記錄每次前進時從哪個累計成本離開，餘量即停手機率。
  const terminal=new Map()
  function flow(cost,delta){
   terminal.set(cost,(terminal.get(cost)||0)+delta)
  }
  flow(0,1)
  const wins=[]
  const materials={},missing=new Set(),example=[]
  const charge=(needs,prob,depth,left,fix=false)=>{
   const value=expense(needs,prices)
   if(!prob||depth>=limit)return null
   if(value==null)for(const name in needs)if(!(prices[name]>0))missing.add(name)
   if(budget!=null&&(value==null||value>left+1e-9))return null
   steps+=prob
   if(fix){repair+=prob;repairSpend+=prob*(value||0)}
   for(const [name,n] of Object.entries(needs))materials[name]=(materials[name]||0)+prob*n
   return left-(value||0)
  }
  function walk(mods,wants,prob,depth,left,path,cost=0){
   if(!wants.length){
    rate+=prob;flow(cost,-prob);wins.push([cost,true,prob])
    if(!example.length)example.push(...path)
    return
   }
   if(depth>=limit||!prob||limited)return
   if(++nodes>600){limited=true;return}
   const ess=wants.find(g=>g.essence)
   const free=['P','S'].filter(k=>mods.filter(m=>m.side===k).length<cap[k])
   const wantSide=direction&&free.length===2?(wants.some(g=>g.side===direction)?direction:wants[0].side):''
   const draws=eligible(table,mods,wantSide,floor,cap)
   const sum=draws.reduce((v,m)=>v+m.weight,0)
   if(!sum)return
   const needs={};if(wantSide)needs[spin[wantSide]+'提升之兆']=1
   needs[tiers[grade]+'崇高石']=1
   const after=charge(needs,prob,depth,left)
   if(after==null)return
   const paid=cost+(expense(needs,prices)??0)
   flow(cost,-prob);flow(paid,prob)
   const label=Object.keys(needs).join(' → ')
   if(!depth)first={label,needs,firstCost:expense(needs,prices)}
   const hits=new Map(),wrong={P:0,S:0}
   for(const m of draws){
    const goal=wants.find(g=>!g.essence&&fits(m,g))
    if(!goal){wrong[m.side]+=m.weight;continue}
    if(!depth)firstP+=m.weight/sum
    // 同族同側、封鎖標籤相同的達標階級，對後續加詞具有相同條件。
    const key=JSON.stringify([m.group,m.side,m.grants,m.blocks])
    if(!hits.has(key))hits.set(key,{m,goal,w:0})
    hits.get(key).w+=m.weight
   }
   for(const {m,goal,w} of hits.values()){
    walk([...mods,m],wants.filter(g=>g!==goal),prob*w/sum,depth+1,after,
     [...path,label+'　→　'+goal.text+' 或更高階'],paid)
   }
   if(!ess||!allowed(mods,ess,cap))return
   const mutable=mods.filter(m=>!m.fracture)
   for(const side of ['P','S']){
    if(!wrong[side]||mutable.some(m=>m.side===side))continue
    const p=prob*wrong[side]/sum
    const bill={}
    if(mutable.length)bill[spin[side]+'結晶之兆']=1
    bill[ess.essence]=1
    const rest=charge(bill,p,depth+1,after,true)
    if(rest==null)continue
    const fixed=paid+(expense(bill,prices)??0)
    flow(paid,-p);flow(fixed,p)
    walk([...mods,ess],wants.filter(g=>g!==ess),p,depth+2,rest,
     [...path,label+'　→　未中，壞詞在'+sideName[side],Object.keys(bill).join(' → ')+'　→　'+ess.text],fixed)
   }
  }
  walk(s.mods,need,1,0,budget??Infinity,[])
  if(!first||limited||!rate)continue
  const valid=!(budget!=null&&missing.size)
  output.push({...first,firstP:Math.min(1,firstP),strategy:'逐詞加權 · '+(direction?sideName[direction]+'優先':'不定向'),
   settled:valid&&!missing.size?[...wins,...[...terminal].filter(([,p])=>p>1e-14).map(([cost,p])=>[cost,false,p])]:undefined,
   method:'exact',rate:valid?Math.min(1,rate):null,steps:valid?steps:null,repair:valid?repair:null,
   repairSpend:valid&&(!repair||!missing.size)?repairSpend:null,materials:valid?materials:{},missing:[...missing],
   spend:valid&&!missing.size?expense(materials,prices):null,chain:valid?example:[],
   reason:'沿用'+(tiers[grade]||'普通')+'崇高石，'+(direction?'兩側都有空位時先定向補'+sideName[direction]+'，該側達標後改補另一側。':'不指定前後綴。')+
    (need.some(g=>g.essence)?'落空後若壞詞是該側唯一可移除詞，且仍缺指定精髓，才用對應結晶預兆與精髓換回目標。':'')+'沒有安全補救時結束本輪。',
   warning:'逐次重算物等、同組及空位。只比較指定階級，不含階內擲值。'})
 }
 return output
}
