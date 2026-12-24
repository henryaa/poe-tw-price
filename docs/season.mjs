import {clean} from './core.mjs'

// 保留固定數字，例如「每 10 未保留的精魂」。只有交易詞庫的 # 才代表可變值。
const fold=s=>s.normalize('NFKC').toLowerCase().replace(/[\s+]/g,'')
const shape=s=>s.replace(/-?\d+(?:\.\d+)?|#/g,'#')
const escape=s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
const cache=new WeakMap()
function indexFor(season){
  if(cache.has(season))return cache.get(season)
  const index=new Map()
  for(const [group,entries] of Object.entries(season)){
    for(const [id,zh,en] of entries){
      for(const label of [zh,en]){
        const template=fold(label)
        const key=shape(template)
        const pattern=new RegExp('^'+template.split('#').map(escape).join('(-?\\d+(?:\\.\\d+)?)')+'$')
        if(!index.has(key))index.set(key,[])
        index.get(key).push({id,kind:id.split('.')[0],pattern,map:group==='maps'})
      }
    }
  }
  cache.set(season,index)
  return index
}

const sourceTags=[
  ['implicit',/固定詞綴|固定|汙染附魔|implicit/i],
  ['fractured',/破裂|fractured/i],['desecrated',/褻瀆|desecrated/i],
  ['crafted',/工藝|crafted/i],['rune',/符文|增幅|rune|augment/i],['enchant',/附魔|enchant/i]
]
const sourceOf=tag=>sourceTags.find(([,re])=>re.test(tag))?.[0]||'explicit'
const suffix=/\s*\((固定詞綴|固定|已?破裂|已?褻瀆|已?工藝|符文|增幅|附魔|implicit|fractured|desecrated|crafted|rune|augment|enchant)\)$/i
const strip=s=>clean(s).normalize('NFKC').replace(/(\d)\([+-]?[\d.]+\s*[-–~至]\s*[+-]?[\d.]+\)/g,'$1')
  .replace(/\s*—\s*無法變動的值$/,'').trim()

// 僅補上解析引擎未列出的詞條。沿用手動比對列，預設不勾選。
export function appendSeasonMods(sheet,text,{season,equivalents},rows){
  if(!season||sheet.bulk||sheet.gem||sheet.unid||!text.includes('\n'))return
  const lines=text.split(/\r?\n/).map(strip)
  const start=lines.findIndex(s=>/^-{4,}$/.test(s))
  if(start<0)return
  const index=indexFor(season)
  // 授予技能可能和增幅同段，舊引擎會將技能歸到 rune 而漏掉交易代碼。
  // 僅在引擎來源和官方詞庫都唯一指向同一技能時修正。
  for(const row of rows){
    if(row.tradeId?.length||row.sources?.length!==1)continue
    const ids=row.sources[0].stat?.stat?.trade?.ids?.skill
    if(ids?.length!==1||!ids[0].startsWith('skill.'))continue
    if(index.get(shape(fold(row.text||'')))?.some(c=>c.id===ids[0])){
      row.tradeId=[ids[0]]
      row.tag='skill'
      row.disabled=true
    }
  }
  const used=new Set(rows.flatMap(r=>r.tradeId||[]))
  const extra=sheet.simple?sheet.mods:(sheet.supplement||[])
  for(const row of extra)used.add(row.id)
  const matched=new Set()
  let source='explicit'
  for(let i=start+1;i<lines.length;i++){
    const line=lines[i]
    if(!line||/^----/.test(line)){source='explicit';continue}
    if(line.startsWith('{')){source=sourceOf(line.split(/["—]/)[0]);continue}
    const next=lines[i+1]||''
    for(const pair of [true,false]){
      if(pair&&(!next||/^----|^\{/.test(next)||suffix.test(line)))continue
      const raw=pair?line+'\n'+next:line
      const tag=raw.match(suffix)?.[1]
      const label=raw.replace(suffix,'').trim()
      const value=fold(label)
      const candidates=index.get(shape(value))
      if(!candidates)continue
      let kind=tag?sourceOf(tag):source
      if(!tag&&kind==='explicit'){
        if(/^(命定|Bonded)\s*:/i.test(label))kind='rune'
        if(/^(賦予技能|Grants Skill)\s*:/i.test(label)&&candidates.some(c=>c.kind==='skill'))kind='skill'
        if(sheet.tablet&&/剩餘|uses? remaining/i.test(label))kind='implicit'
      }
      const hits=new Map()
      for(const c of candidates){
        if(kind!==c.kind||c.map&&!sheet.waystone&&!sheet.tablet)continue
        const match=c.pattern.exec(value)
        if(match)hits.set(c.id,match)
      }
      if(!hits.size)continue
      const ids=hits.size===1?[...hits.keys()]:equivalents.find(group=>group.length===hits.size&&group.every(id=>hits.has(id)))
      if(!ids){
        // 同名但未確認等價，保留文字供玩家到自選詞綴比對。
        const unknown=sheet.unmatched??=[]
        if(!unknown.includes(label))unknown.push(label)
        break
      }
      const id=ids[0],match=hits.get(id)
      if(!ids.some(key=>used.has(key))){
        // 碑牌次數只由獨立的次數欄控制，避免沿用原值蓋過手填下限。
        const uses=sheet.tablet&&kind==='implicit'&&/剩餘|uses? remaining/i.test(label)
        const n=!uses&&match.length===2?Number(match[1]):null
        extra.push({id,ids,kind,text:label.replace('\n',' ／ '),value:Number.isFinite(n)?n:null})
        for(const key of ids)used.add(key)
      }
      matched.add(fold(line.replace(suffix,'')))
      if(pair)matched.add(fold(lines[++i].replace(suffix,'')))
      break
    }
  }
  if(!sheet.simple&&extra.length)sheet.supplement=extra
  if(matched.size&&sheet.unmatched)sheet.unmatched=sheet.unmatched.filter(s=>typeof s!=='string'||!matched.has(fold(strip(s).replace(suffix,''))))
}
