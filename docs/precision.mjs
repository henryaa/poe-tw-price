/** PoE 2 判讀只接受物品屬性的完整標籤。台服 /api/trade2/data/filters
 * 的 map_rare_monsters 是「怪物稀有度」，與增加稀有怪物數量的詞綴無關。 */
export const dimensions=[
  ['map_iir','物品稀有度',/^(?:換界石)?物品稀有度$|^Item Rarity$/i],
  ['map_packsize','怪物群大小',/^(?:換界石)?怪(?:物)?群(?:大小|規模)$|^(?:Monster )?Pack Size$/i],
  ['map_rare_monsters','怪物稀有度',/^怪物稀有度$|^Monster Rarity$/i],
  ['map_bonus','換界石掉落機率',/^換界石(?:掉落機率|掉落率|掉率)$|^Waystone Drop Chance$/i]
]
export const tiers=[['精確',100],['相近',85],['寬鬆',70]]
export const usesId='pseudo.pseudo_number_of_uses_remaining'
const simplify=text=>text.replace(/\[(?:[^[\]|]*\|)?([^[\]]+)\]/g,'$1').replace(/<<[^>]*>>/g,'')
  .replace(/(\d)\([+-]?\d+[-–][+-]?\d+\)/g,'$1').replace(/\s*\((?:augmented|implicit|enchant|crafted)\)\s*$/i,'').trim()

export function dimensionsOf(lines,strict=false){
  const values={}
  for(const line of lines){
    const s=simplify(line)
    const match=s.match(/^(.+?)(?:\s*[:：]\s*|\s+)([+-]?\d{1,4})\s*%$/)
    const label=match?.[1]??s.split(/[:：]/)[0].trim()
    const field=dimensions.find(([, ,pattern])=>pattern.test(label))?.[0]
    if(!field)continue
    if(!match||field in values&&values[field]!==Number(match[2])){
      if(strict)throw Error('換界石數值解析失敗，請重新複製完整物品。')
      values[field]=null
    }else values[field]=Number(match[2])
  }
  return values
}

export function waystoneSheet(text){
  const lines=text.split('\n').map(simplify)
  const split=lines.findIndex(s=>/^-{3,}$/.test(s))
  const head=lines.slice(0,split<0?5:split)
  const rarity=head.findIndex(s=>/^(?:稀有度|Rarity)\s*[:：]/i.test(s))
  if(rarity<0||/(?:傳奇|Unique)/i.test(head[rarity]))return
  const id=/(?:換界石|引路石|Waystone)\s*[(（]\s*(?:階級|Tier)\s*(\d+)\s*[)）]/i
  if(!head.some(s=>id.test(s)||/^(?:物品種類|Item Class)\s*[:：]\s*(?:換界石類?|引路石類?|Waystones?)$/i.test(s)))return
  const tierValues=lines.map(s=>s.match(id)?.[1]??s.match(/^(?:換界石階級|引路石階級|Waystone Tier)\s*[:：]\s*(\d+)$/i)?.[1])
    .filter(Boolean).map(Number)
  const tier=tierValues[0]
  if(!Number.isInteger(tier)||tier<1||tier>16||new Set(tierValues).size!==1)
    throw Error('換界石階級解析失敗，請重新複製完整物品。')
  const base=/^Rarity/i.test(head[rarity])?'Waystone (Tier '+tier+')':'換界石（階級 '+tier+'）'
  const values=dimensionsOf(lines,true)
  return {game:2,name:head[rarity+1]||base,base,kind:'換界石',known:true,rare:true,simple:true,bulk:false,stack:1,
    mods:[],unid:lines.some(s=>/^(?:未鑑定|Unidentified)$/i.test(s)),
    corrupted:lines.some(s=>/^(?:雙重\s*|Double )?(?:已?(?:[汙污]染|腐化)|Corrupted)$/i.test(s)),
    waystone:{tier,values}}
}

export function remainingUses(text){
  const uses=new Set()
  for(const raw of text.split(/\r?\n/)){
    const s=simplify(raw).replace(/\s*[（(](?:碑牌|固定詞綴|固定|implicit)[)）]$/i,'')
    const n=s.match(/^(?:剩餘(?:使用)?次數|Uses Remaining|Remaining Uses)\s*[:：]?\s*(\d{1,3})(?:\s*\/\s*\d+)?$/i)?.[1]
      ??s.match(/^剩餘\s*(\d{1,3})\s*次(?:使用次數|使用)?$/)?.[1]
      ??s.match(/^(\d{1,3})\s*(?:次剩餘使用次數|Uses? Remaining)$/i)?.[1]
    if(n!=null)uses.add(Number(n))
  }
  return uses.size===1?[...uses][0]:null
}

export function tabletCost(item,price){
  const text=[...(item.properties||[]),...(item.mods||[]).map(mod=>mod.text)].join('\n')
  const uses=remainingUses(text)
  return {uses,cost:uses>0&&Number.isFinite(price)&&price>0?price/uses:null}
}

export function annotateItem(sheet,text){
  if(!sheet||sheet.game!==2||sheet.bulk||sheet.gem||sheet.waystone)return
  const lines=text.split(/\r?\n/).map(simplify)
  if(/(?:碑牌| Tablet)$/i.test(sheet.base)||lines.some(s=>/^(?:物品種類|Item Class)\s*[:：]\s*(?:先驅碑牌|碑牌|(?:Precursor )?Tablets?)$/i.test(s))){
    sheet.tablet=true
    sheet.uses=remainingUses(text)
    // 這一條只由獨立欄位負責，避免預設條件與手填下限互相覆蓋。
    if(sheet.preset)sheet.preset.stats=sheet.preset.stats.filter(s=>!s.tradeId?.includes(usesId))
    for(const key of ['mods','supplement'])if(sheet[key])sheet[key]=sheet[key].filter(s=>s.id!==usesId)
    return
  }
  const label=lines.find(s=>/^(?:品質|Quality)(?:\s*[（(][^()（）]+[)）])?\s*[:：]/i.test(s))
  const gear=/^(?:Amulet|Belt|Ring|Boots|Gloves|Helmet|Body Armour|Shield|Buckler|Focus|Quiver|Bow|Crossbow|Spear|Wand|Staff|Quarterstaff|Sceptre|Talisman|Flail|Claw|Dagger|(?:One Handed |Two Handed )?(?:Axe|Mace|Sword))$/i
  const equipment=lines.some(s=>/^物品種類\s*[:：]\s*(?:弓|弩|頭部|頭盔|長靴|鞋子|手套|胸甲|身體護甲|盾牌|箭袋|戒指|項鍊|腰帶|長矛|法杖|權杖|長杖|戰杖|單手錘|雙手錘|護符|專注法器)$/.test(s))
  if((sheet.rare||sheet.unique)&&(label||equipment||gear.test(sheet.item?.category)||sheet.preset?.filters?.quality)){
    const value=label?.match(/[:：]\s*\+?(\d{1,3})\s*%/)?.[1]
    sheet.originalQuality=value==null?null:Number(value)
  }
}

export function minima({values},mode){
  if(!Number.isInteger(mode)||!tiers[mode])throw Error('請選擇換界石比對方式。')
  const rate=tiers[mode][1]
  const result={}
  for(const [id] of dimensions){
    const n=values[id]
    if(Number.isInteger(n))result[id]=Math.floor((n<0?n*(200-rate):n*rate)/100)
  }
  return result
}
export function applyPrecision(sheet,options,q,set){
  if(sheet.waystone){
    const {tier}=sheet.waystone
    const mode=options.stoneMode??0
    const limits=minima(sheet.waystone,mode)
    delete q.type
    set('type_filters','category',{option:'map.waystone'})
    set('map_filters','map_tier',{min:tier,max:tier})
    for(const [id,n] of Object.entries(limits))set('map_filters',id,{min:n})
    if(options.corrupted===undefined)set('misc_filters','corrupted',{option:String(sheet.corrupted)})
    return {stoneMode:mode}
  }
  if(sheet.tablet){
    const min=options.uses===undefined?sheet.uses:options.uses
    if(min==null||min==='')return
    if(!/^\d{1,3}$/.test(String(min)))throw Error('剩餘次數請填 0 至 999 的整數。')
    const groups=q.stats??=[]
    if(groups.some(g=>!g.disabled&&g.filters.some(f=>!f.disabled&&f.id===usesId)))throw Error('剩餘次數已設定，請取消重複條件。')
    groups.push({type:'and',filters:[{id:usesId,value:{min:Number(min)}}]})
  }
}

export function validPage(res){
  return Number.isSafeInteger(res.total)&&res.total>=0&&Number.isSafeInteger(res.sample)&&res.sample>=0&&
    Array.isArray(res.rows)&&(res.total>0?res.sample>0:res.rows.length===0&&res.sample===0&&!res.ticket)
}
export function nextStone(stone,mode,res){
  if(!stone||res.error||res.retry||res.partial||!validPage(res)||res.total!==0)return null
  const current=minima(stone,mode)
  for(let next=mode+1;next<tiers.length;next++){
    const lower=minima(stone,next)
    if(Object.keys(current).some(k=>lower[k]<current[k]))return next
  }
  return null
}
