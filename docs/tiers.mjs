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
