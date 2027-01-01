// 精髓保證詞與特殊褻瀆詞不參與一般詞池抽取。
// 物等採用 PoB 詞等作保守篩選，tier 1 僅代表指定精髓結果，並非天然 T1。
const cache=new WeakMap()
// 僅供閱讀。無台服褻瀆交易碼的詞不能用一般顯性碼替代。
const glossary=new Map([
  ['You take ?% of damage from Blocked Hits while Blocking','格擋時仍承受部分擊中傷害（數值未提供）'],
  ['#% more Spell Damage while wielding a Melee Weapon','持近戰武器時，#% 更多法術傷害'],
  ['Invocated Spells deal #% more Damage','祈願觸發的法術造成 #% 更多傷害'],
  ['# to maximum number of Summoned Totems which use Melee Attacks','使用近戰攻擊的召喚圖騰上限 +#'],
  ['Dagger Skills have #% chance to double number of Projectiles fired','匕首技能有 #% 機率使發射的投射物數量加倍'],
  ['#% chance to create an additional Remnant','有 #% 機率額外產生一個痕跡'],
  ['Skills which Throw Traps have # Cooldown Use','投擲陷阱的技能冷卻使用次數 +#'],
  ['#% increased Movement Speed Penalty while Readied','預備狀態下增加 #% 移動速度懲罰']
])
function locate(data,base){
  if(!data?.bases||typeof base!=='string')return
  if(!cache.has(data)){
    const names=new Map(),aliases=new Map()
    for(const [en,[tw,kind,pool]] of Object.entries(data.bases)){
      const info={kind,pool}
      names.set(en,info)
      names.set(tw+'（'+en+'）',info)
      const old=aliases.get(tw)
      aliases.set(tw,old===undefined||old?.kind===kind&&old?.pool===pool?info:null)
    }
    for(const [tw,info] of aliases)if(info)names.set(tw,info)
    cache.set(data,names)
  }
  const name=base.trim()
  // 同一件 FourBodyDexInt11VerisiumUnique1 改名，特殊池仍以舊版 PoB 名稱索引。
  return cache.get(data).get(name)||(['符煉制裁者外衣','Runemastered Reckoner Jacket'].includes(name)?
   cache.get(data).get('Runemastered Torment Jacket'):undefined)
}

function part([tradeId,aliases,en,bounds]){
  const label=aliases[0]||(glossary.has(en)?glossary.get(en)+'（暫譯）':en)
  let index=0
  const text=label.replace(/#/g,()=>{
    const [lo,hi]=bounds[index++]
    return lo===hi?String(lo):lo+'～'+hi
  })
  const [min,max]=bounds.length===2&&en.includes('# to #')?
    bounds[0].map((value,i)=>(value+bounds[1][i])/2):bounds[0]||[1,1]
  return {label,text,min,max,tradeId,aliases:[...aliases],en,bounds:bounds.map(b=>[...b])}
}
function expand(data,base,level,veiled){
  if(typeof level==='string'&&/^\d+$/.test(level))level=Number(level)
  if(!Number.isInteger(level)||level<1||level>100)return []
  const entry=locate(data,base)
  if(!entry)return []
  const keys=veiled?data.pools[entry.pool]:data.classes[entry.kind]
  const table=veiled?data.veiled:data.rows
  const results=[]
  for(const key of keys){
    const row=table[key]
    if(row.level>level)continue
    const parts=row.stats.map(part)
    const {min,max,tradeId}=parts[0]
    const {mod,group,side,tags}=row
    results.push({
      id:mod,group,side,tier:1,level:row.level,weight:0,tags:[...tags],
      min,max,tradeId,parts,label:parts.map(p=>p.label).join(' ／ '),
      text:parts.map(p=>p.text).join(' ／ '),
      ...(veiled?{veiled:true,mode:'reveal'}:{essence:row.essence,mode:row.mode})
    })
  }
  return results
}
export function forgeSpecial(data,base,level){
  return expand(data,base,level,false)
}
// 僅列出 ModVeiled.lua 中有前後綴及相符底材的特殊詞，不推定揭露機率。
export function forgeVeiled(data,base,level){
  return expand(data,base,level,true)
}
