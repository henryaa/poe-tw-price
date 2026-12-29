// 《衡選》只檢查保護既有目標時的結構限制。沒有報價、缺權重或未模擬不代表無法完成。
// 階級、詞族與保詞沿用 forge-engine，詞數上限共用 forge-crafts。
// https://poe2db.tw/tw/Changes_to_Allowed_Modifier_Count
// https://poe2db.tw/tw/Fractured_Modifiers    https://poe2db.tw/tw/Desecrated_Modifiers
// https://poe2db.tw/tw/Forgemarks             https://poe2db.tw/tw/Bloodmarks
// https://poe2db.tw/tw/Essence                https://poe2db.tw/tw/The_Genesis_Tree
import {fits,sideName} from './forge-engine.mjs'
import {craftLimits} from './forge-crafts.mjs'

const show=m=>m.actual||m.text||m.label||m.group||''
const names=rows=>rows.map(show).join('、')
const sealed=m=>m.fracture||m.bloodforged
const veil=m=>m.veiled||m.desecrated
const held=m=>sealed(m)?'破裂':m.mark?'鮮血標記':m.forgemark?'熔爐標記':'保詞'
const explain=rows=>rows.map(m=>held(m)+'「'+show(m)+'」').join('、')
const blocks=(old,next)=>next.blocks?.some(tag=>old.grants?.includes(tag))
const source=g=>g.bloodforged?'血鍛':g.seasonEssence||g.essence||(g.veiled?'褻瀆':g.genesis?'創生之樹':'')
const ordinary=g=>!g.mark&&!g.forgemark&&!g.season&&!g.essence&&!g.veiled&&!g.genesis

export function fitReport(state,pool=[]){
 const {base,mods,goals,level,rarity='rare'}=state
 const caps=craftLimits(base,rarity)
 const hits=goals.map(g=>mods.find(m=>fits(m,g)))
 const keep=mods.filter(m=>m.lock||sealed(m)||hits.includes(m))
 const fixed=keep.filter(m=>!hits.includes(m))
 const rows=goals.map((g,i)=>{
  const hit=hits[i],text=g.text||g.label||g.group||''
  const position=sideName[g.side],cap=caps[g.side]
  const same=mods.filter(m=>m.side===g.side)
  const room=Math.max(0,cap-same.length)
  const space=position+'剩 '+room+' 格（上限 '+cap+'）'
  const result=(reason,actual='',blocked=false)=>({text,hit:!!hit,actual,reason,blocked})
  const stop=(why,who=[])=>result(space+'。'+why,names(who),true)
  if(hit){
   const rank=ordinary(hit)&&Number.isInteger(hit.tier)?' T'+hit.tier:''
   const kind=[sealed(hit)?'破裂':'',source(hit)|| (hit.desecrated?'褻瀆':hit.crafted?'工藝':'')].filter(Boolean)
   return result(position+rank+' 已達標'+(kind.length?'，'+kind.join('、'):'')+'，保留此詞。',show(hit))
  }

  const conflict=mods.find(m=>m.group===g.group)
  if(conflict&&keep.includes(conflict))
   return stop(explain([conflict])+'占用同組詞綴，保留時無法替換。',[conflict])

  // 鎖住的非目標詞需另占位置。已命中目標計入所需格數一次即可。
  const other=fixed.filter(m=>m.side===g.side)
  const need=goals.filter(x=>x.side===g.side).length
  if(need>cap)return stop('目標需要 '+need+' 格'+position+'，超過此底材上限。')
  if(need+other.length>cap)
   return stop(explain(other)+'占用必要位置，保留後最多容納 '+(cap-other.length)+' 條目標'+position+'。',other)
  if(goals.some((x,j)=>j!==i&&x.group===g.group))
   return stop('兩條目標屬於互斥的同組詞綴，請調整目標。')
  if(g.veiled){
   const occupied=keep.filter(veil)
   if(occupied.length)return stop(explain(occupied)+'已占用唯一褻瀆位置，即使前後綴不同也不能再褻瀆。',occupied)
   if(goals.filter(x=>x.veiled).length>1)return stop('同件裝備僅能保有一條褻瀆詞。')
  }
  if(g.mark||g.bloodforged){
   const fractured=mods.filter(sealed)
   if(fractured.length)return stop(explain(fractured)+'已破裂，不能再施加鮮血標記。',fractured)
   if(goals.filter(x=>x.bloodforged||x.mark).length>1)return stop('同件裝備只能使用一個鮮血標記。')
  }
  if(g.essence&&g.mode==='upgrade'&&rarity==='rare')
   return stop(g.essence+'需要魔法裝備起手，這件已是稀有裝備。')
  if(g.genesis)return stop('創生之樹專屬詞須在孵化時取得，無法以普通打造補回。')

  const choices=ordinary(g)?pool.filter(m=>ordinary(m)&&fits(m,g)&&m.level<=level):[]
  if(ordinary(g)&&g.level>level&&!choices.length)
   return stop('物等 '+level+' 低於目標需要的 '+g.level+'。')
  // 可能有數個較高階級可滿足同一目標，只有所有候選都受保護詞排斥才算卡位。
  const candidates=choices.length?choices:[g]
  const blockers=keep.filter(m=>candidates.some(x=>blocks(m,x)))
  if(candidates.every(x=>blockers.some(m=>blocks(m,x))))
   return stop(explain(blockers)+'與目標的可用詞綴互斥。',blockers)

  const replaceable=same.filter(m=>!keep.includes(m))
  const occupied=conflict||mods.find(m=>!keep.includes(m)&&candidates.every(x=>blocks(m,x)))||
   (g.veiled&&mods.find(veil))
  let reason=space+'。',actual=''
  if(occupied){
   actual=show(occupied)
   const rule=conflict?'同組未達標':g.veiled&&veil(occupied)?'已有褻瀆詞':'詞綴互斥'
   reason+=rule+'，須先處理「'+actual+'」。'
  }else if(!room){
   actual=names(replaceable)
   reason+='須先騰出一格，可檢查替換「'+actual+'」。'
  }
  if(g.mark||g.bloodforged)reason+='血瓶只能替換後綴，再到重鑄台揭露。'
  else if(g.veiled)reason+='須透過褻瀆揭露。'
  else if(source(g))reason+='需核對'+source(g)+'的使用條件。'
  else if(!choices.length)reason+='目前詞池無對應資料，需另行核對。'
  else if(!occupied&&room)reason+='有空位可補詞。'
  return result(reason,actual)
 })
 const count=rows.filter(r=>r.hit).length
 const blocked=rows.some(r=>r.blocked)
 const summary=count+' / '+goals.length+' · '+(!goals.length?'尚未設定目標':blocked?'保詞或規則卡位':
  count===goals.length?'全部達標':'缺 '+(goals.length-count)+' 條，未見硬性卡位')
 return {goals:rows,blocked,summary}
}
