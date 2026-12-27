// 來源優先順序為遊戲進階說明或交易站階級，其次才是版本固定的本機推定。
const kinds={prefix:'前綴',suffix:'後綴',P:'前綴',S:'後綴'}
const mechanisms={desecrated:'褻瀆',crafted:'工藝',fractured:'破裂',veiled:'隱匿'}
const regular=/^(稀有|魔法|rare|magic)$/i
const unknown='階級未知'
const positive=n=>/^[1-9]\d{0,2}$/.test(String(n))
const spaced=(...fields)=>fields.filter(Boolean).join(' ')
export function tradeTier(code){
  const hit=String(code).trim().toUpperCase().match(/^([PST]?)([1-9]\d{0,2})$/)
  return hit?spaced(kinds[hit[1]],'T'+hit[2]):''
}
export function listingGrade(mod,rarity){
  const prefix=mod.label==='一般'?'':mod.label
  const parts=String(mod.tier||'').split('/').map(tradeTier).filter(Boolean)
  if(parts.length)return spaced(prefix,parts.join(' ＋ '))
  if(regular.test(rarity)&&['一般','工藝','破裂','褻瀆','隱匿','異變'].includes(mod.label))return spaced(prefix,unknown)
  return prefix||''
}
export function parsedGrades(stat){
  const labels=[],seen=new Set()
  for(const source of stat.sources||[]){
    const mod=source.modifier,info=mod?.info
    if(!info||seen.has(mod))continue
    seen.add(mod)
    const tiers=(info.tierCandidates?.length?info.tierCandidates:[info.tier]).filter(positive)
    if(!tiers.length)continue
    const label=spaced(kinds[info.generation],mechanisms[info.type],info.tierInferred?'推定':'',tiers.map(n=>'T'+n).join('/'))
    labels.push(label)
  }
  return labels.join(' ＋ ')
}
function header(text){
  const generation=/前綴|\bPrefix\b/i.test(text)?'前綴':/後綴|\bSuffix\b/i.test(text)?'後綴':''
  if(!generation)return ''
  const tag=/褻瀆|desecrated/i.test(text)?'褻瀆':/工藝|crafted/i.test(text)?'工藝':/破裂|fractured/i.test(text)?'破裂':''
  const number=text.match(/(?:階層|階級|Tier)\s*[:：]?\s*(\d{1,3})(?!\d)/i)?.[1]
  return spaced(generation,tag,positive(number)?'T'+number:unknown)
}
const keyFor=text=>text.replace(/[(（][+-]?\d+(?:\.\d+)?\s*[-–~至]\s*[+-]?\d+(?:\.\d+)?[)）]/g,'')
  .replace(/(?:\s|\+|＋|點(?=力量|智慧|敏捷))/g,'').replaceAll('％','%')
export function filterGrade(stat,sheet,lines){
  if(['property','pseudo'].includes(stat.tag))return ''
  const explicit=parsedGrades(stat)
  if(explicit)return explicit
  if(!sheet?.rare||!['explicit','desecrated','crafted','fractured'].includes(stat.tag))return ''
  const key=keyFor(stat.text||'').replace('#',String(stat.roll?.value))
  const matches=lines?.filter(line=>keyFor(line.text)===key)
  return matches?.length===1?matches[0].label:unknown
}
function structure(s){
  const values=[]
  const pattern=s.toLowerCase().replace(/\s/g,'').replace(/\+?\d+(?:\.\d+)?/g,v=>{values.push(+v);return '#'})
  return {pattern,values}
}
function infer(lines,table,level){
  const counts=new Map()
  for(const {pattern} of lines)counts.set(pattern,(counts.get(pattern)||0)+1)
  for(const row of lines){
    if(row.label||row.special||counts.get(row.pattern)!==1||!row.values.length)continue
    const matches=table.filter(([pattern,,ilvl,bounds,conflicts])=>pattern===row.pattern&&
      ilvl<=level&&row.values.length*2===bounds.length&&!conflicts.some(k=>counts.has(k))&&
      row.values.every((n,i)=>n>=bounds[i*2]&&n<=bounds[i*2+1]))
    if(matches.length===1)row.label='推定 '+tradeTier(matches[0][1])
  }
}
// PoB 的 Implicits 是行數。固定詞綴、符文與合計數值不套一般前後綴池。
export function copiedGrades({lines,mods,pob,rarity,game,db,base,level,translate}){
  if(!regular.test(rarity))return []
  const actual=new Set(mods),out=[]
  const start=lines.findIndex(l=>pob?/^Implicits\s*:/i.test(l):/^物品等級\s*[:：]/.test(l))
  if(start<0)return []
  let skip=pob?Number(lines[start].split(':')[1])||0:0
  let grade=null,grouped=false,group=0
  for(const source of lines.slice(start+1)){
    if(/^-{3,}/.test(source)){grade=null;grouped=false;continue}
    if(/^\{.+\}$/.test(source)){grade=header(source);grouped=true;group++;continue}
    if(!actual.has(source))continue
    if(skip>0){skip--;continue}
    if(grouped&&!grade||/^(?:賦予技能|授予技能|Grants Skill|備註|Note|Account|帳號)\s*[:：]/i.test(source))continue
    if(/\((?:implicit|enchant|rune|符文|固定詞綴|增幅|附魔)\)$|^\{(?:implicit|enchant|rune)\}/i.test(source))continue
    const special=/\((?:desecrated|crafted|fractured|褻瀆|已工藝|已破裂)\)$|^\{.+?\}/i.test(source)
    const text=source.replace(/^\{[^}]+\}/,'').trim()
    if(!text||text.length>350||out.length>=30)continue
    out.push({text,label:grade,group:grouped?group:0,special,...structure(translate(text))})
  }
  const baseInfo=db.bases[db.byName.get(base)||base]
  const pool=db.tiers?.pools[baseInfo?.tierSet]
  if(game===2&&pool&&level>0&&level<=100&&!lines.some(l=>/催化劑|catalyst|已聖化|sanctified|^(?:品質|Quality)\s*\(/i.test(l)))
    infer(out,pool.map(i=>db.tiers.rows[i]),level)
  return out.map(({text,label,group})=>({text,label:label||unknown,group}))
}
export function listingGrades(item){
  if(!regular.test(item.rarity))return []
  return (item.mods||[]).filter(m=>m.tier||['一般','工藝','褻瀆','破裂','異變','隱匿'].includes(m.label))
    .map(m=>({text:m.text,label:listingGrade(m,item.rarity)}))
}
export function gradeStyle(label){
  return label.includes(unknown)?'unknown':label.includes('推定')?'inferred':/\bT1\b/.test(label)?'best':/\bT[0-9]/.test(label)?'known':'plain'
}

export function gradeGroups(lines){
  const groups=[]
  for(const row of lines){
    const prev=groups.at(-1)
    if(row.group&&row.group===prev?.group&&prev.label===row.label)prev.text+='\n'+row.text
    else groups.push({...row})
  }
  return groups
}
export function rankNumbers(labels){
  const found=labels.flatMap(text=>text?.match(/\bT\d+\b/g)||[])
  return [...new Set(found)].sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)))
}

// 合計條件沿用原交易 ID，只借用相同屬性的單條數值，不能把合計當作實際階級。
const references={
  pseudo_total_life:'#tomaximumlife',pseudo_total_mana:'#tomaximummana',
  pseudo_increased_movement_speed:'#%increasedmovementspeed',
  pseudo_total_fire_resistance:'#%tofireresistance',pseudo_total_cold_resistance:'#%tocoldresistance',
  pseudo_total_lightning_resistance:'#%tolightningresistance',pseudo_total_chaos_resistance:'#%tochaosresistance',
  pseudo_total_strength:'#tostrength',pseudo_total_dexterity:'#todexterity',pseudo_total_intelligence:'#tointelligence'
}
// 只對確定是同一段傷害的兩端取平均，不能把機率和投射物數量混在一起。
const damageRange=/^(?:adds#to#(?:cold|fire|lightning|physical)damage(?:toattacks)?|alliesinyourpresencedeal#to#addedattack(?:cold|fire|lightning|physical)damage|#to#physicalthornsdamage)$/
// 交易詞綴與階級表的文字版本不同，以已核對的交易代碼對應，不做模糊比對。
const tierAliases={
  'explicit.stat_2463230181':'bowattackshave#%surpassingchancetofireanadditionalprojectile',
  'explicit.stat_2321178454':'#%surpassingchancetopierceatarget',
  'explicit.stat_2045949233':'#%surpassingchanceforslamskillsyouuseyourselftocauseanaftershock',
  'explicit.stat_239367161':'causes#%increasedstunbuildup',
  'explicit.stat_791928121':'causes#%increasedstunbuildup'
}
const tierIndexes=new WeakMap()
function patternsById(db,trade){
  if(tierIndexes.has(trade))return tierIndexes.get(trade)
  const map=new Map()
  for(const [label,ids] of Object.entries(trade.labels)){
    const pattern=db.mods[label]?.toLowerCase().replace(/[\s+]/g,'')
    if(!pattern||(pattern.split('#').length!==2&&!damageRange.test(pattern)))continue
    for(const id of ids)if(id.startsWith('explicit.')){
      map.set(id,map.has(id)&&map.get(id)!==pattern?null:pattern)
    }
  }
  for(const [id,pattern] of Object.entries(tierAliases))if(map.has(id))map.set(id,pattern)
  // 地圖稀有度與裝備稀有度的舊譯名相同，但交易代碼和階級池不同。
  for(const [id] of trade.season?.maps||[])map.delete(id)
  for(const [id,pattern] of Object.entries(references))map.set('pseudo.'+id,pattern)
  tierIndexes.set(trade,map)
  return map
}

// 使用搜尋目標的完整一般詞綴池，不用貼上物品的物等截掉可搜尋的高階詞綴。
export function tierRanges(db,trade,bases,level=Infinity){
  if(!db?.tiers||!trade)return null
  const pools=new Set()
  for(const base of bases){
    const key=db.bases[base]?.tierSet??db.bases[db.byName.get(base)]?.tierSet
    if(key!=null)pools.add(key)
  }
  if(!pools.size)return null
  const patterns=patternsById(db,trade),tables=new Map()
  for(const pool of pools)for(const index of db.tiers.pools[pool]){
    let [pattern,code,required,bounds]=db.tiers.rows[index]
    if(required>level)continue
    if(pattern==='grenadeskillshave#cooldownuses')pattern='grenadeskillshave#cooldownuse'
    if(pattern==='#%chanceforspellskillstofire#additionalprojectiles'){
      // 交易條件固定「額外 2 個」，只有機率可填。
      if(bounds[2]!==2||bounds[3]!==2)continue
      pattern='#%chanceforspellskillstofire2additionalprojectiles'
      bounds=bounds.slice(0,2)
    }
    if(bounds.length!==(damageRange.test(pattern)?4:2))continue
    if(!tables.has(pattern))tables.set(pattern,new Map())
    const table=tables.get(pattern),prev=table.get(code)
    // 同一部位的不同底材若在同級有不同數值，指定底材後才提供該級。
    if(!table.has(code))table.set(code,bounds)
    else if(prev&&prev.some((n,i)=>n!==bounds[i]))table.set(code,null)
  }
  const choices=new Map()
  for(const [pattern,table] of tables){
    const list=[]
    for(const [code,bounds] of table)if(bounds){
      // [最小傷害低值、高值，最大傷害低值、高值]。保留半點，避免排除邊界值。
      const [lo,hi,endLo,endHi]=bounds,average=bounds.length===4
      const min=average?(lo+endLo)/2:lo,max=average?(hi+endHi)/2:hi
      list.push({code,min,max,average,tier:'T'+code.slice(1),kind:kinds[code[0]]})
    }
    list.sort((a,b)=>a.code[0].localeCompare(b.code[0])||Number(a.code.slice(1))-Number(b.code.slice(1)))
    if(list.length)choices.set(pattern,list)
  }
  return stat=>{
    if(!stat.roll||stat.roll.tradeInvert||stat.roll.isNegated||!stat.tradeId?.length)return
    const first=patterns.get(stat.tradeId[0])
    if(first&&stat.tradeId.every(id=>patterns.get(id)===first))return choices.get(first)
  }
}
