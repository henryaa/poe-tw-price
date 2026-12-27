import {tuneRows,repairTriple,includeHiddenZero} from './price-numbers.mjs'
import {annotateItem,applyPrecision,waystoneSheet} from './precision.mjs'
// 只有本機解析會接觸整份物品文字。交易站只接收結構化條件。
import {globalLink,inMarket,languageData} from './realm.mjs'
import {parseItem,request,catalog} from './core.mjs'
import {appendSeasonMods,bindRecognition,scopeRecognition} from './season.mjs'

export const defaults={realm:'tw',clientLanguage:'cmn-Hant',currency:null,collapseListings:'api',activateStockFilter:false,merchantOnly:false}
export const presetLabels={
  'filters.preset_exact':'精確比對','filters.preset_pseudo':'綜合屬性','filters.preset_base_item':'底材比較',
  'filters.preset_bulk':'大宗條件','filters.preset_unique':'傳奇','filters.preset_item':'物品'
}
export const mechanismNames={any:'不限',normal:'一般',crafted:'工藝',fractured:'破裂',rune:'增幅',desecrated:'褻瀆'}
export const types={Unique:'傳奇',Rare:'稀有',Magic:'魔法',Normal:'普通',Gem:'寶石',Currency:'通貨',DivinationCard:'命運卡'}
const props={
  'item.energy_shield':'能量護盾','item.runic_ward':'保護','item.ward':'保護','item.armour':'護甲值','item.evasion_rating':'閃避值',
  'item.block':'格擋率','item.total_dps':'總 DPS','item.physical_dps':'物理 DPS','item.elemental_dps':'元素 DPS',
  'item.crit':'暴擊率','item.aps':'每秒攻擊次數','item.spirit':'精魂','item.reload_time':'裝填時間',
  'item.base_percentile':'底材百分位','item.has_empty_modifier':'空詞綴','item.has_elemental_affix':'元素詞綴',
  'item.duplicates':'重複數量','item.item_quantity':'物品數量','item.item_rarity':'物品稀有度','item.pack_size':'怪物群大小',
  'pseudo.pseudo_total_elemental_resistance':'總元素抗性','pseudo.pseudo_total_chaos_resistance':'總混沌抗性',
  'pseudo.pseudo_total_fire_resistance':'總火焰抗性','pseudo.pseudo_total_lightning_resistance':'總閃電抗性',
  'pseudo.pseudo_total_cold_resistance':'總冰冷抗性','pseudo.pseudo_total_life':'總生命','pseudo.pseudo_total_mana':'總魔力',
  'pseudo.pseudo_total_strength':'總力量','pseudo.pseudo_total_dexterity':'總敏捷','pseudo.pseudo_total_intelligence':'總智慧',
  'pseudo.pseudo_increased_movement_speed':'移動速度'
}
const categoryNames={Boots:'鞋子',Gloves:'手套',Helmet:'頭部',Belt:'腰帶',Ring:'戒指',Amulet:'項鍊',Jewel:'珠寶','Body Armour':'胸甲',Spear:'長矛',Wand:'法杖',Bow:'弓',Shield:'盾牌',Crossbow:'弩',Quiver:'箭袋'}
const rarityLine=/^稀有度\s*[:：]/gm
const percent=new Set(['item.block','item.crit','item.base_percentile'])
export const pairCoins={divine_chaos:['divine','chaos'],divine_exalted:['divine','exalted'],exalted_chaos:['exalted','chaos']}
export const ages=[['','不限時間'],['1day','1 天內'],['3days','3 天內'],['1week','1 週內'],['2weeks','2 週內'],['1month','1 個月內'],['2months','2 個月內']]

export async function openMarket(game,read,realm='tw') {
  if(game!==1 && game!==2)throw Error('遊戲版本無效。')
  if(game===2&&!['tw','intl'].includes(realm))throw Error('無法確認交易市場，請選擇台服或國際服。')
  const get=read|| (async path=>{
    const r=await fetch(new URL(path,import.meta.url))
    if(!r.ok)throw Error('無法讀取 '+path)
    return new Uint8Array(await r.arrayBuffer())
  })
  const [mod,pack,raw,atlas]=await Promise.all([
    import('./engine/poe'+game+'.mjs'),get('engine/poe'+game+'.pack'),get('data/poe'+game+'.json'),
    game===2&&realm==='tw'?Promise.resolve().then(()=>get('data/affix-tw.json'))
      .then(bytes=>JSON.parse(new TextDecoder().decode(bytes))).catch(()=>null):null
  ])
  const db=catalog(JSON.parse(new TextDecoder().decode(raw)))
  // 分類表缺漏時仍可沿用本機詞庫。不以其他市場的詞庫代替。
  if(atlas?.realm==='tw'&&atlas.version==='1.0'&&Array.isArray(atlas.topics)&&atlas.topics.length<=64&&atlas.topics.every(t=>typeof t==='string')&&
    atlas.entries?.['explicit.stat_2923486259']&&Object.keys(atlas.entries).length>6500&&
    Object.values(atlas.entries).every(row=>Array.isArray(row)&&Number.isInteger(row[0])&&
      typeof row[1]==='string'&&typeof row[2]==='string'&&typeof row[3]==='boolean'&&
      (atlas.topics.length<=32||Number.isInteger(row[4])))&&
    (atlas.aliases===undefined||Array.isArray(atlas.aliases)&&atlas.aliases.every(r=>Array.isArray(r)&&typeof r[1]==='string'&&Object.hasOwn(atlas.entries,r[0])))){
    db.trade.atlas=atlas
    // 限台服官方原文。自譯提示與跨機制英文參考均不得加入剪貼簿解析。
    db.trade.season.atlas=Object.entries(atlas.entries)
      .filter(([id,row])=>row[2]&&!atlas.notes?.[id]?.review)
      .map(([id,[,en,extra]])=>[id,extra,en])
  }
  await mod.start(pack)
  if(realm!=='intl'){
    if(game===2)bindRecognition(db.trade)
    return {game,mod,db}
  }
  const [english,data,names]=await Promise.all([
    import('./engine/poe'+game+'-en.mjs'),get('engine/poe'+game+'-en.pack'),get('data/poe'+game+'-en.json')
  ])
  await english.start(data)
  const global=languageData(english,JSON.parse(new TextDecoder().decode(names)),db)
  if(game===2)bindRecognition(db.trade)
  return {game,mod,db,global}
}

// 兩種常見的繁中排版差異。只調整數字詞綴，不改名牌、需求或敘述。
function plainAlt(text) {
  return text.split('\n').map(l=>{
    if(/[：:{}]/.test(l)|| !/\d/.test(l))return l
    return l.replace(/(\d|%|\))\s+(?=[\u3400-\u9fff])/g,'$1').replace(/([\u3400-\u9fff])\s+(?=[+-]?\d)/g,'$1')
      .replace(/^([+-]?\d+)(敏捷|力量|智慧)(?=\s|$)/,'$1點$2')
  }).join('\n')
}
function safelyParse(mod,text){
  try{return mod.parse(text)}catch{return {ok:false}}
}
const marketStats=new WeakMap()
export function analyze(text,market,options={}){
  if(market.game===2&&market.db.trade.atlas)text=text.replace(/^減少\s*(\d+(?:\.\d+)?)%\s*對你施加的冰緩效果(?=\s*(?:\r?$|\())/gm,'減少$1%你所承受的冰緩效果')
  const sheet=analyzeItem(text,market,options)
  annotateItem(sheet,text)
  if(sheet?.game===2){
    const {trade}=market.db
    marketStats.set(sheet,trade)
    appendSeasonMods(sheet,text,trade,allRows(sheet))
    let stoneMods
    if(sheet.waystone&&sheet.unmatched?.length){
      const en=/^Rarity\s*:/mi.test(text)
      const mod=en?market.global.engine:market.mod
      mod.setHostOptions?.({language:en?'en':'cmn-Hant',uiLanguage:'cmn-Hant'})
      const raw=text.replace(/\r/g,'')
      stoneMods=safelyParse(mod,raw).item?.newMods
      if(sheet.unmatched.length>1&&!stoneMods?.length){
        const header=raw.slice(0,raw.indexOf('\n--------'))
        if(header&&raw.includes('\n--------'))
          stoneMods=safelyParse(mod,[header,...sheet.unmatched].join('\n--------\n')).item?.newMods
      }
    }
    scopeRecognition(sheet,trade,text,stoneMods)
  }
  if(sheet&&market.db.trade.atlas){
    const allowed=market.db.trade.atlas.entries
    const rows=allRows(sheet)
    tuneRows(rows,sheet.tolerance)
    repairTriple(sheet,text,rows,allowed)
  }
  if(sheet&&market.global)sheet.global=market.global
  return sheet
}
function analyzeItem(text,market,{league='標準模式',tolerance=10,candidate='',presetId='',hit}={}) {
  const {game,db,global}=market
  if(!text.trim())return null
  if(text.length>16000||text.split('\n').length>260||(text.match(/\(rune\)/g)||[]).length>15)throw Error('物品文字過長，請一次貼上一件。')
  if(!Number.isInteger(tolerance)||tolerance<0||tolerance>50)throw Error('容差請填 0 至 50 的整數。')
  const clean=text.replace(/^\ufeff/,'').replace(/\r/g,'').trim()
  const en=/^Rarity\s*:/mi.test(clean)
  if(en&&!global)throw Error('偵測到英文物品，請先切換到國際服。')
  const mod=en?global.engine:market.mod
  const language=en?'en':'cmn-Hant'
  if((clean.match(/^(?:稀有度|Rarity)\s*[:：]/gmi)||[]).length>1)throw Error('請一次只貼上一件物品。')
  if(!clean.includes('\n')){
    const word=global?.lookup.get(clean.toLowerCase())||clean
    const item={...parseItem(word,db),game,simple:true}
    if(global)item.ref=global.names[word]?.find(n=>n.toLowerCase()===clean.toLowerCase())
    if(hit?.name===item.name){
      if(item.gem&&hit.level>0&&hit.level<100)item.level=hit.level
      if(item.bulk&&hit.quantity>=1&&hit.quantity<100000)item.stack=hit.quantity
    }
    return item
  }
  if(!en&&!clean.match(rarityLine))throw Error('找不到物品稀有度，請複製完整物品。')
  if(/^(?:稀有度\s*[:：]\s*任務|Rarity\s*:\s*Quest)/mi.test(clean))throw Error('任務物品無法查價。')
  if(game===2){
    const stone=waystoneSheet(clean)
    if(stone)return stone
  }
  // 目前的內嵌解析器尚未識別這件國際服傳奇。只接受完整且相符的名稱、底材與稀有度。
  if(game===2&&global&&/^(?:Item Class: Tablets\nRarity: Unique\nAnoint in Blood\nIrradiated Tablet|物品種類: 碑牌\n稀有度: 傳奇\n鮮血祝聖\n輻照碑牌)\n-{4,}/i.test(clean.replace(/[:：]\s*/g,': '))){
    // 召喚 Sanguar 的敘述目前沒有獨立交易代碼，保留原文供玩家核對。
    const unmatched=clean.split('\n').filter(s=>/Blood from slain Enemies in Map merge to summon the Sanguar/i.test(s))
    return {game,name:'Anoint in Blood',base:'Irradiated Tablet',unique:true,known:true,kind:'傳奇',unmatched,
      simple:true,mods:[],stack:1,bulk:false,unid:/^(?:未鑑定|Unidentified)$/mi.test(clean),
      corrupted:/^(?:已?[汙污]染|Corrupted)$/mi.test(clean)}
  }
  const input=clean.replace(/^\{[^\n}]+\}$/gm,l=>l.replace(/(?:階級|階層)\s*[:：]\s*(\d+)/g,'階層：$1')).replace(/^(物品種類|稀有度|物品等級|堆疊數量)\s*[:：]\s*/gm,'$1: ')
  mod.setHostOptions?.({language,uiLanguage:'cmn-Hant',searchStatRange:tolerance})
  let parsed=safelyParse(mod,input)
  if(!en&&game===2&&!input.includes('{')&&(!parsed.ok||!parsed.item.newMods?.length||parsed.unknownModifiers?.length)){
    const alt=plainAlt(input)
    if(alt!==input){
      const p=safelyParse(mod,alt)
      if(p.ok&&(!parsed.ok||p.item.newMods.length>parsed.item.newMods.length))parsed=p
    }
  }
  let basic
  if(!en)try{basic=parseItem(clean,db)}catch{}
  if(!parsed.ok){
    if(!basic||!basic.known)throw Error('尚未辨識這件物品。請確認遊戲版本，或輸入物品、底材全名。')
    return {...basic,game,simple:true,limited:true}
  }
  // 普通複製若因一條未知文字漏掉整段，只在原本完全沒有顯性列時拆段重讀。
  // 不拆進階描述、帶機制的段落或跨行效果，不用備援結果改變物品身分。
  let recovered=false
  if(game===2&&basic?.rare&&basic.unmatched.length&&!input.includes('{')&&
    !parsed.item.newMods.some(m=>m.info?.type==='explicit')){
    const boundary=input.lastIndexOf('\n--------\n')
    const lines=input.slice(boundary+10).split('\n')
    if(boundary>0&&lines.length>=2&&lines.length<=12&&lines.every(l=>l&&!/[()（）:：]|地面強化/.test(l))){
      const retry=safelyParse(mod,input.slice(0,boundary+10)+lines.join('\n--------\n'))
      if(retry.ok&&retry.item.info.refName===parsed.item.info.refName&&retry.item.rarity===parsed.item.rarity&&
        retry.item.newMods.some(m=>m.info?.type==='explicit')){
        parsed=retry
        recovered=true
      }
    }
  }
  const original=parsed.item
  const unique=original.rarity==='Unique', unid=!!original.isUnidentified
  const variants=unique&&unid?mod.candidates(original):[]
  const chosen=candidate&&variants.find(x=>x.refName===candidate)
  const item=chosen?(game===1?mod.makeIdentifiedUnique(chosen,original):{...original,info:chosen}):original
  const {presets,active}=mod.createPresets(item,{...defaults,realm:global?'intl':'tw',clientLanguage:language,tolerance,searchStatRange:tolerance,league})
  const preset=presets.find(p=>p.id===(presetId||active))||presets[0]
  if(!preset)throw Error('沒有適用的查詢條件，請改用完整物品名稱。')
  const f=preset.filters
  const category=categoryNames[item.category]||clean.match(/^物品種類\s*[:：]\s*([^\n]+)/m)?.[1]||'同類物品'
  const bulk=mod.apiToSatisfySearch(item,preset)==='bulk'&&!!item.info.tradeTag
  const tag=bulk?item.info.tradeTag:null
  const gem=item.info.namespace==='GEM'||basic?.gem
  const name=chosen?.name||item.name||item.info.name
  const base=unid?original.info.name:(item.baseType||f.searchExact?.baseType||item.info.name)
  const stack=basic?.stack||item.stackSize?.current||1
  const rare=['Normal','Rare','Magic'].includes(item.rarity)&&!bulk&&!gem
  const kind=bulk?'交換':gem?'寶石':types[item.rarity]||basic?.kind||'物品'
  const isDouble=/^雙重\s*(?:Corrupted|汙染|污染)/mi.test(clean)
  const corrupted=item.isCorrupted||isDouble
  const sheet={game,mod,item,preset,presets,name,base,category,bulk,tag,rare,kind,gem,stack,unique,unid,known:true,
    variants,candidate:chosen?.refName||'',lvl:item.itemLevel||0,level:item.gemLevel||basic?.level||0,
    quality:item.quality||0,corrupted,isDouble,unmatched:parsed.unknownModifiers||[],tolerance}
  if(recovered)sheet.unmatched=[...new Set([...sheet.unmatched,...basic.unmatched])]
  if(gem && !Number.isFinite(f.gemLevel?.value) && sheet.level && f.gemLevel)f.gemLevel.value=sheet.level
  if(!bulk && !gem && !unid && !preset.stats.length && basic?.mods?.length){
    sheet.supplement=basic.mods
    sheet.unmatched=basic.unmatched
  }
  // 未知末行有時使主解析器整段略過顯性詞。只補回唯一匹配的手動列，不預先勾選。
  if(db.trade.atlas&&rare&&!unid&&basic?.unmatched?.length&&!original.newMods.some(m=>m.info?.type==='explicit')){
    sheet.unmatched=[...new Set([...sheet.unmatched,...basic.unmatched])]
    if(!sheet.supplement)sheet.supplement=basic.mods.filter(m=>m.kind==='explicit'&&Object.hasOwn(db.trade.atlas.entries,m.id))
  }
  return sheet
}

export function allRows(sheet){
  if(sheet.simple)return []
  return sheet.preset.stats.flatMap(s=>s.group?[s.meta,...s.stats]:[s]).filter(Boolean)
}
export function describeStat(stat){
  if(stat.preciseText)return stat.preciseText
  const id=stat.tradeId?.[0], v=stat.roll?.value, text=(stat.text||stat.statRef||'詞綴').trim()
  if(props[id])return props[id]+(Number.isFinite(v)?' '+v+((percent.has(id)||text.includes('%'))?'%':''):'')
  if(!Number.isFinite(v))return text.replace(/:\s*#$/,'').replace(/^Duplicates$/,'重複數量')
  if(text.startsWith('Duplicates:'))return '重複數量 '+v
  if((text.match(/#/g)||[]).length>1)return text+'（均值 '+v+'）'
  return text.replace('#',String(v)).replace(/\+-/g,'-')
}
export {parsedGrades as statTiers} from './tiers.mjs'
export function markStat(sheet,stat,mode) {
  if(!sheet.mod.mechanismOptions(stat,sheet.item).includes(mode))throw Error('這條詞綴無法切換到指定的機制。')
  sheet.mod.selectMechanism(allRows(sheet),stat,mode)
}
export function normalizeRange(a,b){
  const out={}
  for(const [k,n] of [['min',a],['max',b]]){
    if(n===''||n==null)continue
    if(!Number.isFinite(Number(n))||Math.abs(Number(n))>9999999)throw Error('請檢查篩選數值。')
    out[k]=Number(n)
  }
  if(out.min>out.max)throw Error('上限必須大於或等於下限。')
  return out
}

export function addCustomFilters(query,custom){
  const enabled=custom.filter(s=>!s.disabled)
  if(!enabled.length)return
  // 額外指定的每一條都必須成立，不能改變原物品的計數或傭兵條件組。
  const groups=(query.stats??=[])
  let required=groups.find(g=>g.type==='and'&&!g.disabled)
  if(!required){required={type:'and',filters:[]};groups.unshift(required)}
  const used=new Set(required.filters.filter(f=>!f.disabled).map(f=>f.id))
  for(const stat of enabled){
    const ids=stat.tradeId
    if(ids.some(id=>used.has(id)))throw Error('「'+stat.text+'」已經勾選，請取消重複的條件。')
    if(stat.options&&!stat.options.some(([v])=>v===stat.option))throw Error('請確認「'+stat.text+'」的選項。')
    let value
    try{
      value=stat.options?{option:stat.option}:normalizeRange(stat.roll?.min,stat.roll?.max)
    }catch(e){throw Error('「'+stat.text+'」'+e.message)}
    if(ids.length===1)required.filters.push({id:ids[0],value})
    else groups.push({type:'count',value:{min:1},filters:ids.map(id=>({id,value}))})
    for(const id of ids)used.add(id)
  }
}

export const canPickRarity=sheet=>!!sheet&&!sheet.unique&&!sheet.bulk&&!sheet.gem&&
  (sheet.rare||['底材','普通','一般','中','魔法','稀有'].includes(sheet.kind))

export function setFracture(query,mode){
  if(!mode)return
  if(!['true','false'].includes(mode))throw Error('請確認破裂狀態。')
  if(mode==='false'&&query.stats.some(g=>!g.disabled&&g.type!=='not'&&
    g.filters.some(f=>!f.disabled&&f.id.startsWith('fractured.'))&&
    (g.type==='and'||g.filters.filter(f=>!f.disabled).every(f=>f.id.startsWith('fractured.')))))
    throw Error('已選「沒有破裂」，請取消或停用破裂詞綴。')
  const misc=query.filters.misc_filters??={filters:{}}
  misc.filters.fractured_item={option:mode}
}
export function plan(sheet,league,options={}){
  if(!sheet)throw Error('請先貼上物品。')
  const game=sheet.game
  const {currency='',listed='',status='',corrupted,mods=[]}=options
  const coins=pairCoins[currency]
  if(listed&&!ages.some(a=>a[0]===listed))throw Error('請確認上架時間。')
  const simple=request({...sheet,unique:sheet.unique&&!!sheet.name},game,league,{...options,
    status:status||'available',currency:coins?'':currency,mods:sheet.simple?mods:[]})
  if(sheet.bulk){
    if(currency==='multi'){
      const payment=game===2?['divine','exalted','chaos']:['divine','chaos']
      if(game===2&&options.board&&!sheet.global)payment.push('chance')
      simple.body.query.have=payment.filter(c=>c!==sheet.tag)
      simple.url=simple.url.split('?')[0]+'?q='+encodeURIComponent(JSON.stringify({exchange:simple.body.query}))
    }
    return inMarket(simple,sheet.global)
  }
  let body=simple.body
  if(!sheet.simple){
    for(const s of allRows(sheet))if(!s.disabled&&s.roll)normalizeRange(s.roll.min,s.roll.max)
    body=sheet.mod.createTradeRequest(sheet.preset,sheet.item)
    if(mods.length)body.query.stats[0].filters.push(...mods.map(m=>({id:m.id,value:normalizeRange(m.min,m.max)})))
  }
  const q=body.query
  const trade=marketStats.get(sheet),atlas=trade?.atlas
  if(sheet.unique&&atlas&&!sheet.simple)includeHiddenZero(q,allRows(sheet))
  if(atlas){
    const ids=[...mods.map(m=>m.id),...(options.custom||[]).filter(s=>!s.disabled).flatMap(s=>s.tradeId)]
    if(ids.some(id=>!Object.hasOwn(atlas.entries,id)))throw Error('詞綴未對應台服交易代碼，請重新選擇。')
  }
  addCustomFilters(q,options.custom||[])
  if(atlas?.notes&&q.stats?.some(g=>!g.disabled&&g.filters?.some(f=>!f.disabled&&atlas.notes[f.id]?.review)))
    throw Error('詞綴資料未完整，僅供查閱，請取消此條件。')
  const set=(group,key,val)=>{
    const entry=q.filters[group]
    if(val==null){
      if(entry){delete entry.filters[key];if(!Object.keys(entry.filters).length)delete q.filters[group]}
    }else (q.filters[group]??={filters:{}}).filters[key]=val
  }
  if(canPickRarity(sheet)&&['normal','magic','rare','any'].includes(options.rarity))
    set('type_filters','rarity',options.rarity==='any'?null:{option:options.rarity})
  if(!sheet.gem)setFracture(q,options.fracture)
  if(status)q.status={option:status}
  if(listed)set('trade_filters','indexed',{option:listed})
  if(currency==='all'||coins)set('trade_filters','price',null)
  else if(currency)set('trade_filters','price',{option:currency})
  if(corrupted!==undefined)set('misc_filters','corrupted',corrupted===''?null:{option:corrupted})
  if(options.ilvl!==undefined)set(game===2?'type_filters':'misc_filters','ilvl',options.ilvl?normalizeRange(options.ilvl):null)
  if(options.level!==undefined)set('misc_filters','gem_level',options.level?normalizeRange(options.level):null)
  if(sheet.originalQuality!==undefined&&options.quality!=null&&options.quality!==''&&!/^\d{1,3}$/.test(String(options.quality)))
    throw Error('請檢查篩選數值。')
  if(options.quality!==undefined)set(game===2?'type_filters':'misc_filters','quality',options.quality==null||options.quality===''?null:normalizeRange(options.quality))
  const precision=applyPrecision(sheet,options,q,set)
  // 機制、選項或鑑金條件可能在解析後改變。以最終送出的完整 ID 再核對市場。
  if(trade?.validStat){
    for(const group of q.stats||[])for(const filter of group.filters||[]){
      if(!group.disabled&&!filter.disabled&&!trade.validStat(filter.id))
        throw Error('詞綴未對應'+(trade.international?'國際服':'台服')+'交易代碼，請重新選擇。')
    }
  }
  if(sheet.candidate) {
    q.name=sheet.name
    q.type=sheet.base
    set('misc_filters','identified',{option:'false'})
  }
  if(!q.name&&!q.type&&!q.filters?.type_filters?.filters?.category)throw Error('無法確認底材或類別，請切換比對方式。')
  const url=simple.url.split('?')[0]+'?q='+encodeURIComponent(JSON.stringify(body))
  return inMarket({...simple,body,url,coins,...precision},sheet.global,sheet.ref||sheet.item?.info.refName)
}
export function formatQueryBody(query){
  const body=JSON.parse(JSON.stringify(query.body))
  // 相同查詢條件，隱藏未勾選的列，避免網頁連結挾帶無用的數值。
  if(query.op==='search')for(const group of body.query.stats||[]){
    if(Array.isArray(group.filters))group.filters=group.filters.filter(f=>!f.disabled)
  }
  return body
}
export function publicLink(query){
  if(query.realm==='intl')return globalLink(query,formatQueryBody(query))
  if(query.op==='exchange')return query.url
  return query.url.split('?')[0]+'?q='+encodeURIComponent(JSON.stringify(formatQueryBody(query)))
}
