// 《衡策 · 識寶》只排查價優先順序。詞族與各階區間來自 forge-pool，實物由
// forge-item / forge-listing 提供。搭配、分數是本地啟發式，與成交價及掉落率無關。
// https://poe2db.tw/tw/Catalysts    https://poe2db.tw/tw/Mnemonic_Ring
// https://poe2db.tw/tw/Archmage     https://poe2db.tw/tw/Spirit
// https://poe2db.tw/tw/Energy_Shield
const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s+]/g,'')
 .replace(/點(?=力量|智慧|敏捷)|找到的(?=物品稀有度)|\(部分\)/g,'')
 .replace(/生命上限/g,'最大生命').replace(/魔力上限/g,'最大魔力')
 .replace(/^物品稀有度(?:提高|增加)#%$/,'增加#%物品稀有度')
 .replace(/^魔力(?:回復|再生)率(?:提高|增加)#%$/,'增加#%魔力回復率')
const display=m=>m.text||m.label||m.actual||'未辨識詞綴'
const special=m=>m.essence||m.genesis||m.season||m.veiled||m.crafted||m.bloodforged
const tier=m=>!special(m)&&Number.isInteger(m.tier)&&m.tier>0?m.tier:0
const rank=m=>tier(m)?'T'+tier(m):special(m)?'特殊詞':'階級待核對'
const catalystTypes=[
 ['mana',/魔力|神經|mana/],['life',/生命|血肉|life/],['defences',/防禦|甲殼|護甲|能量護盾|defen[sc]/],
 ['physical',/物理|烏爾尼多|physical/],['cold',/冰冷|托沃|cold/],['lightning',/閃電|艾許|lightning/],
 ['fire',/火焰|索伏|fire/],['chaos',/混沌|夏烏拉|chaos/],['attack',/攻擊|掠奪|attack/],
 ['caster',/法術|嘶鳴|caster/],['speed',/速度|飛掠|speed/],['attribute',/能力值|適性|attribute/],
 ['minion',/召喚物|死靈|minion/]
]
function qualityInfo(item){
 const shown=String(item.qualityText||'').trim()
 if(!shown)return {quality:'未提供品質，僅按顯示值核對同階位置。'}
 const q=normalize(shown)
 const boosted=/(?:品質|quality)\(|催化劑|catalyst/.test(q)||/戒指|之戒|項鍊|護身符|ring|amulet/i.test(item.base)||['Ring','Amulet'].includes(item.type)
 if(!boosted||/[:)]0(?:\.0+)?%$/.test(q))return {quality:shown+'，按詞綴原文比對，不另加品質。'}
 const types=catalystTypes.filter(([,re])=>re.test(q))
 return {quality:shown+'，可能受催化劑影響的詞只列顯示值，不推算原始擲值。',boosted:true,tag:types.length===1?types[0][0]:null}
}

// 先去除進階說明中的區間。用文字模板配對複合詞，不能將兩端傷害平均，
// 也不能把同一顯示列的合計值或技能文字中的固定數字當成單詞擲值。
function readPart(part,line){
 const values=[],ranges=[]
 const pattern=normalize(line).replace(/\((?:已?破裂|褻瀆|精髓|工藝|血鍛|fractured|desecrated|crafted)\)$/,'')
  .replace(/-?\d+(?:\.\d+)?(?:\((-?\d+(?:\.\d+)?)[-~—–至](-?\d+(?:\.\d+)?)\))?/g,(raw,a,b)=>{
   values.push(parseFloat(raw))
   ranges.push(a==null?null:[+a,+b])
   return '#'
  })
 const bounds=part.bounds
 // 精簡欄位若只有一組上下限，僅接受一個能確定所屬的數值。
 if(!part.label&&!part.en&&!part.aliases?.length&&bounds.length===1&&values.length===1&&!/[~–—]/.test(pattern)){
  const [a,b]=bounds[0],v=values[0],r=ranges[0]
  return v>=a&&v<=b&&(!r||r[0]===a&&r[1]===b)?[[v,a,b]]:null
 }
 for(const text of [part.label,...part.aliases||[],part.en]){
  if(!text)continue
  const slots=[]
  let i=0
  const key=normalize(text).replace(/#|-?\d+(?:\.\d+)?/g,t=>{
   slots.push(t==='#'?bounds[i++]:[+t,+t])
   return '#'
  })
  if(key!==pattern||i!==bounds.length||values.length!==slots.length)continue
  if(slots.every(([a,b],j)=>values[j]>=a&&values[j]<=b&&(!ranges[j]||ranges[j][0]===a&&ranges[j][1]===b)))
   return values.map((v,j)=>[v,...slots[j]])
 }
 return null
}

function position(m,q){
 const prefix=rank(m)+' · '
 const actual=String(m.actual??'').trim()
 const note=msg=>({text:prefix+(actual||display(m))+'（'+msg+'）'})
 if(m.merged||/^合計拆分/.test(actual))return note('合計無法拆出單詞實值')
 const parts=m.parts?.length?m.parts:[{label:m.label?.includes('#')?m.label:null,bounds:[[m.min,m.max]]}]
 const known=parts.every(p=>Array.isArray(p.bounds)&&p.bounds.every(b=>Array.isArray(b)&&b.length===2&&b.every(Number.isFinite)&&b[0]<=b[1]))
 if(!known)return note('同階區間待核對')
 const fixed=parts.every(p=>p.bounds.every(([lo,hi])=>lo===hi))
 if(!actual||actual===m.text&&!fixed)return note(fixed?'本階固定':'僅有同階範圍，未擲值')
 if(q.boosted&&(!q.tag||!m.tags?.length||m.tags.includes(q.tag)))return note('可能含品質加成，原值待核對')
 const lines=actual.split(/\r?\n|／/).filter(x=>x.trim())
 if(lines.length!==parts.length)return note('實值與同階區間待核對')
 const values=[]
 for(const part of parts){
  const matches=lines.map(line=>readPart(part,line))
  const at=matches.findIndex(Boolean)
  if(at<0||matches.filter(Boolean).length>1)return note('實值與同階區間待核對')
  values.push(...matches[at])
  lines.splice(at,1)
 }
 const variable=values.filter(([,a,b])=>a!==b)
 if(!variable.length)return note('本階固定')
 const fractions=variable.map(([n,a,b])=>(n-a)/(b-a))
 const details=variable.map(([n,a,b],i)=>{
  const mark=n===b?'頂值':n===a?'底值':+(100*fractions[i]).toFixed(1)+'%'
  return n+'（'+a+'～'+b+'）'+mark
 })
 return {...note('同階位置 · '+details.join('、')),top:fractions.every(x=>x===1),
  fraction:fractions.reduce((a,b)=>a+b,0)/fractions.length}
}

// 以詞族區分法術、攻擊及抗性。例如火抗也有 fire 標籤，不表示它增加火傷。
const families=[
 ['移速',/^MovementVelocity$/],['能盾',/EnergyShield(?!Regeneration)/],['生命',/^(IncreasedLife|MaximumLifeIncreasePercent)$|AndLife$/],
 ['抗性',/^(Fire|Cold|Lightning|Chaos)Resistance$|^AllResistances$|^Maximum.*Resist/],
 ['護甲',/Armour|PhysicalDamageReductionRating/],['閃避',/Evasion/],
 ['魔力',/^(IncreasedMana|MaximumManaIncreasePercent)$|AndMana$|SpellDamageManaHybrid/],
 ['回魔',/ManaRegeneration$/],['智慧',/^Intelligence$/],['能力值',/^(Strength|Dexterity|Intelligence|AllAttributes)$/],
 ['精魂',/^(BaseSpirit|LocalIncreasedSpirit)/],['法術等級',/^GlobalIncrease(?!Minion).*SpellSkillGemLevel/],
 ['召喚',/^GlobalIncreaseMinion|^AlliesInPresence|^Minion/],['施法',/^IncreasedCastSpeed$/],
 ['法傷',/^(SpellDamage|.*MoreSpellDamage)/],['暴擊',/^(Local|Spell|Attack)?CriticalStrike/],
 ['攻擊點傷',/^(Local)?(Physical|Fire|Cold|Lightning)Damage$/],['攻速',/^(Local)?IncreasedAttackSpeed$/],
 ['命中',/^(IncreasedAccuracy|LocalAccuracyRating)$/],['物理',/^Local(PhysicalDamagePercent|IncreasedPhysicalDamagePercentAndAccuracyRating)$/],
 ['投射物',/^(GlobalIncreaseProjectile|AdditionalArrow|DamageWithBow|ProjectileSpeed|ChanceToPierce)/],
 ['近戰',/^GlobalIncreaseMelee/],['陷阱',/^GlobalIncreaseTrap|^Trap/],
 ['元素傷害',/^(Fire|Cold|Lightning)DamagePercentage$|^IncreasedWeaponElementalDamage/],
 ['混沌傷害',/^IncreasedChaosDamage$|^WitheredEffect$/],['稀有度',/^ItemFoundRarityIncrease/]
]
// 每項搭配至少需要兩條不同詞。重複類別如抗性、稀有度也按不同詞族計。
const pairs=[
 ['能盾跑圖流','移速','能盾'],['生命跑圖流','移速','生命'],['閃避跑圖流','移速','閃避'],
 ['能盾防禦流','能盾','能盾'],['能盾抗性流','能盾','抗性'],['生命抗性流','生命','抗性'],
 ['護甲防禦流','護甲','生命'],['多抗補強','抗性','抗性'],
 ['魔力堆疊流','魔力','回魔'],['魔力堆疊流','魔力','智慧'],['大法師流','魔力','施法'],
 ['大法師流','魔力','法術等級'],['大法師流','魔力','法傷'],['能盾法術流','法術等級','能盾'],
 ['精魂法術流','法術等級','精魂'],['法術直傷流','法術等級','法傷'],['高速施法流','法傷','施法'],
 ['高速施法流','法術等級','施法'],['高速施法流','回魔','施法'],['法術暴擊流','法傷','暴擊'],
 ['法術暴擊流','法術等級','暴擊'],['暴擊流','暴擊','暴擊'],['精魂召喚流','召喚','精魂'],
 ['召喚流','召喚','召喚'],['投射物攻擊流','投射物','攻擊點傷'],['近戰攻擊流','近戰','攻速'],
 ['陷阱流','陷阱','陷阱'],['攻擊點傷流','攻擊點傷','攻擊點傷'],['攻擊點傷流','攻擊點傷','攻速'],
 ['攻擊點傷流','攻擊點傷','命中'],['物理攻擊流','物理','攻擊點傷'],['元素攻擊流','元素傷害','攻擊點傷'],
 ['元素施法流','元素傷害','施法'],['混沌施法流','混沌傷害','施法'],['能力值堆疊流','能力值','能力值'],
 ['稀有度打寶流','稀有度','稀有度'],['稀有度打寶流','稀有度','移速'],['稀有度打寶流','稀有度','抗性']
]
const core=/SkillGemLevel|^MovementVelocity$|^BaseSpirit$|^Maximum.*Resist|^AdditionalArrow/
function signals(mods,focus,ring){
 const byType=new Map()
 for(const m of mods)for(const [key,re] of families)if(re.test(m.group)){
  if(!byType.has(key))byType.set(key,[])
  byType.get(key).push(m)
 }
 const hits=[]
 for(const [build,x,y] of pairs){
  for(const a of byType.get(x)||[])for(const b of byType.get(y)||[]){
   if(a.group===b.group)continue
   if(build==='物理攻擊流'&&!/Physical/.test(b.group))continue
   if(build==='元素攻擊流'&&(/Physical/.test(b.group)||a.group.endsWith('Percentage')&&!b.group.endsWith(a.group.replace('Percentage',''))))continue
   if(build==='法術暴擊流'&&/^Attack|^Local/.test(b.group))continue
   const relevant=focus===a||focus===b
   hits.push({build,reason:x===y?'兩條'+x+'詞':x+'搭配'+y,relevant,
    priority:(relevant?20:0)+[a,b].reduce((v,m)=>v+Number(core.test(m.group))*3+Number(tier(m)===1)*2+Number(tier(m)===2),0)})
  }
 }
 if(ring)for(const m of byType.get('魔力')||[])hits.push({build:'魔力堆疊流',reason:'憶念之戒的最大魔力固定詞搭配魔力前綴',relevant:m===focus,priority:4+(m===focus?20:0)})
 const selected=new Map()
 for(const h of hits.sort((a,b)=>b.priority-a.priority))if(!selected.has(h.build))selected.set(h.build,h)
 return {builds:[...selected.values()].slice(0,4),useful:new Set([...byType.values()].flat())}
}

export function treasure(item,mod){
 const q=qualityInfo(item||{})
 const mods=(item?.mods||[]).filter(m=>m?.group&&!m.forgemark&&!m.mark)
 // 接受完整實物或「剩餘詞＋候選」。完整實物已有同詞時沿用其 actual，不重複計分。
 let focus=mod&&mods.find(m=>m===mod||m.id&&m.id===mod.id||m.group===mod.group&&m.tier===mod.tier&&m.side===mod.side)
 if(!focus&&mod?.group&&!mod.mark&&!mod.forgemark&&!mods.some(m=>m.group===mod.group)){
  focus=mod
  mods.push(mod)
 }
 const {builds,useful}=signals(mods,focus,/^(憶念之戒|Mnemonic Ring)$/.test(item?.base))
 const details=mods.map(m=>position(m,q))
 const rolls=details.map(d=>d.text)
 const reasons=[]
 if(focus)reasons.push('新詞 '+rank(focus)+' · '+(focus.actual||display(focus)))
 for(const hit of builds.slice(0,3))reasons.push(hit.build+'可用'+hit.reason+'。')
 const high=mods.filter(m=>useful.has(m)&&tier(m)>0&&tier(m)<=2)
 const top=details.filter(d=>d.top).length
 if(high.length)reasons.push(high.length+' 條核心或通用詞達 T1／T2。')
 if(high.length>=3&&builds.length)reasons.push('多條高階詞能搭配使用，建議優先查同底材、同階掛價。')
 if(top)reasons.push(top+' 條詞的可變數值達同階頂值。')
 if(!builds.length)reasons.push('尚未找到明確流派搭配，請以實物比價。')
 // 0–72 詞綴本身，0–18 搭配，0–10 新詞相關性。實物則看整體高階詞覆蓋。
 // 不將合計、品質加成或尚未擲值的模擬詞當作頂值。特殊來源不套用天然 T1。
 let points=0
 for(const [i,m] of mods.entries()){
  const t=tier(m),value=useful.has(m)
  const base=t===1?8:t===2?6:t===3?4:t===4?3:t?1:special(m)?4:0
  const roll=details[i].fraction
  points+=value?base+(core.test(m.group)?2:0)+(roll!=null?roll*2:0):base/3
 }
 const synergy=builds.length?10+Math.min(8,4*(builds.length-1)):0
 const focusPoints=focus?(builds.some(h=>h.relevant)?7:0)+(tier(focus)===1&&useful.has(focus)?3:0):Math.min(10,high.length*2)
 const score=Math.min(100,Math.round(Math.min(72,points)+synergy+focusPoints))
 return {score,builds:builds.map(h=>h.build),reasons,rolls,quality:q.quality}
}
