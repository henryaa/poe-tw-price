// 只列出已核對的台服交換代碼。首領來源與入場材料是兩種不同資料。
import {exchangeQuote} from './exchange.mjs'
import {request,summarize} from './core.mjs'
import {affixIndex,extraRow} from './affixes.mjs'
import {tierRanges,gradeGroups} from './tiers.mjs'

export const encounters=[
  ['sevira','瑟薇拉',['seviras-first-signet','seviras-second-signet','seviras-third-signet'],/巔峰首領「瑟薇拉」/],
  ['arbiter_divinity','神聖仲裁者',['origin-core'],/神聖仲裁者/],
  ['arbiter_ash','灰燼仲裁者',['ancient-crisis-fragment','faded-crisis-fragment','weathered-crisis-fragment'],/灰燼仲裁者/],
  ['trialmaster','試煉大師',['cowardly-fate','deadly-fate','victorious-fate'],/試煉大師/],
  ['xesht','裂痕之主 · 薛斯特',['breachstone'],/薛斯特/],
  ['bodach','博達赫',['call-of-the-shadows'],/博達赫/],
  ['kulemak','庫勒馬克',['kulemaks-invitation'],/庫勒馬克容器/],
  ['raven_trickster','幻像異界',['simulacrum'],/產出地： 幻象異界/]
]
export function encounter(data,key,db){
  const def=encounters.find(d=>d[0]===key)
  if(!def)return null
  const tickets=def[2].map(tag=>({tag,name:db.currencies.get(tag)||tag,qty:key==='bodach'?5:1}))
  const drops=data.items.filter(i=>i.group===key&&def[3].test(i.source)&&i.category==='unique')
  return {tickets,drops,name:def[1],key}
}
export function relatedKey(data,sheet,db){
  for(const [key,,tags] of encounters){
    if(sheet.bulk&&tags.includes(sheet.tag))return key
    if(sheet.unique&&encounter(data,key,db).drops.some(d=>d.matched&&d.tw===sheet.name&&(!sheet.base||d.base===sheet.base)))return key
  }
}
export function quoteJob(item,db,league,unit){
  if(item.tag){
    if(item.tag==='sep'||db.names.get(item.name)?.[1]!==item.tag||db.names.get(item.name)?.[0]!=='交換')return
    return request({bulk:true,tag:item.tag},2,league,{status:'online',currency:unit})
  }
  const meta=db.names.get(item.tw)
  if(!item.matched||meta?.[0]!=='傳奇'||!item.base||meta[1]&&meta[1]!==item.base)return
  return request({name:item.tw,base:item.base,unique:true},2,league,{status:'available'})
}
const positive=n=>Number.isFinite(n)&&n>0
export function unitRate(book,from,to,now=Date.now()){
  if(from===to)return 1
  function value(c){
    if(c==='exalted')return 1
    const q=exchangeQuote(book,c,now)
    if(q?.unit==='exalted')return q.price
    if(q?.unit==='divine'&&c!=='divine'){
      const d=exchangeQuote(book,'divine',now)
      if(d?.unit==='exalted')return q.price*d.price
    }
  }
  const factor=value(from)/value(to)
  return positive(factor)?factor:null
}
export function priced(book,tag,quantity,unit,now=Date.now()){
  const q=exchangeQuote(book,tag,now)
  if(!q||!positive(quantity))return
  const scale=unit?unitRate(book,q.unit,unit,now):1
  if(!scale)return
  return {amount:q.price*quantity*scale,unit:unit||q.unit,deal:q}
}
export function listingQuote(rows,unit,book=null){
  const valid=rows.filter(r=>r.seller!=null&&!(r.seller<0)&&r.units>0&&r.amount>0&&(r.stock==null||r.stock>0))
  const converted=[]
  let exchanged=false
  for(const r of valid){
    const scale=r.currency===unit?1:book&&['divine','exalted','chaos','chance'].includes(r.currency)?unitRate(book,r.currency,unit):null
    if(scale&&r.currency!==unit)exchanged=true
    if(scale)converted.push({...r,amount:r.amount*scale,currency:unit})
  }
  const g=summarize(converted)[0]
  return g?{count:g.listings.length,price:g.median,converted:exchanged}:null
}
// 機率為每場百分比。保底池內分布須由使用者確認每場抽取的條件。
export function earnings(tickets,drops,minutes,other=0){
  const missing=[]
  let cost=other,revenue=0,pool=0
  if(!Number.isFinite(other)||other<0||!positive(minutes))missing.push('時間或額外成本')
  for(const r of tickets){
    if(!(Number.isFinite(r.price)&&r.price>=0&&Number.isSafeInteger(r.qty)&&r.qty>0))missing.push(r.name)
    else cost+=r.price*r.qty
  }
  const active=drops.filter(i=>i.active)
  if(!active.length)missing.push('請選擇掉落')
  for(const r of active){
    if(r.pool&&Number.isFinite(r.rate))pool+=r.rate
    if(!Number.isFinite(r.rate)||r.rate<0||r.rate>100||!Number.isFinite(r.price)||r.price<0||!Number.isSafeInteger(r.qty)||r.qty<1)
      missing.push(r.name)
    else revenue+=r.rate/100*r.price*r.qty
  }
  if(pool>100.000001)missing.push('同一保底池機率合計超過 100%')
  if(missing.length)return {missing}
  const profit=revenue-cost
  return {missing,cost,revenue,profit,hourly:profit*60/minutes,breakEven:revenue-other}
}
export function craftSummary(sheet,gear,text,db){
  const base=sheet?.base,type=db?.bases?.[db?.byName?.get(base)||base]?.type
  const mods=sheet?.item?.newMods||[]
  const groups=gradeGroups(gear?.grades||[])
  const locked=!!sheet?.corrupted||/^(?:已?[汙污]染|已腐化|Corrupted|已聖化|已鏡像|鏡像|已複製|已分裂的鏡像|Mirrored|Sanctified)$/im.test(text)
  const cap=sheet?.kind==='魔法'?1:sheet?.kind==='稀有'?3:0
  const slots={prefix:0,suffix:0}
  const effects=mods.filter(m=>!['implicit','enchant','rune','added-rune','corrupted'].includes(m.info?.type))
  let exact=!!cap&&!!type&&!/Jewel|Flask|Charm|Fishing Rod/.test(type)&&!sheet.unid&&!sheet.limited&&
    !sheet.unmatched?.length&&!!effects.length&&!/(?:允許|額外|最多|上限|[+-]\s*\d+.*)(?:前綴|後綴)|(?:前綴|後綴).*(?:上限|[+-]\s*\d+)/.test(text)
  for(const mod of effects){
    const key=mod.info?.generation
    if(!Object.hasOwn(slots,key))exact=false
    else slots[key]++
  }
  if(locked)exact=false
  const headers=text.split(/\r?\n/).filter(l=>/^\s*\{[^}]*?(?:前綴|後綴|Prefix|Suffix)/i.test(l))
  if(headers.length!==effects.length||headers.filter(h=>/前綴|Prefix/i.test(h)).length!==slots.prefix||slots.prefix>cap||slots.suffix>cap)exact=false
  const states=['破裂','褻瀆','工藝'].filter((s,i)=>mods.some(m=>m.info?.type===['fractured','desecrated','crafted'][i])||text.includes('('+s+')'))
  return {cap,exact,states,groups,locked,free:exact?[cap-slots.prefix,cap-slots.suffix]:null}
}
export function craftOptions(db,trade,base,level){
  if(!Number.isInteger(level)||level<1||level>100)return []
  const ranges=tierRanges(db,trade,[base],level)
  if(!ranges)return []
  const options=[]
  for(const e of affixIndex(trade).rows){
    if(e.kind!=='explicit'||e.ambiguous||!e.numeric)continue
    const list=ranges(extraRow(e))
    if(!list)continue
    for(const kind of ['前綴','後綴']){
      const choice=list.find(t=>t.kind===kind)
      if(choice)options.push({entry:e,...choice})
    }
  }
  return options
}
