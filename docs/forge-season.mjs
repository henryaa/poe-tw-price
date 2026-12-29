import {bloodRows,bloodClasses,seasonBases,legacyNames} from './forge-season-data.mjs'
import {craftLimits} from './forge-crafts.mjs'
import {allowed} from './forge-engine.mjs'

const wiki='https://poe2db.tw/tw/'
export const seasonLinks=[
 ['熔爐標記與錠材','Forgemarks'],['升級熔爐標記','Upgrading_Forgemarks'],
 ['通貨最低詞綴等級','Minimum_Modifier_Level'],['鮮血標記與四種血瓶','Bloodmarks'],
 ['桑古爾精髓','Essence_of_the_Sanguar'],['血縛精髓','Bloodbound_Essence'],
 ['征服者賽季材料','Conquerors_of_Wraeclast_league'],['重鑄材料更名','Version_1.0.0C']
].map(([label,key])=>({label,url:wiki+key})).concat([
 {label:'PoB 2 v0.28.0 血鍛詞表',url:'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.28.0/src/Data/ModBloodmarked.lua'},
 {label:'Craft of Exile 2 部位交叉核對',url:'https://beta.craftofexile.com/?game=poe2'}
])
const vials=['科馬凱','艾爾德拉','瑞瑟瓦','瑟薇拉'].map(x=>x+'的血瓶')
const bases=new Map(Object.entries(seasonBases).flatMap(([key,list])=>list.map(x=>[x,key])))
const martial=new Set(['One Hand Sword','Two Hand Sword','One Hand Axe','Two Hand Axe','One Hand Mace',
 'Two Hand Mace','Spear','Bow','Crossbow','Warstaff','Dagger','Flail','Talisman','Trap'])
const armour=new Set(['Helmet','Gloves','Body Armour','Boots','Shield','Focus'])
const names=[
 ['腥紅鐵錠','緋紅鐵錠','君王鐵錠','腥紅樹脂'],
 ['鮮紅皮革','無救皮革','不死皮革','腥紅絲綢'],
 ['朱紅金錠','燦燿金錠','永恆金錠','腥紅潤油']
]
const slot=['武器','護甲','飾品']
const titles=['熔爐標記','高階熔爐標記','完美熔爐標記','升階熔爐標記']
const floor=[1,35,50,1],ceil=[64,100,100,35]
const valid=n=>Number.isInteger(n)&&n>=1&&n<=100
const side=m=>m.side==='P'?'前綴':'後綴'
const describe=m=>side(m)+' · '+(m.actual||m.text||m.id)
// 進階貼裝沿用精髓資料中的細分類，主窗則使用裝備資料的大類。
const family=type=>['Buckler','TowerShield','CrestShield','Targe'].includes(type)?'Shield':type==='TrapTool'?'Trap':type
function category(type){
 type=family(type)
 if(type==='Ring'||type==='Amulet')return 2
 if(armour.has(type)||type==='Belt')return 1
 if(martial.has(type)||['Staff','Sceptre','Wand','Quiver','Claw','Casting Staff'].includes(type))return 0
 return -1
}
function subtype(type,base){
 type=family(type)
 if(type==='Staff')return !base?'Casting Staff':['Warstaff','Casting Staff'].includes(bases.get(base))?bases.get(base):null
 if(type==='Body Armour')return !base?'Chest8':bases.get(base)?.startsWith('Chest')?bases.get(base):null
 return type
}
function describeRoll(label,min,max){
 return label.replace('#',min===max?String(min):min+'～'+max)
}
function effect(id,group,level,label,min,max,tradeId,info){
 const text=describeRoll(label,min,max)
 return {id,group,level,side:'S',season:true,lock:true,weight:0,tags:[],tier:1,label,min,max,text,tradeId,
  parts:[{label,text,min,max,tradeId,bounds:label.includes('#')?[[min,max]]:[]}],...info}
}
// CoE / PoB 記錄的是詞等 63。編年史的 50 是角色需求等級，並非物等。
// 未證實低物等能否套用，故只對物等達到詞等者列舉。
function essenceFor(kind,level){
 if(level<63)return
 if(kind==='Casting Staff'||kind==='Wand')
  return effect('EssenceVampireCorruptedBloodWithEmpoweredSpells1','CorruptedBloodOnEmpoweredSpellHit',63,
   '賦能法術擊中時施加等同於造成傷害#%的腐化之血',20,30,'',{seasonEssence:'桑古爾精髓'})
 if(martial.has(kind))
  return effect('EssenceVampireCorruptedBloodWithCriticalHits1','LocalCorruptedBloodOnCrit',63,
   '以此武器造成的暴擊會於擊中時施加等同於#%造成傷害的腐化之血',21,27,'',{seasonEssence:'血縛精髓'})
}
export function seasonMods(type,level,base){
 if(!valid(level))return []
 const kind=subtype(type,base)
 if(!kind||!Object.hasOwn(bloodClasses,kind))return []
 const mods=[],ess=essenceFor(kind,level)
 if(ess)mods.push(ess)
 if(level<65)return mods
 for(const index of bloodClasses[kind]){
  const [id,group,which,code,label,min,max]=bloodRows[index]
  const mark={bloodforged:true,fracture:true,vials:which.map(i=>vials[i])}
  if(id==='ConquerorsBeltMagebloodLegacy1'){
   // 這些是枚舉值，不能把 1 至 14 解讀成數值階級或機率。
   legacyNames.forEach((name,i)=>mods.push(effect(id+':'+(i+1),group,65,name,1,1,
    'fractured.stat_264262054|'+(i+1),{...mark,legacy:true})))
  }else mods.push(effect(id,group,65,label,min,max,code?'fractured.stat_'+code:'',mark))
 }
 return mods
}

function ordinary(m){
 return !m.genesis&&!m.veiled&&!m.desecrated&&!m.essence&&!m.season&&!m.forgemark&&!m.mark&&!m.fracture
}
function promote(m,pool){
 if(!m||!ordinary(m)||!(m.tier>1))return
 const rows=pool.filter(x=>x.group===m.group&&x.side===m.side&&x.tier===m.tier-1)
 return rows.length===1?rows[0]:undefined
}
function forgeMarker(m,mods,grade,cat){
 const start='forge:'+m.side+':'
 let n=mods.length
 while(mods.some(x=>x.id===start+n))n++
 const id=start+n,upgrade=grade===3
 return {id,group:upgrade?m.group:id,side:m.side,level:floor[grade],grade,forgemark:true,
  original:upgrade?m:undefined,lock:true,weight:0,tags:[],tradeId:'explicit.forgemarked|'+(upgrade?17+cat:1+3*cat+grade),
  text:titles[grade]+' ('+slot[cat]+')'+(upgrade?' · '+m.text:'')}
}
function bloodMarker(vial){
 const i=vials.indexOf(vial)
 return {id:'blood'+i,group:'Bloodmark',side:'S',level:65,weight:0,tags:[],mark:true,
  tradeId:'explicit.forgemarked|'+(11+i),vial,text:vial.replace('血瓶','鮮血標記'),lock:true}
}
const replace=(s,old,m)=>({...s,mods:s.mods.map(x=>x===old?m:x)})
const seal=m=>({...m,fracture:true,lock:true})
const validGrade=(level,g)=>Number.isInteger(g)&&level>=floor[g]&&level<=ceil[g]

function bench(s,pending,pool,results){
 const id='season:reveal',n=pending.length
 const head={id,label:'重鑄台 · 一次揭露 '+n+' 個標記',needs:{},
  reason:'重鑄完成後結果成為破裂詞，無法再標記。請先標完所有打算替換的詞。'}
 const ordinaryMarks=pending.filter(m=>m.forgemark)
 const upgrades=ordinaryMarks.filter(m=>m.grade===3)
 const nextTier=upgrades.map(m=>promote(m.original,pool))
 if(nextTier.some((m,i)=>!m||m.side!==upgrades[i].side))
  return {...head,warning:'找不到唯一可用的上一階，請依遊戲預覽核對。'}
 if(n===upgrades.length){
  return {...head,reason:'原詞各提升一階並破裂，數值以遊戲重鑄結果為準。',
   next:{...s,mods:s.mods.map(m=>upgrades.includes(m)?seal(nextTier[upgrades.indexOf(m)]):m)}}
 }
 if(n>1)return {...head,warning:'包含隨機結果，請一次重鑄並核對所有標記。不得逐條重鑄或沿用未揭露標記。'}
 const mark=pending[0],left=s.mods.filter(x=>x!==mark)
 const candidates=mark.mark?results.filter(m=>m.bloodforged&&m.vials.includes(mark.vial)):pool
 const legal=candidates.filter(m=>m.side===mark.side&&allowed(left,m,craftLimits(s.base,s.rarity)))
 // 最低詞等不讓整個詞族消失，例外保留同組最高可用詞等。
 const best=new Map()
 for(const m of legal)best.set(m.group,Math.max(m.level,best.get(m.group)||0))
 const choices=legal.filter(m=>mark.mark||m.level>=floor[mark.grade]||m.level===best.get(m.group))
  .map(m=>({label:describe(m),next:replace(s,mark,seal(m))}))
 return {...head,choices,warning:choices.length?'隨機揭露，清單供核對已出現的結果。不能指定結果，未提供機率。':'缺少適用結果，請覆核後重新貼裝。'}
}

export function seasonActions(s,pool=[]){
 const {type,level,mods,rarity}=s||{},cat=category(type)
 if(cat<0||!valid(level)||!['rare','magic'].includes(rarity)||!Array.isArray(mods)||!mods.length||
  s.unknown?.length||s.corrupted||s.mirrored||s.sanctified||s.unidentified)return []
 const cap=craftLimits(s.base,rarity)
 if(mods.some((m,i)=>!['P','S'].includes(m.side)||!allowed(mods.slice(0,i),m,cap)))return []
 const actions=[],pending=mods.filter(m=>m.forgemark||m.mark)
 const fractured=mods.some(m=>m.fracture||m.bloodforged)
 const results=seasonMods(type,level,s.base)
 const usableVials=[...new Set(results.flatMap(m=>m.vials||[]))]
 const standard=pool.filter(m=>ordinary(m)&&m.level<=level)
 if(pending.some(m=>m.mark?(m.side!=='S'||!usableVials.includes(m.vial)):!validGrade(level,m.grade))||
    pending.filter(m=>m.mark).length>1||pending.length&&fractured)return []
 if(pending.length)actions.push(bench(s,pending,standard,results))
 if(!fractured){
  for(const [index,m] of mods.entries()){
   if(m.lock||m.forgemark||m.mark||m.desecrated||m.veiled||m.season)continue
   const warning=m.genesis?'失去創生特殊詞後，普通通貨無法補回。':'選定原詞會被替換，重鑄後無法更改破裂詞。'
   for(const grade of [0,1,2,3]){
    if(!validGrade(level,grade))continue
    const better=grade===3&&promote(m,standard)
    if(grade===3&&!better)continue
    const material=names[cat][grade]
    const marker=forgeMarker(m,mods,grade,cat)
    actions.push({id:'season:mark:'+index+':'+grade,label:material+' · '+describe(m),needs:{[material]:1},
     reason:better?'標記此詞，重鑄時升為 T'+better.tier+' · '+better.text:
      titles[grade]+'，重鑄後從同側一般詞池抽出破裂詞。'+(grade?'最低詞等 '+floor[grade]+'，整組被排除時保留最高可用階。':''),
     warning:better?'升階後會破裂。請先核對遊戲中的升階預覽。':warning,next:replace(s,m,marker)})
   }
   if(m.side==='S'&&!pending.some(x=>x.mark)){
    for(const vial of usableVials){
     const count=results.filter(x=>x.vials?.includes(vial)).length
     actions.push({id:'season:blood:'+index+':'+vial,label:vial+' · '+describe(m),needs:{[vial]:1},
      reason:'替換一條後綴，每件僅一個鮮血標記。此瓶有 '+count+' 個可核對結果，重鑄時隨機揭露。',warning,next:replace(s,m,bloodMarker(vial))})
    }
   }
  }
 }
 const essence=results.find(m=>m.seasonEssence)
 if(essence&&rarity==='rare'&&!pending.length&&!mods.some(m=>m.group===essence.group)){
  const removable=mods.filter(m=>!m.fracture)
  // 精髓不可指定移除。保詞或滿後綴無法保證合法的任一分支，皆不做可套用的預演。
  if(removable.length&&removable.every(m=>!m.lock&&!m.veiled&&!m.desecrated&&!m.season&&
   allowed(mods.filter(x=>x!==m),essence,cap))){
   const name=essence.seasonEssence
   actions.push({id:'season:essence',label:name+' · '+essence.text,needs:{[name]:1},
    reason:'隨機移除一詞，加入指定後綴。僅列出移除結果可完整核對的情況。',
    warning:'無法指定移除哪一詞。請先核對所有可能損失，再依遊戲結果重貼。',
    choices:removable.map(m=>({label:'若移除 '+describe(m),next:replace(s,m,essence)}))})
  }
 }
 return actions
}
