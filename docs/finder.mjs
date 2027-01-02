import {request,money} from './core.mjs'
import {setFracture,addCustomFilters,ages,normalizeRange} from './analysis.mjs'
import {affixIndex} from './affixes.mjs'
import {watchCoins} from './watch.mjs'

export const rarities=[['','不限稀有度'],['rare','稀有'],['nonunique','非傳奇'],['unique','傳奇'],['magic','魔法'],['normal','普通']]
export const listings=game=>[['available','即時或在線'],['securable',game===2?'僅限即時':'僅限商人'],['online','在線'],['any','含離線']]
export const coinChoices=game=>[['','不限通貨'],...[...new Set([game===1?'chaos':'divine',...watchCoins])].map(key=>[key,money[key]])]
export const corruptions=[['','不限汙染'],['false','未汙染'],['true','已汙染']]
export const identificationStates=[['','不限'],['true','已鑑定'],['false','未鑑定']]
const aliases={
 'armour.boots':'靴子 靴 鞋 護腿','armour.helmet':'頭盔 頭部 頭冠 帽子','armour.chest':'胸甲 衣服 身體 盔甲',
 'armour.gloves':'手部 護手 護腕','accessory.amulet':'護身符 項鍊 頸鍊 項鏈','accessory.ring':'戒子 指環',
 'armour.buckler':'小盾 圓盾','armour.focus':'法器 聚能器','weapon.crossbow':'弩 弩弓 十字弩',
 'weapon.spear':'長槍 矛','weapon.warstaff':'戰杖 細杖','weapon.twomace':'雙手槌 雙手鎚','weapon.onemace':'單手槌 單手鎚'
}
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[’'\s·・\-]/g,'')

export function finderIndex(game,data,trade){
  if(![1,2].includes(game)||!data[game]?.length)throw Error('無法載入裝備資料。')
  const slots=new Map(),targets=[],names=new Map()
  function add(slot,kind,name,base,ref){
    const tags=kind==='category'?[slot.label,slot.type,...(aliases[slot.code]||'').split(' ')]:[name||base,ref]
    const entry={slot,kind,name,base,ref,tags:tags.filter(Boolean).map(norm),id:targets.length}
    entry.words=[name,base,ref,slot.label,slot.type,aliases[slot.code]||''].map(norm)
    targets.push(entry)
    return entry
  }
  for(const [code,label,type,rows] of data[game]){
    const slot={code,label,type}
    slots.set(code,slot)
    slot.target=add(slot,'category','','','')
    for(const [base,name,ref] of rows){
      const entry=add(slot,name?'unique':'base',name,base,ref)
      if(!name)continue
      if(!names.has(name))names.set(name,[])
      names.get(name).push(entry)
    }
  }
  // 同名不同底材時，可明確選擇全名搜尋或鎖定其中一種底材。
  for(const [name,rows] of names){
    if(rows.length<2||!rows.every(r=>r.slot===rows[0].slot))continue
    add(rows[0].slot,'unique',name,'',rows[0].ref)
  }
  return {game,slots,targets,stats:affixIndex(trade)}
}

export function findTargets(index,input,code=''){
  const words=input.trim().split(/[\s,，]+/).map(norm).filter(Boolean)
  if(!words.length)return []
  const whole=words.join(''),buckets=[[],[],[],[],[]]
  for(const entry of index.targets){
    if(code&&entry.slot.code!==code)continue
    const exact=entry.tags.includes(whole)
    if(!exact&&!words.every(w=>entry.words.some(s=>s.includes(w))))continue
    const score=exact?entry.kind==='category'||!entry.base?0:1:entry.kind==='category'?2:
      entry.tags.some(t=>t.startsWith(whole))?3:4
    buckets[score].push(entry)
  }
  return buckets.flat()
}

export function targetName(target){
  return target.name||target.base||target.slot.label
}

// 交易站的裝備數值使用獨立欄位。例如總護盾不是「增加能量護盾」這條詞綴。
export function fields(game,code){
  const out=new Map()
  const add=(group,key,label,aliases='',max=9999999,integer=false)=>{
    const id='property.'+key
    out.set(id,{id,ids:[id],kind:'property',label,numeric:true,terms:[norm(label),...aliases.split(' ').filter(Boolean).map(norm)],group,key,max,integer})
  }
  const armour=game===2?'equipment_filters':'armour_filters',weapon=game===2?'equipment_filters':'weapon_filters'
  const defensive=code.startsWith('armour.')&&code!=='armour.quiver'
  const offensive=code.startsWith('weapon.')
  if(defensive){
    add(armour,'es','能量護盾','ES 護盾 總護盾 能盾',9999999,true)
    add(armour,'ar','護甲值','護甲 防禦',9999999,true)
    add(armour,'ev','閃避值','閃避',9999999,true)
    if(['armour.shield','armour.buckler'].includes(code))add(armour,'block','格擋率（%）','格擋',100)
    if(game===1)add(armour,'ward','保護','Ward',9999999,true)
  }
  if(offensive){
    add(weapon,'dps','總 DPS','DPS 每秒傷害')
    add(weapon,'pdps','物理 DPS','物理秒傷 PDPS')
    add(weapon,'edps','元素 DPS','元素秒傷 EDPS')
    add(weapon,'aps','每秒攻擊次數','攻擊速度 APS')
    add(weapon,'crit','暴擊率（%）','暴擊率 暴擊',100)
    if(code==='weapon.crossbow')add(weapon,'reload_time','裝填時間','裝填')
  }
  if(game===2&&code==='weapon.sceptre')add(weapon,'spirit','精魂','Spirit',9999999,true)
  if(defensive||offensive){
    if(game===2)add(armour,'rune_sockets','符文插槽','插槽 洞數 符文 孔數',12,true)
    else add('socket_filters','links','連線數','連結 連線 六連',6,true)
  }
  const general=game===2?'type_filters':'misc_filters'
  add(general,'ilvl','物品等級','物等 等級 ilvl',100,true)
  add(general,'quality','品質（%）','品質',100,true)
  add('req_filters','lvl','需求等級','角色等級 穿戴等級 限等',100,true)
  return out
}

export function finderStats(index,target){
  const entries=fields(index.game,target.slot.code),base=index.stats
  const byId=new Map(base.byId)
  for(const [key,value] of entries)byId.set(key,value)
  return {atlas:base.atlas,byId,rows:[...entries.values(),...base.rows],kinds:['property',...base.kinds]}
}

const standard=[
  ['生命','pseudo.pseudo_total_life'],['總元素抗','pseudo.pseudo_total_elemental_resistance'],
  ['混抗','pseudo.pseudo_total_chaos_resistance'],['魔力','pseudo.pseudo_total_mana'],
  ['空前綴','pseudo.pseudo_number_of_empty_prefix_mods'],['空後綴','pseudo.pseudo_number_of_empty_suffix_mods']
]
export function quickStats(code,stats){
  const first=[]
  if(code==='armour.boots')first.push(['跑速','pseudo.pseudo_increased_movement_speed'])
  if(code==='weapon.sceptre')first.push(['精魂','property.spirit'])
  first.push(['能盾','property.es'],['護甲','property.ar'],['閃避','property.ev'],['格擋','property.block'],
    ['總 DPS','property.dps'],['物理 DPS','property.pdps'],['元素 DPS','property.edps'],['攻速','property.aps'],['暴擊率','property.crit'])
  if(code==='accessory.amulet')first.push(['精魂','explicit.stat_2704225257'])
  return [...first,...standard,['物等','property.ilvl'],['需求等級','property.lvl']].filter(([,id])=>stats.byId.has(id))
}

function checkOption(options,value,field){
  if(!options.some(([key])=>key===value))throw Error('請確認「'+field+'」的選擇。')
}
export function findQuery(index,league,target,options={}){
  if(!target||index.targets[target.id]!==target)throw Error('請先選擇裝備部位、底材或傳奇名稱。')
  const {game}=index
  const {currency='',budget='',listed='',corrupted='',identified='',unfractured=false,fracture='',status='available',rarity='',rows=[]}=options
  const {name,base,slot}=target
  checkOption(rarities,rarity,'稀有度')
  checkOption(listings(game),status,'掛單狀態')
  checkOption(coinChoices(game),currency,'計價通貨')
  checkOption(ages,listed,'上架時間')
  checkOption(corruptions,corrupted,'汙染狀態')
  checkOption(identificationStates,identified,'鑑定狀態')
  if(name&&rarity&&rarity!=='unique')throw Error('指定傳奇名稱時，稀有度需為傳奇。')
  const job=request({base,name,unique:!!name},game,league,{status,corrupted})
  job.finder=true
  const q=job.body.query
  const put=(group,key,value)=>((q.filters[group]??={filters:{}}).filters[key]=value)
  if(!base)put('type_filters','category',{option:slot.code})
  if(name||rarity)put('type_filters','rarity',{option:name?'unique':rarity})
  if(listed)put('trade_filters','indexed',{option:listed})
  if(identified)put('misc_filters','identified',{option:identified})
  const mode=unfractured?'false':fracture
  if(budget!==''){
    if(!currency)throw Error('設定預算時，請選擇計價通貨。')
    if(!Number.isFinite(Number(budget))||Number(budget)<0.000001||Number(budget)>1e9)throw Error('最高單價請填 0.000001 至 10 億，或留白不限。')
  }
  if(currency)put('trade_filters','price',budget===''?{option:currency}:{option:currency,max:Number(budget)})
  const allowed=fields(game,slot.code),used=new Set(),custom=[]
  for(const row of rows){
    if(row.disabled)continue
    const id=row.tradeId[0]
    if(used.has(id))throw Error('請移除重複條件。')
    used.add(id)
    const def=allowed.get(id)
    if(!def){
      const stat=index.stats.byId.get(id)
      if(!stat)throw Error('條件不適用於這件裝備，請重新選擇。')
      if(mode==='false'&&stat.kind==='fractured')throw Error('已勾選「沒有破裂」，請取消勾選或停用破裂詞綴。')
      custom.push({...row,tradeId:stat.ids,options:stat.options})
      continue
    }
    let range
    try{range=normalizeRange(row.roll.min,row.roll.max)}catch(e){throw Error('「'+def.label+'」'+e.message)}
    if(!Object.keys(range).length)throw Error('「'+def.label+'」請填下限或上限，不限時可取消勾選。')
    if(Object.values(range).some(n=>n<0||n>def.max||def.integer&&!Number.isInteger(n)))throw Error('「'+def.label+'」請填 0 到 '+def.max+' 的'+(def.integer?'整數':'數值')+'。')
    put(def.group,def.key,range)
  }
  addCustomFilters(q,custom)
  setFracture(q,mode)
  job.url=job.url.split('?')[0]+'?q='+encodeURIComponent(JSON.stringify(job.body))
  return job
}
