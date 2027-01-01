// 僅在 finderIndex 中核實名稱與底材。搜尋範圍、稀有度篩選由使用端決定。
const key=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').replace(/’/g,"'").toLowerCase():''
const kinds=new Set(['底材','普通','一般','中','魔法','稀有'])
const single=rows=>rows.length===1?rows[0]:null

export function canSocket(target,game){
  const code=target?.slot?.code
  return game===2&&typeof code==='string'&&
    (code.startsWith('weapon.')||code.startsWith('armour.')&&code!=='armour.quiver')
}

// 傳奇 target.ref 是傳奇英名。底材英名另取自同槽的 base 列，不能拿傳奇英名代替。
// 一代「術士長靴」同時對應 Sorcerer Boots 和 Warlock Boots，需按傳奇限定底材。
function uniqueBase(index,global,target,value){
  if(key(target.base)===value)return true
  const refs=global?.bases?.[target.ref]
  const translations=global?.names?.[target.base]
  if(Array.isArray(refs)&&Array.isArray(translations))
    return translations.some(name=>key(name)===value&&refs.includes(name))
  return index.targets.some(t=>t.kind==='base'&&t.slot===target.slot&&t.base===target.base&&key(t.ref)===value)
}

export function equipmentTarget(index,sheet){
  if(![1,2].includes(index?.game)||index.game!==sheet?.game||!Array.isArray(index.targets)||
     sheet.unid||sheet.item?.isUnidentified||sheet.known===false||sheet.gem||sheet.bulk||
     sheet.tablet||sheet.waystone||sheet.map||sheet.currency)return null

  const {item,unique,global}=sheet
  const info=item?.info
  if(sheet.kind&&(unique?sheet.kind!=='傳奇':!kinds.has(sheet.kind)))return null
  if(item?.rarity&&(unique?item.rarity!=='Unique':!['Normal','Magic','Rare'].includes(item.rarity)))return null
  if(info?.namespace&&info.namespace!==(unique?'UNIQUE':'ITEM'))return null
  const base=key(sheet.base),name=key(sheet.name),ref=key(sheet.ref||info?.refName)
  if(item?.baseType&&base!==key(item.baseType))return null
  if(unique&&item?.name&&name!==key(item.name))return null
  const sameSlot=t=>!item?.category||t.slot.type===item.category

  if(!unique){
    // 稀有名可自由組合，只看底材。英文簡名經 analyze 轉為繁中後，以 ref 排除撞名。
    if(!base||sheet.simple&&!ref&&global?.names?.[sheet.base]?.length>1)return null
    const requireRef=sheet.ref||global||!/\p{Script=Han}/u.test(base)
    return single(index.targets.filter(t=>t.kind==='base'&&sameSlot(t)&&
      (base===key(t.base)||base===key(t.ref))&&(!requireRef||!ref||ref===key(t.ref))))
  }

  if(!name||name==='未完成'||name==='incomplete')return null
  const matches=index.targets.filter(t=>t.kind==='unique'&&sameSlot(t)&&
    (name===key(t.name)||name===key(t.ref))&&(!ref||ref===key(t.ref)))
  const exact=matches.filter(t=>t.base)
  if(base){
    // 已提供底材時，不得退回跨底材查詢或同部位。完整英文名牌亦須與解析器一致。
    const original=key(info?.unique?.base)
    if(original&&original!==base&&!/\p{Script=Han}/u.test(base))return null
    return single(exact.filter(t=>uniqueBase(index,global,t,base)))
  }
  if(!sheet.simple)return null
  if(exact.length===1)return exact[0]
  // 只有簡名且所有款式同名、同槽時，finder 才會建立專用的「不限底材」傳奇目標。
  // 例如巨光譜可查全色。跨類別的死亡之聲缺少底材時不猜。
  return single(matches.filter(t=>!t.base&&exact.length>1&&
    exact.every(x=>x.slot===t.slot&&x.ref===t.ref&&x.name===t.name)))
}
