import {tabletTerms,tabletVariants,bloodMods} from './tablets.mjs'

// 只使用目前遊戲的台服交易 ID。物品解析索引中同一 ID 的不同寫法可共用搜尋結果。
export const affixKinds={
  property:'裝備數值',
  explicit:'一般',pseudo:'合計',implicit:'固定',fractured:'破裂',crafted:'工藝',
  rune:'增幅',desecrated:'褻瀆',enchant:'附魔',skill:'技能',sanctum:'聖域',
  imbued:'注能',scourge:'災魘',mercenary:'傭兵',veiled:'隱匿',delve:'掘獄',
  ultimatum:'最後通牒',crucible:'熔火冥獄'
}
const aliases=new Map(Object.entries({
  混抗:'混沌抗性',火抗:'火焰抗性',冰抗:'冰冷抗性',電抗:'閃電抗性',全抗:'元素抗性',
  跑速:'移動速度',移速:'移動速度',攻速:'攻擊速度',施速:'施放速度',血量:'最大生命',
  總混抗:'總混沌抗性',總火抗:'總火焰抗性',總冰抗:'總冰冷抗性',總電抗:'總閃電抗性',總抗:'總抗性',
  es:'能量護盾',爆擊:'暴擊',暴率:'暴擊率',爆率:'暴擊率',物等:'物品等級',打寶:'物品稀有度',
  空前:'空前綴',空後:'空後綴',空詞:'空詞綴',空前綴數:'空前綴',空後綴數:'空後綴',
  賽季詞條:'賽季',賽季詞綴:'賽季',當季:'賽季',熔爐印記:'熔爐標記',血印:'鮮血標記',鮮血印記:'鮮血標記',
  地圖詞條:'地圖詞綴',換界石詞綴:'地圖詞綴',碑牌詞條:'碑牌詞綴',碑牌:'碑牌詞綴',tablet:'碑牌詞綴',tablets:'碑牌詞綴'
}))
const common=[
  'explicit.stat_3299347043','explicit.stat_2923486259','explicit.stat_2250533757',
  'pseudo.pseudo_number_of_empty_prefix_mods','pseudo.pseudo_number_of_empty_suffix_mods',
  'pseudo.pseudo_total_elemental_resistance','pseudo.pseudo_total_chaos_resistance',
  'explicit.stat_3372524247','explicit.stat_4220027924','explicit.stat_1671376347',
  'pseudo.pseudo_total_life','pseudo.pseudo_total_energy_shield','pseudo.pseudo_total_mana'
]
// 部分合計詞綴在交易站同名，顯示其計算對象以便區分。
const labels={
  'pseudo.pseudo_total_elemental_resistance':'+#% 總元素抗性',
  'pseudo.pseudo_total_all_elemental_resistances':'+#% 全部元素抗性',
  'pseudo.pseudo_count_elemental_resistances':'# 條元素抗性',
  'pseudo.pseudo_count_resistances':'# 條抗性',
  'pseudo.pseudo_total_attributes':'+# 能力值總和',
  'pseudo.pseudo_total_all_attributes':'+# 全能力'
}
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s#%+]/g,'').replaceAll('物裡','物理')
const cache=new WeakMap()
function displayName(text,options){
  if(options)return text.replace(/\s*\(#\)$/,'')
  if((text.match(/#/g)||[]).length!==1)return text
  const match=text.match(/^\+?#(%?)\s*(.+)$/)
  if(!match)return text
  return match[2]+(match[1]?'（%）':'')
}

export function affixIndex(trade){
  if(cache.has(trade)&&cache.get(trade).english===trade.english)return cache.get(trade)
  const byId=new Map(),types=new Set()
  const add=(id,text,options)=>{
    const term=normalize(text)
    const previous=byId.get(id)
    if(previous){
      if(!previous.terms.includes(term))previous.terms.push(term)
      return
    }
    const kind=id.split('.')[0]
    const label=(labels[id]||text).replace(/\s*\n\s*/g,' ／ ').trim().replaceAll('物裡','物理')
    const priority=common.indexOf(id)
    const terms=[...new Set([normalize(label),term])]
    // 「攻擊附加冰冷傷害」也能找到「攻擊附加#至#冰冷傷害」。
    if(/#\s*至\s*#/.test(text))terms.push(normalize(text.replace(/#\s*至\s*#/,'')))
    if(kind==='pseudo'&&!terms[0].startsWith('總'))terms.push('總'+term)
    if(/^(?:總|增加)/.test(term))terms.push(term.replace(/^(?:總|增加)/,''))
    types.add(kind)
    byId.set(id,{id,ids:[id],kind,label:displayName(label,options),terms,options,numeric:!options&&text.includes('#'),
      priority:priority<0?common.length:priority})
  }
  for(const row of trade.extra)add(...row)
  for(const [label,ids] of Object.entries(trade.labels))for(const id of ids)add(id,label)
  if(trade.season){
    for(const [group,rows] of Object.entries(trade.season)){
      for(const [id,zh,en] of rows){
        add(id,zh)
        const entry=byId.get(id)
        const mark=id.includes('.forgemarked|')
        if(group==='added'||mark)entry.terms.push('賽季','season')
        if(mark)entry.mark=true
        if(group==='aliases'&&!labels[id]&&!entry.options){
          entry.label=displayName(zh.replace(/\s*\n\s*/g,' ／ '))
          entry.numeric=zh.includes('#')
        }
        if(group==='maps')entry.terms.push('地圖詞綴','mapmods')
        if(!entry.terms.includes(normalize(en)))entry.terms.push(normalize(en))
        if(trade.english)entry.english=en
      }
    }
    if(trade.international){
      for(const id of byId.keys())if(!trade.english[id])byId.delete(id)
      for(const [id,term] of trade.statAliases||[])byId.get(id)?.terms.push(normalize(term))
      for(const [id,zh] of bloodMods){
        const entry=byId.get(id)
        if(!entry)continue
        entry.terms.push('碑牌詞綴','tabletmods','地圖詞綴','mapmods','輻照碑牌','irradiatedtablet','鮮血祝聖','anointinblood',normalize(zh))
        entry.label=zh
        entry.numeric=zh.includes('#')
      }
    }
    for(const [id,{terms,label}] of tabletTerms){
      const entry=byId.get(id)
      if(!entry)continue
      entry.terms.push('碑牌詞綴','tabletmods','地圖詞綴','mapmods',...terms)
      if(label){entry.label=label;entry.numeric=true}
      if(id.startsWith('implicit.')){
        entry.numeric=false
        entry.label=id==='implicit.stat_3376302538'?'強化地圖的頭目':entry.label.split(' ／ ')[0]
      }
      if(id==='explicit.stat_3040603554')entry.label='地圖內含有額外的一個保險箱'
    }
    for(const [id,zh,en] of tabletVariants(trade.season.maps||[])){
      const entry=byId.get(id)
      if(!entry)continue
      entry.terms.push(normalize(zh))
      if(en)entry.terms.push(normalize(en))
    }
    const uses=byId.get('pseudo.pseudo_number_of_uses_remaining')
    if(uses){
      uses.label='碑牌剩餘使用次數'
      uses.terms.push('碑牌詞綴','tabletmods',uses.label)
    }
  }
  for(const [id,english] of Object.entries(trade.english||{})){
    const entry=byId.get(id)
    if(!entry)continue
    entry.english??=english
    entry.terms.push(normalize(english))
  }
  const atlas=trade.international?null:trade.atlas
  if(atlas){
    for(const id of byId.keys())if(!Object.hasOwn(atlas.entries,id))byId.delete(id)
    for(const [id,[mask,en,extra,zh,high=0]] of Object.entries(atlas.entries)){
      if(extra&&!byId.has(id))add(id,extra)
      const row=byId.get(id)
      if(!row)continue
      row.topics=atlas.topics.filter((_,i)=>(i<32?mask:high)&(1<<(i%32)))
      const note=atlas.notes?.[id]
      if(note){
        row.note=note
        if(note.hint)row.terms.push(normalize(note.hint))
        if(note.reference)row.terms.push(normalize(note.reference))
      }
      row.bilingual=zh&&!!en
      row.english=en
      if(en)row.terms.push(normalize(en))
      if(!zh)row.noChinese=true
    }
    for(const [id,alias] of atlas.aliases||[])byId.get(id)?.terms.push(normalize(alias))
  }
  for(const ids of trade.equivalents){
    if(!ids.every(id=>byId.has(id)))continue
    const entry=byId.get(ids[0])
    entry.ids=ids
    if(atlas)entry.topics=entry.topics.filter(t=>ids.every(id=>byId.get(id).topics.includes(t)))
    for(const id of ids.slice(1)){
      entry.terms=[...new Set([...entry.terms,...byId.get(id).terms])]
      byId.set(id,entry)
    }
  }
  const kinds=Object.keys(affixKinds).filter(t=>types.has(t))
  const rows=[...new Set(byId.values())].sort((a,b)=>a.priority-b.priority||kinds.indexOf(a.kind)-kinds.indexOf(b.kind)||a.label.length-b.label.length)
  const names=new Map()
  for(const row of rows){
    const name=row.kind+' '+row.label
    if(!names.has(name))names.set(name,[])
    names.get(name).push(row)
  }
  // 其餘同名列沒有資料證明可以互換，保留各自的搜尋代碼。
  for(const same of names.values())if(same.length>1){
    for(const row of same){
      const code=row.id.split('.').at(-1).replace(/^stat_/,'')
      row.ambiguous=true
      row.label+='〔'+code+'〕'
      row.terms.push(code)
    }
  }
  const result={byId,rows,kinds,english:trade.english,atlas}
  cache.set(trade,result)
  return result
}

// 只按明示的語義及目前目標的階級池篩選。偽屬性的參考區間不能視為前後綴。
export function scopedAffixes(rows,topic,side,ranges){
  if(!topic&&!side)return rows
  return rows.filter(r=>{
    if(!r.topics)return false
    if(topic==='未知'?r.topics.length:topic&&!r.topics.includes(topic))return false
    if(!side)return true
    const pool=r.kind==='explicit'?ranges?.(extraRow(r)):null
    return side==='未知'?!pool:!!pool?.some(t=>t.kind===side)
  })
}
export function findAffixes(index,input='',kind=''){
  if(index.atlas&&index.byId.has(input.trim())){
    const row=index.byId.get(input.trim())
    return !kind||kind===row.kind?[row]:[]
  }
  if(index.atlas)input=input.replace(/引路石/g,'換界石')
  const words=input.trim().split(/[\s,，]+/).map(normalize).filter(Boolean).map(t=>aliases.get(t)||t)
  if(!words.length)return kind?index.rows.filter(r=>r.kind===kind):index.rows
  const exact=[],other=[],phrase=words.join(''),literal=normalize(input)
  for(const row of index.rows){
    if(kind&&row.kind!==kind)continue
    if(row.terms.includes(literal)){exact.push(row);continue}
    if(!words.every(w=>row.terms.some(t=>t.includes(w))||row.ids.includes(w)))continue
    if(row.terms.includes(phrase)||row.ids.includes(words[0]))exact.push(row)
    else other.push(row)
  }
  if(words.includes('賽季')||words.includes('season'))exact.sort((a,b)=>Number(!!b.mark)-Number(!!a.mark))
  return exact.concat(other)
}

// 只在完整代碼主體、台英兩種說明與數值格式都一致時提供自選列的機制切換。
export function equivalentKinds(index,id){
  const source=index?.byId.get(id)
  if(!index?.atlas||source?.ids.length!==1||!source.bilingual||source.options||source.ambiguous)return []
  const key=id.slice(id.indexOf('.'))
  if(!/^\.stat_\d+$/.test(key))return []
  const kinds=['explicit','fractured','crafted','rune','desecrated']
  if(!kinds.includes(source.kind))return []
  return kinds.map(k=>index.byId.get(k+key)).filter(r=>r?.ids.length===1&&r.bilingual&&!r.options&&!r.ambiguous&&
    r.label===source.label&&r.english===source.english&&r.numeric===source.numeric)
}
export function extraRow(entry){
  return {
    custom:true,english:entry.english,text:entry.label,tag:entry.kind,tradeId:[...entry.ids],disabled:false,
    roll:entry.numeric?{}:undefined,options:entry.options,option:entry.options?.[0][0]
  }
}

export const sameTradeIds=(a,b)=>a?.length>0&&a.length===b?.length&&a.every(id=>b.includes(id))
