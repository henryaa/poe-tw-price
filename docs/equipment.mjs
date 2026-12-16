// 加總物品固有數值與無條件詞綴。遊戲面板和查價範圍是兩組獨立資料。
import {copiedGrades,listingGrades} from './tiers.mjs'
import {slotNames} from './profiles.mjs'
const types={頭部:'Helmet',頭盔:'Helmet',頭飾:'Helmet',頭冠:'Helmet',胸甲:'Body Armour',胸部護甲:'Body Armour',手套:'Gloves',鞋子:'Boots',靴子:'Boots',鞋靴:'Boots',
 戒指:'Ring',項鍊:'Amulet',護身符:'Amulet',腰帶:'Belt',盾牌:'Shield',盾:'Shield',箭袋:'Quiver',法器:'Focus',祭壇:'Focus',護符:'Charm',
 弓:'Bow',十字弓:'Crossbow',弩:'Crossbow',箭矢:'Quiver',法杖:'Wand',權杖:'Sceptre',長杖:'Staff',細杖:'Staff',長矛:'Spear',匕首:'Dagger',爪:'Claw',珠寶:'Jewel',符咒:'Talisman'}
const hands=/^(Bow|Staff|Crossbow|Spear|Dagger|Sceptre|Wand|Claw|Flail|Talisman|Trap|(?:One|Two) Hand (?:Axe|Sword|Mace)|Weapon|Quarterstaff)$/
const defenceTypes=new Set(['Helmet','Body Armour','Boots','Gloves','Shield','Focus'])
const damageTypes=['physical','fire','cold','lightning','chaos']
const defenceKeys={Armour:'armour',EnergyShield:'es',Evasion:'evasion',Ward:'ward',BlockChance:'block'}
export const elements=[['fire','火焰'],['cold','冰冷'],['lightning','閃電'],['chaos','混沌']]
export const presets=[
 ['傷害與攻速',[
  ['dps','武器 DPS'],['physicalDps','物理 DPS'],['elementalDps','元素 DPS'],['chaosDps','混沌 DPS'],['avg','每擊平均'],['aps','每秒攻擊'],['crit','基礎暴擊率','%'],['reload','裝填時間','秒',true],
  ['add','攻擊附加均傷'],['addPhysical','物理點傷均值'],['addElemental','元素點傷均值'],['addChaos','混沌點傷均值'],['spellAdd','法術附加均傷'],
  ['speed','攻速增加','%'],['cast','施放速度增加','%'],['spell','法術傷害增加','%'],['damage','傷害增加','%'],['attack','攻擊傷害增加','%'],['bow','弓傷害增加','%'],['elemental','元素傷害增加','%'],['elemAttack','攻擊元素傷增加','%'],['fireDamage','火焰傷害增加','%'],['coldDamage','冰冷傷害增加','%'],['lightningDamage','閃電傷害增加','%'],['chaosDamage','混沌傷害增加','%'],['physDamage','物理傷害增加','%'],['accuracy','命中值'],['critInc','暴擊率增加','%'],['critBonus','暴擊傷害加成','%'],['projectile','投射物技能等級'],['skill','全技能等級']
 ]],
 ['防禦與抗性',[
  ['life','最大生命'],['lifeInc','最大生命增加','%'],['es','能量護盾'],['esInc','全域能盾增加','%'],['armour','護甲值'],['armourInc','全域護甲增加','%'],['evasion','閃避值'],['evasionInc','全域閃避增加','%'],['ward','保護'],['block','格擋率','%'],
  ...elements.map(([key,title])=>[key,title+'抗性','%']),...elements.map(([key,title])=>[key+'Max','最大'+title+'抗性','%']),
  ['regen','每秒生命回復']
 ]],
 ['屬性與效用',[
  ['mana','最大魔力'],['manaInc','最大魔力增加','%'],['spirit','精魂'],['str','力量'],['dex','敏捷'],['int','智慧'],['move','移動速度增加','%'],['rarity','物品稀有度增加','%']
 ]]
]
const displayKeys=presets.flatMap(([,rows])=>rows)
const aliases=new Map()
for(const [key,title] of Object.entries({'物理傷害':'physical','混沌傷害':'chaos','元素傷害':'elemental','火焰傷害':'fire','冰冷傷害':'cold','閃電傷害':'lightning','每秒攻擊次數':'aps','每秒攻擊':'aps','攻擊速度':'aps','暴擊率':'crit','暴擊機率':'crit','護甲':'armour','護甲值':'armour','閃避':'evasion','閃避值':'evasion','能量護盾':'es','格擋率':'block','格擋機率':'block','保護':'ward','結界':'ward','重新裝填時間':'reload','裝填時間':'reload','精魂':'spirit','品質':'quality',
 'physicaldamage':'physical','elementaldamage':'elemental','chaosdamage':'chaos','firedamage':'fire','colddamage':'cold','lightningdamage':'lightning','attackspersecond':'aps','criticalstrikechance':'crit','criticalhitchance':'crit','armour':'armour','evasionrating':'evasion','evasion':'evasion','energyshield':'es','ward':'ward','runicward':'ward','quality':'quality','spirit':'spirit','chancetoblock':'block','blockchance':'block','reloadtime':'reload'}))aliases.set(key,title)

export const round=(n,p=2)=>Math.round((n+Number.EPSILON)*10**p)/10**p
const lookup=(map,k)=>Object.hasOwn(map,k)?map[k]:undefined
export function equipmentData(data){
  const byName=new Map()
  const mods=new Map()
  for(const [en,zh] of Object.entries(data.names))byName.set(zh,en)
  for(const [key,en] of Object.entries(data.mods))mods.set(key.replace(/\s/g,''),en)
  return {...data,byName,patterns:mods}
}
let equipment
export async function loadEquipment(){
  if(!equipment)equipment=fetch(new URL('./data/equipment.json',import.meta.url)).then(r=>{
    if(!r.ok)throw Error('無法載入底材對照。')
    return r.json()
  }).then(equipmentData).catch(e=>{equipment=null;throw e})
  return equipment
}
function kind(type,base,db){
  if(lookup(types,type))return types[type]
  if(['Buckler','輕盾'].includes(type))return 'Shield'
  if(['Warstaff','征戰長杖'].includes(type))return 'Staff'
  if(/^(One|Two)-Handed (Sword|Axe|Mace)$/.test(type))return type.replace('-Handed',' Hand')
  if(type==='Rune Dagger')return 'Dagger'
  if(['Cluster Jewel','Abyss Jewel','星團珠寶','深淵珠寶'].includes(type))return 'Jewel'
  const category=lookup(db.bases,db.byName.get(base)||base)?.type
  if(category)return category
  if(/弓$|斧$|劍$|錘$|杖$|槌$|刀$|長矛|匕首|長柄|武器|連枷/.test(type))return 'Weapon'
  return type
}
function primary(type){
  if(hands.test(type))return 'Weapon 1'
  if(['Shield','Focus','Quiver'].includes(type))return 'Weapon 2'
  if(type==='Ring')return 'Ring 1'
  if(type==='Charm')return 'Charm 1'
  if(type==='Flask')return 'Flask 1'
  if(Object.hasOwn(slotNames,type))return type
  return null
}
export function compatible(gear,slot){
  if(!gear||!slot)return false
  if(gear.slot===slot)return true
  if(gear.slot==='Ring 1'||gear.slot.startsWith('Ring '))return /^Ring [1-3]$/.test(slot)
  if(gear.slot.startsWith('Weapon ')){
    if(!slot.startsWith('Weapon '))return false
    if(gear.slot.startsWith('Weapon 2')&&!hands.test(gear.type))return slot.startsWith('Weapon 2')
    if(/^(?:Bow|Staff|Crossbow|Two Hand|Quarterstaff)/.test(gear.type))return slot.startsWith('Weapon 1')
    return true
  }
  return /^(?:Flask|Charm) /.test(slot)&&gear.slot.split(' ')[0]===slot.split(' ')[0]||
    /^(?:天賦珠寶|Jewel)/.test(gear.slot)&&/^(?:天賦珠寶|Jewel)/.test(slot)
}
export function chooseSlot(gear,role,prior){
  if(compatible(gear,prior))return prior
  if(!gear)return prior||'Weapon 1'
  if(role?.weapon==='II'&&gear.slot.startsWith('Weapon ')&&role.items[gear.slot+' Swap'])return gear.slot+' Swap'
  if(role&&gear.slot==='Jewel')return Object.keys(role.items).find(s=>s.startsWith('天賦珠寶 '))||gear.slot
  return gear.slot
}
function splitProps(lines){
  const values={},ranges={}
  const used=new Set()
  for(const line of lines){
    const m=line.match(/^(.{1,30}?)(?:\s*[:：]\s*|　+|\s+(?=[+]?\d))(.+)$/)
    if(!m)continue
    const k=aliases.get(m[1].replace(/\s/g,'').toLowerCase())
    if(!k)continue
    const val=m[2].replace(/(\d),(?=\d{3}\b(?!\s*(?:到|-)))/g,'$1')
    if([...damageTypes,'elemental'].includes(k)){
      const a=Array.from(val.matchAll(/(\d+(?:\.\d+)?)\s*(?:-|–|—|~|至|到|to)\s*(\d+(?:\.\d+)?)/gi),m=>[Number(m[1]),Number(m[2])])
      if(a.length&&a.every(([lo,hi])=>lo<=hi&&hi<=1e8)){ranges[k]=a;used.add(line)}
    }else{
      const num=Number(val.match(/[-+]?\d+(?:\.\d+)?/)?.[0])
      if(Number.isFinite(num)&&num>=0&&num<=1e8){values[k]=num;used.add(line)}
    }
  }
  return {values,ranges,used}
}
function cleanLine(s){
  return s.replace(/<<[^>]*>>/g,'').replace(/\[([^\]|]*\|)?([^\]]+)\]/g,'$2').trim()
}
export function englishLine(input,db){
  const raw=cleanLine(input).replace(/[(（][+-]?\d+(?:\.\d+)?\s*[-–~至]\s*[+-]?\d+(?:\.\d+)?[)）]/g,'')
    .replace(/[(（](?:implicit|enchant|rune|desecrated|crafted|fractured|增幅|工藝|褻瀆|已破裂|固定詞綴|汙染附魔|附魔|符文)[)）]$/i,'')
    .replaceAll('＋','+').replaceAll('％','%').replaceAll('−','-').trim()
  if(!/[\u3400-\u9fff]/.test(raw))return raw.replace(/^\{(?:craft|crafted|fractured|desecrated|rune|enchant|implicit)\}\s*/i,'').trim()
  const digits=[]
  let key=raw.replace(/\s/g,'').replace(/[+-]?\d+(?:\.\d+)?/g,s=>{digits.push(s);return '#'})
  if(/^#(?:力量|敏捷|智慧)/.test(key))key=key.replace(/^#/,'#點')
  let en=db.patterns.get(key)
  if(!en)en=db.patterns.get(key.replace('所有元素抗性','全元素抗性').replace('全部元素抗性','全元素抗性').replace('生命上限','最大生命').replace('護甲和','護甲值和').replace('暴擊機率','暴擊率'))
  if(en&&digits.length===(en.match(/#/g)||[]).length)return en.replace(/#/g,()=>digits.shift())
  const fallback={'#最大生命':'# to maximum Life','#最大魔力':'# to maximum Mana','#最大能量護盾':'# to maximum Energy Shield','#全能力':'# to all Attributes','#全屬性':'# to all Attributes',
   '增加#%移動速度':'#% increased Movement Speed','增加#%法術傷害':'#% increased Spell Damage','增加#%攻擊速度':'#% increased Attack Speed',
   '增加#%元素傷害':'#% increased Elemental Damage','增加#%物理傷害':'#% increased Physical Damage','#%全抗性':'#% to all Elemental Resistances'}
  if(lookup(fallback,key))return fallback[key].replace('#',digits[0])
  return raw
}
const flatAttrs={'maximum life':'life','maximum mana':'mana','accuracy rating':'accuracy','spirit':'spirit','strength':'str','dexterity':'dex','intelligence':'int'}
const modsByName={'maximum life':'lifeInc','maximum mana':'manaInc','spell damage':'spell','elemental damage':'elemental',
 'elemental damage with attacks':'elemAttack','attack damage':'attack','elemental damage with attack skills':'elemAttack','damage':'damage',
 'fire damage':'fireDamage','cold damage':'coldDamage','lightning damage':'lightningDamage','chaos damage':'chaosDamage',
 'damage with bows':'bow','damage with bow skills':'bow','attack speed':'speed','cast speed':'cast','movement speed':'move',
 'critical hit chance':'critInc','critical strike chance':'critInc','global critical strike chance':'critInc','critical hit chance for attacks':'critInc',
 'critical damage bonus':'critBonus','critical damage bonus for attack damage':'critBonus','rarity of items found':'rarity','physical damage':'physDamage'}
function parseModifiers(g,lines,db,local){
  const {stats,math}=g
  const add=(k,value)=>{
    if(!Number.isFinite(value)||Math.abs(value)>1e8)return
    stats[k]=round((stats[k]||0)+value,5)
    math[k]??=[];math[k].push(value)
  }
  const plus=(k,v)=>{local[k]=(local[k]||0)+v}
  const addRange=(k,lo,hi)=>{
    const r=local.ranges[k]??=[0,0];r[0]+=lo;r[1]+=hi
  }
  const armour=g.defence
  function apply(s){
    let m
    if((m=s.match(/^([+-]?\d+(?:\.\d+)?)% to (all maximum elemental|all elemental|(?:maximum )?(?:fire|cold|lightning|chaos)(?: and (?:fire|cold|lightning|chaos))?) resistances?$/))){
      const names=m[2].includes('elemental')?['fire','cold','lightning']:m[2].replace('maximum ','').split(' and ')
      for(const el of names)add(el+(m[2].includes('maximum')?'Max':''),+m[1])
    }else if((m=s.match(/^([+-]?\d+(?:\.\d+)?) to (.+)$/))&&lookup(flatAttrs,m[2]))add(flatAttrs[m[2]],+m[1])
    else if((m=s.match(/^([+-]?\d+) to (all attributes|(?:strength|dexterity|intelligence) and (?:strength|dexterity|intelligence))$/))){
      for(const k of m[2]==='all attributes'?['str','dex','int']:m[2].split(' and ').map(a=>flatAttrs[a]))add(k,+m[1])
    }else if((m=s.match(/^([+-]?\d+(?:\.\d+)?) to (armour|evasion rating|maximum energy shield|energy shield|runic ward|ward)$/))){
      const k=({armour:'armour','evasion rating':'evasion','maximum energy shield':'es','energy shield':'es',ward:'ward','runic ward':'ward'})[m[2]]
      if(armour)plus(k,+m[1]);else add(k,+m[1])
    }else if((m=s.match(/^([+-]?\d+(?:\.\d+)?)% (increased|reduced) ((?:(?:armour|evasion(?: rating)?|energy shield|runic ward|ward|defences)(?:,? and |, )?)+)$/))){
      const val=+m[1]*(m[2]==='increased'?1:-1)
      for(const [k,v] of [['armour','armour'],['evasion','evasion'],['es','energy shield'],['ward','ward']]){
        if((m[3].includes(v)||m[3]==='defences')&&armour)plus(k+'Inc',val)
        else if(m[3].includes(v)&&k!=='ward')add(k+'Inc',val)
      }
    }else if((m=s.match(/^adds ([0-9.]+) to ([0-9.]+) (physical|fire|cold|lightning|chaos) damage(?: to (attacks|spells))?$/))){
      const a=+m[1],b=+m[2]
      if(!Number.isFinite(a+b)||a<0||a>b)return false
      if(!m[4]&&g.weapon)addRange(m[3],a,b)
      else if(m[4]==='spells')add('spellAdd',(a+b)/2)
      else if(m[4]==='attacks'){
        add('add',(a+b)/2)
        add(({physical:'addPhysical',chaos:'addChaos'})[m[3]]||'addElemental',(a+b)/2)
      }else return false
    }else if((m=s.match(/^([+-]?\d+(?:\.\d+)?)% (increased|reduced) (.+)$/))&&lookup(modsByName,m[3])){
      const key=modsByName[m[3]],diff=+m[1]*(m[2]==='increased'?1:-1)
      if(g.weapon&&(key==='speed'||key==='physDamage'||key==='critInc'&&/^critical (?:strike|hit) chance$/.test(m[3])))plus(key,diff)
      else add(key,diff)
    }else if((m=s.match(/^([+-]?\d+(?:\.\d+)?)% to critical (?:hit|strike) chance$/))&&g.weapon)plus('crit',+m[1])
    else if((m=s.match(/^([+-]?\d+(?:\.\d+)?)% to (?:global )?critical (?:damage bonus|strike multiplier)$/)))add('critBonus',+m[1])
    else if((m=s.match(/^([+-]?\d+) to level of all (projectile )?skills$/)))add(m[2]?'projectile':'skill',+m[1])
    else if((m=s.match(/^(?:regenerate )?([+-]?\d+(?:\.\d+)?) life(?: regeneration)? per second$/)))add('regen',+m[1])
    else return false
    return true
  }
  for(const line of lines){
    const normal=englishLine(line,db).replace(/\s+/g,' ').toLowerCase()
    if(!apply(normal))g.omitted++
  }
}

const baseRound=(n,d=0)=>Math.floor(n*10**d+.5)/10**d
function recalc(g,base,props,local){
  const {values,ranges}=props
  const {stats,math}=g
  const est=g.estimated=[]
  const estimated=(k,value,formula)=>{stats[k]=value;math[k]=formula;est.push(k)}
  const q=values.quality??0
  g.quality=q
  g.qualityUnknown=g.pob&&values.quality==null&&(g.weapon||g.defence)
  for(const k of ['aps','crit','armour','evasion','es','ward','block','reload','spirit']){
    if(Number.isFinite(values[k]))stats[k]=values[k]
  }
  if(g.pob&&!base?.ambiguous&&base){
    for(const [id,k] of Object.entries(defenceKeys)){
      if(!g.defence||stats[k]!=null||base[id]==null&&local[k]==null)continue
      const b=base[id]||0,v=local[k]||0,inc=local[k+'Inc']||0,quality=k==='block'?0:q
      estimated(k,baseRound((b+v)*(1+inc/100)*(1+quality/100),0),
        '('+b+' + '+v+') × '+round(1+inc/100,4)+' × '+round(1+quality/100,4))
    }
    if(g.weapon&&base.AttackRateBase&&stats.aps==null){
      const m=1+(local.speed||0)/100
      estimated('aps',baseRound(base.AttackRateBase*m,2),base.AttackRateBase+' × '+round(m,5))
    }
    if(g.weapon&&base.CritChanceBase&&stats.crit==null){
      const m=1+(local.critInc||0)/100
      estimated('crit',baseRound((base.CritChanceBase+(local.crit||0))*m,2),'('+base.CritChanceBase+' + '+(local.crit||0)+') × '+round(m,5))
    }
    if(g.weapon&&base.PhysicalMax!=null&&ranges.physical==null){
      const factor=1+(local.physDamage||0)/100,quality=1+q/100,flat=local.ranges.physical||[0,0]
      const dmg=[base.PhysicalMin||0,base.PhysicalMax].map((v,i)=>baseRound((v+flat[i])*factor*quality,0))
      if(dmg[0]>=0&&dmg[1]>=dmg[0]){
        ranges.physical=[dmg]
        math.range='('+[base.PhysicalMin||0,base.PhysicalMax].join('～')+' + '+flat.join('～')+') × '+round(factor,5)+' × '+round(quality,4)+' → '+dmg.join('～')
      }
    }
    if(g.weapon)for(const t of damageTypes.slice(1))if(!ranges[t]&&local.ranges[t])ranges[t]=[local.ranges[t]]
  }
  if(g.weapon&&stats.aps>0&&Object.keys(ranges).length){
    const phys=ranges.physical||[],chaos=ranges.chaos||[]
    const ele=ranges.elemental||['fire','cold','lightning'].flatMap(k=>ranges[k]||[])
    const avg=list=>list.reduce((a,[lo,hi])=>a+(lo+hi)/2,0)
    const formula=list=>list.map(([a,b])=>'('+a+' + '+b+') ÷ 2').join(' + ')
    stats.avg=round(avg([...phys,...ele,...chaos]),5)
    math.avg=formula([...phys,...ele,...chaos])
    for(const [key,r] of [['physicalDps',phys],['elementalDps',ele],['chaosDps',chaos]]){
      stats[key]=round(avg(r)*stats.aps,4)
      math[key]=round(avg(r),4)+' × '+stats.aps
    }
    stats.dps=round(stats.avg*stats.aps,4)
    math.dps=stats.avg+' × '+stats.aps
    if(g.pob&&(est.includes('aps')||math.range))est.push('dps','avg','physicalDps','elementalDps','chaosDps')
  }
  g.noDamage=g.weapon&&!Number.isFinite(stats.dps)
  g.noDefence=g.defence&&!['armour','es','evasion','ward','block'].some(k=>stats[k]!=null)
  g.uncertain=!!base?.ambiguous
}
function exportForPob(g,db,rarity,base,props,mods){
  if(g.game!==2||g.pob||!lookup(db.bases,base))return
  const type=({傳奇:'UNIQUE',魔法:'MAGIC',稀有:'RARE',普通:'NORMAL',一般:'NORMAL',中:'NORMAL'})[rarity]||
    (/^(Unique|Rare|Magic|Normal)$/i.test(rarity)?rarity.toUpperCase():g.name===g.base?'NORMAL':'RARE')
  const itemName=type==='UNIQUE'?db.byName.get(g.name):'Xing Heng'
  if(!itemName)return
  const out=['Rarity: '+type]
  if(['RARE','UNIQUE'].includes(type))out.push(itemName)
  out.push(base,'Item Level: '+(g.level||1),'Quality: '+(props.values.quality||0),'Implicits: 0')
  const failed=[]
  for(const mod of mods){
    const en=englishLine(mod,db)
    if(!en||/[\u3400-\u9fff]/.test(en)||/[{}<>\r\n]/.test(en)||/^[A-Za-z ]+:/.test(en)){failed.push(mod.slice(0,100));continue}
    out.push(en)
  }
  g.engineItem=out.join('\n')
  g.unmapped=failed
}
function construct({name,base,slot,type,game,source,level,props,mods,db,pob=false,limited=false,rarity=''}){
  type=kind(type,base,db)
  slot=slot||primary(type)
  if(!slot||!name||!base||name.length>150||base.length>150||![1,2].includes(game))return null
  const enBase=db.byName.get(base)||base,lookupBase=lookup(db.bases,enBase)
  const g={name:lookup(db.names,name)||name,base:lookup(db.names,enBase)||base,slot,type,game,source,
    level,stats:{},math:{},omitted:0,pob,limited,weapon:hands.test(type)||slot.startsWith('Weapon 1'),
    defence:defenceTypes.has(type)||defenceTypes.has(slot)}
  const local={ranges:{}}
  parseModifiers(g,mods,db,local)
  recalc(g,lookupBase,props,local)
  exportForPob(g,db,rarity,enBase,props,mods)
  if(!Object.keys(g.stats).length&&!g.omitted)return null
  return g
}
export function gearFromText(input,game,db,slot='',hint=''){
  if(!input||!db||typeof input!=='string'||input.length>16000)return null
  const lines=input.replace(/^\ufeff/,'').split(/\r?\n/).map(cleanLine).filter(Boolean)
  if(lines.length>260||lines.some(l=>/^(?:未鑑定|Unidentified)\b/i.test(l)||l.startsWith('未鑑定')))return null
  const rarity=lines.filter(l=>/^(?:稀有度|Rarity)\s*[:：]/i.test(l))
  if(rarity.length!==1)return null
  const idx=lines.indexOf(rarity[0]),pob=/^Rarity/i.test(rarity[0])
  const r=rarity[0].split(/[:：]/)[1].trim()
  if(!/^(?:RARE|NORMAL|UNIQUE|MAGIC|RELIC|普通|一般|中|稀有|傳奇|魔法)$/i.test(r))return null
  const type=lines.find(l=>/^物品種類\s*[:：]/.test(l))?.split(/[:：]/)[1].trim()||hint
  const sep=lines.findIndex(l=>/^-{4,}/.test(l))
  const two=pob?/^(RARE|UNIQUE|RELIC)$/i.test(r):sep===idx+3
  const name=lines[idx+1]
  let base=two?lines[idx+2]:name
  if(!name||!base||!pob&&sep<1)return null
  const magic=/^(魔法|MAGIC)$/i.test(r)
  if(magic&&base.length<=150){
    const options=[...db.byName.keys(),...Object.keys(db.bases)].filter(n=>base.includes(n)&&lookup(db.bases,db.byName.get(n)||n))
    base=options.sort((a,b)=>b.length-a.length)[0]||base
  }
  const body=lines.slice(pob?idx+(two?3:2):sep+1)
  const props=splitProps(body)
  const level=Number(body.find(s=>/^(物品等級|Item Level)\s*[:：]/i.test(s))?.split(/[:：]/)[1])||0
  const start=pob?body.findIndex(l=>/^Implicits\s*:/i.test(l)):body.findIndex(l=>/^物品等級\s*[:：]/.test(l))
  const mods=body.slice(start+1).filter(l=>!props.used.has(l)&&!/^(?:-{3,}|\{[^}]*\}$|[\("（]|需求|備註|已汙染|已污染|已腐化|雙重|汙染|破裂之物|未鑑定|已複製|物品等級|插槽|物品種類|須要|Unique ID:|Item Level:|LevelReq:|Quality:|Sockets:|Implicits:|Rune:|Corrupted|Mirrored|Requires |Note:)/i.test(l))
  const gear=construct({name,base,slot,type,game,source:pob?'PoB 2':'物品文字',level,props,mods,db,pob,limited:start<0,rarity:r})
  if(gear)gear.grades=copiedGrades({lines:body,mods,pob,rarity:r,game,db,base,level,translate:s=>englishLine(s,db)})
  if(gear&&pob&&game===2)gear.engineItem=lines.filter(l=>!/^(Unique ID|Note|Account|備註|帳號)\s*[:：]/i.test(l)).join('\n')
  return gear
}
// 只看掛單當下的面板值，不把未施作的品質加成算進裝備下限。
const liveProperties={es:'es',ar:'armour',ev:'evasion',ward:'ward',block:'block',dps:'dps',pdps:'physicalDps',edps:'elementalDps',aps:'aps',crit:'crit',reload_time:'reload',spirit:'spirit'}
export function listingRanges(job){
  if(!job?.finder)return []
  const filters=job.body.query.filters
  return ['armour_filters','weapon_filters','equipment_filters'].flatMap(group=>
    Object.entries(filters[group]?.filters||{}).filter(([key])=>Object.hasOwn(liveProperties,key))
      .map(([key,range])=>[liveProperties[key],range]))
}
export function filterListings(job,rows){
  const limits=listingRanges(job)
  if(!limits.length)return rows
  return rows.filter(row=>{
    const props=splitProps(row.item?.properties||[])
    const gear={stats:{},math:{},weapon:true}
    recalc(gear,null,props,{})
    return limits.every(([key,{min,max}])=>{
      const n=gear.stats[key]
      return Number.isFinite(n)&&(min==null||n>=min)&&(max==null||n<=max)
    })
  })
}

export function gearFromListing(item,sheet,db){
  if(!item||!sheet||!db||item.flags?.includes('未鑑定')||!item.baseType||!item.properties?.length&&!item.mods?.length)return null
  const base=item.base||item.baseType
  const slotType=sheet.item?.category||sheet.category||''
  const props=splitProps(item.properties||[])
  const mods=(item.mods||[]).filter(m=>m.label!=='合計').flatMap(m=>m.text.split(/\r?\n/)).map(cleanLine)
  const gear=construct({name:item.name||item.baseType,base,slot:'',type:slotType,game:sheet.game,
    source:'交易掛單',level:Number(item.ilvl)||0,props,mods,db,limited:!mods.length&&item.rarity!=='Normal',rarity:item.rarity})
  if(gear)gear.grades=listingGrades(item)
  return gear
}

const combatKeys=new Set(['dps','avg','physicalDps','elementalDps','chaosDps','aps'])
const bodyKeys=new Set(['armour','es','ward','block','evasion'])
export function valueOf(g,k){
  if(!g)return null
  if(Number.isFinite(g.stats[k]))return g.stats[k]
  if(combatKeys.has(k)&&g.noDamage||bodyKeys.has(k)&&g.noDefence)return null
  if(['crit','reload'].includes(k))return null
  return 0
}
export function metric(key,label,oldValue,newValue,unit='',smaller=false,note=''){
  const diff=Number.isFinite(oldValue)&&Number.isFinite(newValue)?round(newValue-oldValue,5):null
  const pct=diff!=null&&oldValue>0&&unit!=='%'?round(diff*100/oldValue,2):null
  return {key,label,oldValue,newValue,diff,pct,unit,smaller,note}
}
export function compareEquipment(a,b){
  if(!a||!b)throw Error('請先提供目前裝備與候選裝備。')
  if(a.game!==b.game||!compatible(b,a.slot)&&!compatible(a,b.slot))throw Error('請使用同代、同部位的裝備。')
  return presets.map(([name,entries])=>[name,entries.flatMap(([k,title,unit,lower])=>{
    if(!(k in a.stats)&&!(k in b.stats))return []
    const x=valueOf(a,k),y=valueOf(b,k)
    if(x===0&&y===0)return []
    return [metric(k,title,x,y,unit,lower)]
  })]).filter(([,rows])=>rows.length)
}
export function briefMath(g,k){
  const calc=g?.math[k]
  if(typeof calc==='string')return calc
  if(Array.isArray(calc))return calc.map((n,i)=>n<0?'('+n+')':String(n)).join(' + ')
  if(g&&g.stats[k]!=null)return '面板 '+g.stats[k]
  return valueOf(g,k)===0?'無此項加值':'缺少面板值'
}
export function physicalHit(game,armour,hit){
  if(![1,2].includes(game)||!Number.isFinite(armour)||armour<0||!Number.isFinite(hit)||hit<=0)throw Error('護甲需大於或等於 0，擊中傷害需大於 0。')
  const k=game===1?5:10
  const reduction=Math.min(.9,armour/(armour+hit*k))
  return {k,reduction:round(reduction*100,4),taken:round(hit*(1-reduction),4)}
}
export function deltaOf(a,b,k){
  const x=valueOf(a,k),y=valueOf(b,k)
  return x==null||y==null?null:round(y-x,5)
}
export function simulate(a,b,p,main){
  if(!a||!b)return []
  const list=[]
  const v=k=>p[k]!==''&&p[k]!=null&&Number.isFinite(Number(p[k]))?Number(p[k]):null
  const diff=k=>deltaOf(a,b,k)
  const size=v('hit')??1000
  if(size<1||size>1e8)throw Error('擊中傷害請填 1 至 1 億。')
  for(const [k,title] of [['life','角色生命'],['es','角色能量護盾'],['armour','角色護甲'],['evasion','角色閃避值']]){
    const current=v(k)
    if(current==null||diff(k)==null)continue
    const mult=v(k+'Factor')??1
    if(current<0||mult<0||mult>100||current>1e9)throw Error('面板值不可為負，換算倍率應介於 0 到 100。')
    const next=round(Math.max(0,current+diff(k)*mult),3)
    list.push(metric(k,title,current,next,'',false,current+' + ('+diff(k)+') × '+mult+'，只計入直接數值差。'))
    if(k==='armour'){
      const before=physicalHit(a.game,current,size),after=physicalHit(a.game,next,size)
      list.push(metric('reduction','護甲減傷',before.reduction,after.reduction,'%',false,
        '護甲 ÷（護甲 + '+before.k+' × '+size+'），至多 90%。'))
      list.push(metric('hit','物理單次承傷',before.taken,after.taken,'',true,size+' ×（1 − 護甲減傷率）'))
    }
  }
  for(const [key,element] of elements){
    const raw=v(key)
    if(raw==null)continue
    const cap=v(key+'Cap')??75
    if(cap<0||cap>90||raw< -200||raw>2000)throw Error('請檢查未封頂抗性，抗性上限填 0 至 90。')
    const nextCap=Math.min(90,Math.max(0,cap+diff(key+'Max')))
    const oldRes=Math.min(raw,cap),newRes=Math.min(raw+diff(key),nextCap)
    list.push(metric(key,element+'實際抗性',oldRes,newRes,'%',false,
      '未封頂 '+raw+'% → '+(raw+diff(key))+'%，上限 '+cap+'% → '+nextCap+'%。'))
    list.push(metric(key+'Hit',element+'單次承傷',round(size*(100-oldRes)/100,3),round(size*(100-newRes)/100,3),'',true,
      size+' ×（1 − 實際抗性），不含穿透或其他減傷。'))
  }
  const flat=v('flat')??0
  if(flat<0||flat>1e8)throw Error('額外平均點傷請填正數或 0。')
  const mainSwap=a.weapon&&b.weapon
  const first=mainSwap?a:main,second=mainSwap?b:main
  if(first?.stats?.dps>0&&second?.stats?.dps>0&&(mainSwap||a.stats.add||b.stats.add)){
    const term=(m,item)=>[m.stats.avg,flat+(mainSwap?0:valueOf(item,'add')),m.stats.aps]
    const base=term(first,a),next=term(second,b)
    const power=([avg,extra,aps])=>(avg+extra)*aps
    const formula=([avg,extra,aps])=>'('+avg+' + '+extra+') × '+aps
    const oldDps=power(base),newDps=power(next)
    list.unshift(metric('attackBase','攻擊基礎 DPS',round(oldDps,4),round(newDps,4),'',false,formula(base)+' → '+formula(next)))
    if(v('skillDps')!=null){
      const value=v('skillDps')
      if(value<=0||value>1e14)throw Error('請填目前使用該武器的攻擊技能 DPS。')
      list.unshift(metric('skillModel','同一攻擊技能估算',value,round(value*newDps/oldDps,2),'',false,
        value+' × '+round(newDps,4)+' ÷ '+round(oldDps,4)+'。僅按基礎傷害比例，假設其餘倍率和條件相同。'))
    }
  }
  return list
}
export const visibleStats=displayKeys
