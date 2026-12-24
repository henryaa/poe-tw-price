export const leagues = {
  2:['瓦爾克拉斯征服者','專家模式 瓦爾克拉斯征服者','標準模式','專家模式'],
  1:['巫影密會','巫影密會（專家）','巫影密會. 殘暴','巫影密會. 殘暴（專家）','標準模式','專家模式','殘暴','殘暴（專家）']
}
export const money = {divine:'神聖石',exalted:'崇高石',chaos:'混沌石',mirror:'卡蘭德的魔鏡',alch:'點金石',regal:'富豪石',fusing:'鏈結石',vaal:'瓦爾寶珠'}
export const examples = {
  傳奇: game => '物品種類: 腰帶\n稀有度: 傳奇\n獵首\n'+(game===2?'重革腰帶':'皮革腰帶')+'\n--------\n物品等級: 82',
  稀有: () => '物品種類: 戒指\n稀有度: 稀有\n暮色 指環\n藍玉戒指\n--------\n物品等級: 82\n--------\n+24% 冰冷抗性 (implicit)\n--------\n+85 最大生命\n+32% 火焰抗性\n+27 敏捷',
  通貨: () => '物品種類: 可堆疊通貨\n稀有度: 通貨\n神聖石\n--------\n堆疊數量: 3/10'
}
const normalize = s => s.replace(/[＋]/g,'+').replace(/[％]/g,'%').replace(/\s|\+/g,'').replace(/([#\d])點(?=力量|敏捷|智慧)/g,'$1')
const modKind = /(?:\s*[(（](implicit|固定|固定詞綴|附魔|已工藝|工藝|已破裂|破裂|符文|已褻瀆|褻瀆|crafted|fractured|enchant|rune|desecrated)[)）])$/i
const kinds = {固定:'implicit',固定詞綴:'implicit',附魔:'enchant',已工藝:'crafted',工藝:'crafted',破裂:'fractured',已破裂:'fractured',符文:'rune',已褻瀆:'desecrated',褻瀆:'desecrated'}
export function catalog(data) {
  const stats = new Map(), names = new Map(Object.entries(data.items))
  for (const [s, ids] of Object.entries(data.stats)) {
    const k=normalize(s)
    if(!stats.has(k)) stats.set(k,new Set())
    for(const id of ids) stats.get(k).add(id)
  }
  const bases = [...names.keys()].filter(n=>names.get(n)[0]==='底材').sort((a,b)=>b.length-a.length)
  const currencies=new Map()
  for(const [name,[kind,id]] of names)if(kind==='交換')currencies.set(id,name)
  return {stats,names,bases,currencies,trade:{labels:data.stats,extra:data.tradeExtra||[],equivalents:data.tradeEquivalents||[],season:data.season}}
}

function modifier(raw,source,db) {
  const label=raw.replace(/[(（][+-]?[\d.]+(?:\s*[-–~至]\s*[+-]?[\d.]+)?[)）]/g,'').trim()
  const match=label.match(modKind)
  const suffix=match?.[1].toLowerCase()
  const kind=kinds[suffix]||suffix||source
  const text=label.replace(modKind,'').trim()
  const numbers=[]
  const format=normalize(text).replace(/-?\d+(?:\.\d+)?/g,n=>{numbers.push(Number(n));return '#'})
  const ids=[...(db.stats.get(format)||[])].filter(id=>id.startsWith(kind+'.'))
  if(ids.length!==1) return null
  const val=numbers.length===1?numbers[0]:null
  return {id:ids[0],text,kind,value:val}
}

export function clean(s) {
  return s.replace(/<<[^>]*>>/g,'').replace(/\[([^\]|]+)\|([^\]]+)\]/g,'$2').replace(/\[([^\]]+)\]/g,'$1').trim()
}
export function parseItem(raw,db) {
  if (!raw.trim()) return null
  if(raw.length>16000) throw Error('物品文字過長，請一次貼上一件。')
  const lines=raw.split(/\r?\n/).map(clean).filter(Boolean)
  const header=lines.findIndex(s=>/^稀有度\s*[:：]/.test(s))
  if(header<0 && lines.length!==1) throw Error('找不到稀有度，請重新複製完整物品或只輸入名稱。')
  const rarity=header<0?'':lines[header].split(/[:：]/)[1].trim()
  const end=lines.findIndex(s=>/^-{4,}/.test(s))
  const title=lines.slice(header+1,end<0?undefined:end)
  if(!title.length || title.length>2 || lines.filter(s=>/^稀有度\s*[:：]/.test(s)).length>1) throw Error('請貼上一件完整物品，或輸入正確名稱。')
  const unid=lines.some(s=>/^未鑑定/.test(s))
  const name=title[0], last=title.at(-1).replace(/^(精良的|卓越|追憶之)\s+/,'')
  const unique=/傳奇/.test(rarity)||(!rarity&&db.names.get(name)?.[0]==='傳奇')
  let base=last
  if(unique&&!unid&&title.length===1) base=db.names.get(name)?.[1]||''
  if(rarity==='魔法'&&!db.names.has(base)) base=db.bases.find(n=>last.includes(n))||last
  const meta=db.names.get(unique&&!unid?name:base)
  if(!meta && header<0) throw Error('字典找不到這個名稱，可選下方建議或貼上遊戲物品全文。')
  if(!meta && (rarity==='魔法'|| !/^[\p{Script=Han}A-Za-z0-9 ·‧・「」()（）：\-]{1,60}$/u.test(base))) throw Error('無法確認底材，請改為輸入底材全名。')
  if(/任務/.test(rarity)) throw Error('任務物品無法查價。')
  const bulk=meta?.[0]==='交換' && !unique && !['稀有','魔法'].includes(rarity)
  const gem=rarity==='寶石'||meta?.[0]==='寶石'
  const num=re=>Number(lines.map(s=>s.match(re)).find(Boolean)?.[1])||0
  const lvl=num(/^物品等級\s*[:：]\s*(\d+)/)
  const stack=Number(lines.find(s=>/^堆疊數量\s*[:：]/.test(s))?.match(/[:：]\s*([\d,]+)/)?.[1].replaceAll(',',''))||1
  const corrupted=lines.some(s=>/^(已汙染|已污染|已腐化)$/.test(s))
  const mods=[], unmatched=[]
  let source='explicit'
  for(const s of lines.slice(end>=0?end+1:lines.length)){
    if(/^----/.test(s)){source='explicit';continue}
    if(s.startsWith('{')){
      source=/固定詞綴|汙染附魔/.test(s)?'implicit':/破裂/.test(s)?'fractured':/褻瀆/.test(s)?'desecrated':/工藝/.test(s)?'crafted':/符文/.test(s)?'rune':/附魔/.test(s)?'enchant':'explicit'
      continue
    }
    if(/[：:]/.test(s)||bulk||gem||/^(備註|需求|未鑑定|已汙染|已污染)/.test(s)) continue
    const m=modifier(s,source,db)
    if(m && !mods.some(x=>x.id===m.id)) mods.push(m)
    else if(!m && /\d/.test(s) && s.length<=95) unmatched.push(s)
  }
  const kind=unique?'傳奇':bulk?'交換':gem?'寶石':rarity||meta?.[0]||'物品'
  return {name,base,kind,unique,unid,gem,bulk,tag:bulk?meta[1]:null,stack,lvl,corrupted,
    level:gem?num(/^等級\s*[:：]\s*(\d+)/):0,quality:num(/^品質\s*[:：]\s*\+?(\d+)/),
    mods,unmatched,known:!!meta,rare:['稀有','魔法','普通','中','一般'].includes(kind)}
}

function range(min,max) {
  const value={}
  for(const [key,n] of Object.entries({min,max})){
    if(n===''||n==null) continue
    if(!Number.isFinite(Number(n))||Math.abs(Number(n))>9999999) throw Error('請檢查篩選數值。')
    value[key]=Number(n)
  }
  if(value.max<value.min) throw Error('上限必須大於或等於下限。')
  return value
}
export function request(item,game,league,options={}) {
  if(!item) throw Error('請先貼上物品。')
  if(![1,2].includes(game)||!league?.trim()||league.length>60||/[/\\?#\x00-\x1f]/.test(league)||/^\.+$/.test(league)) throw Error('請確認聯盟名稱。')
  const {currency='',status='available',mods=[],level,quality,ilvl,corrupted}=options
  const op=item.bulk?'exchange':'search'
  const path='https://pathofexile.tw/trade'+(game===2?'2':'')+'/'+op+(game===2?'/poe2/':'/')+encodeURIComponent(league.trim())
  if(item.bulk){
    const pay=currency||[game===2?'exalted':'chaos','divine'].find(c=>c!==item.tag)
    if(pay===item.tag) throw Error('請改選另一種計價通貨。')
    const query={status:{option:status==='any'?'any':'online'},have:[pay],want:[item.tag]}
    return {game,league,op,body:{engine:'new',query,sort:{have:'asc'}},url:path+'?q='+encodeURIComponent(JSON.stringify({exchange:query}))}
  }
  const filters={}
  const put=(group,key,value)=>{(filters[group]??={filters:{}}).filters[key]=value}
  if(item.rare||item.unid) put('type_filters','rarity',{option:item.unique?'unique':'nonunique'})
  if(currency) put('trade_filters','price',{option:currency})
  if(corrupted==='true'||corrupted==='false') put('misc_filters','corrupted',{option:corrupted})
  if(item.unid) put('misc_filters','identified',{option:'false'})
  if(ilvl) put(game===2?'type_filters':'misc_filters','ilvl',range(ilvl))
  if(quality||quality===0) put(game===2?'type_filters':'misc_filters','quality',range(quality))
  if(level) put('misc_filters','gem_level',range(level))
  if(mods.length>12) throw Error('一次最多選 12 條詞綴。')
  const stats=mods.map(m=>({id:m.id,value:range(m.min,m.max)}))
  const query={status:{option:status},stats:[{type:'and',filters:stats}],filters}
  if(item.unique&&!item.unid) query.name=item.name
  if(item.base) query.type=item.base
  return {game,league,op,body:{query,sort:{price:'asc'}},url:path+'?q='+encodeURIComponent(JSON.stringify({query,sort:{price:'asc'}}))}
}

// 同一通貨、同一賣家只保留最低單價。不同通貨不混算。
export function summarize(rows) {
  const groups=new Map()
  for(const row of rows) {
    if(!(row.amount>0&&row.units>0&&row.currency)) continue
    const price=row.amount/row.units
    if(!Number.isFinite(price)) continue
    if(!groups.has(row.currency)) groups.set(row.currency,new Map())
    const sellers=groups.get(row.currency)
    const key=row.seller??Symbol()
    if(!sellers.has(key)||sellers.get(key).price>price) sellers.set(key,{...row,price})
  }
  return [...groups].map(([currency,sellers])=>{
    const listings=[...sellers.values()].sort((a,b)=>a.price-b.price)
    const n=listings.length
    return {currency,listings,min:listings[0].price,median:(listings[(n-1)>>1].price+listings[n>>1].price)/2}
  }).sort((a,b)=>b.listings.length-a.listings.length)
}
