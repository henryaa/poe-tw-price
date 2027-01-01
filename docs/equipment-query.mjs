import {request} from './core.mjs'
import {globalLink} from './realm.mjs'
import {setFracture} from './analysis.mjs'

const option=value=>value?.option??value

// 相同目標沿用引擎的識別資料，切換目標時不能把舊 discriminator 帶過去。
function target(old,next){
  if(old?.option&&old.option===option(next))return typeof next==='string'?old:{...old,...next}
  return next
}

function mergeStats(groups,extra){
  // 引擎可能在不同組重用同一代碼。原組一律保留，只檢查新增的有效條件。
  const used=new Set()
  for(const group of groups)if(!group.disabled){
    for(const stat of group.filters||[])if(!stat.disabled)used.add(stat.id)
  }
  const required=groups.find(g=>g.type==='and'&&!g.disabled&&!g.value)
  for(const group of extra){
    if(!group.disabled)for(const stat of group.filters){
      if(stat.disabled)continue
      if(used.has(stat.id))throw Error('詞綴條件重複（'+stat.id+'），請取消其中一項再查詢。')
      used.add(stat.id)
    }
    // 多 ID 的 count、選項和排除組都必須維持原本的邏輯。
    if(group.type==='and'&&!group.disabled&&!group.value){
      if(required){required.filters.push(...group.filters);continue}
      if(!group.filters.length&&groups.length)continue
    }
    groups.push(group)
  }
}

function checkMarket(original,search){
  if(original?.op!=='search'||search?.op!=='search'||!original.body?.query||!search.body?.query)
    throw Error('請先選擇要查價的裝備與搜尋目標。')
  if(original.game!==search.game||original.league!==search.league||(original.realm??'tw')!==(search.realm??'tw'))
    throw Error('裝備和搜尋條件的遊戲版本、市場或聯盟不同，請重新選擇。')
}

function mergePart(original,search){
  checkMarket(original,search)
  const job=structuredClone(original)
  const q=job.body.query,manual=structuredClone(search.body.query)
  const filters=q.filters??={}
  const type=filters.type_filters?.filters
  const category=manual.filters?.type_filters?.filters?.category
  if(!manual.name&&!manual.type&&!category)throw Error('請選擇裝備部位、底材或傳奇名稱。')
  for(const key of ['name','type']){
    if(manual[key])q[key]=target(q[key],manual[key])
    else delete q[key]
  }
  if(type&&!category){
    delete type.category
    if(!Object.keys(type).length)delete filters.type_filters
  }
  for(const [group,entry] of Object.entries(manual.filters||{})){
    for(const [key,value] of Object.entries(entry.filters)){
      if(group==='trade_filters'&&key==='price'){
        // Finder 未指定計價時保留原單幣或雙幣，本機雙幣篩選不可遮掉新指定的幣別。
        const currency=value.option&&!['any','all','priced','unpriced'].includes(value.option)
        if(!currency&&value.max==null)continue
        delete job.coins
      }
      const dest=(filters[group]??={filters:{}}).filters
      dest[key]=group==='type_filters'&&key==='category'?target(dest[key],value):value
    }
  }
  mergeStats(q.stats??=[],manual.stats||[])
  // 沿用原查價的互斥檢查，避免重寫引擎既有的篩選資料。
  if(filters.misc_filters?.filters?.fractured_item?.option==='false')setFracture({stats:q.stats,filters:{}},'false')
  if(job.realm==='intl')job.url=globalLink(job)
  else{
    const path=request({},job.game,job.league).url.split('?')[0]
    job.url=path+'?q='+encodeURIComponent(JSON.stringify(job.body))
  }
  return job
}

// original 來自 plan，search 來自 Finder.query，兩者均已完成市場名稱轉換。
export function equipmentQuery(original,search){
  if(!search?.parts)return mergePart(original,search)
  checkMarket(original,search)
  if(!Array.isArray(search.parts)||!search.parts.length)throw Error('請選擇要搜尋的底材。')
  const parts=search.parts.map(part=>mergePart(original,part))
  return {...parts[0],parts}
}
