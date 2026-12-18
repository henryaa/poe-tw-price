// 切換市場會重新載入頁面。每個頁面固定使用自己的聯盟、角色與追價紀錄。
export const realmKey='xingheng.market'
export const international=(()=>{
  try{return localStorage.getItem(realmKey)==='intl'}catch{return false}
})()
export const globalLeagues={
  1:['Coven','Hardcore Coven','Standard','Hardcore','Ruthless','Hardcore Ruthless'],
  2:['Conquerors of Wraeclast','HC Conquerors of Wraeclast','Standard','Hardcore']
}

let webUrl
export function languageData(engine,{names,stats,bases},db){
  db.trade.english=stats
  webUrl=engine.tradeWebUrl
  const lookup=new Map()
  for(const [zh,refs] of Object.entries(names)){
    if(!db.names.has(zh))continue
    for(const ref of refs){
      const key=ref.toLowerCase()
      if(!lookup.has(key))lookup.set(key,zh)
      else if(lookup.get(key)!==zh)lookup.set(key,null)
    }
  }
  return {engine,names,lookup,bases,stats}
}
export function englishName(value,data,refs=[]){
  if(!value||!/\p{Script=Han}/u.test(value))return value
  const matches=data.names[value]
  const exact=matches?.filter(n=>refs.includes(n))
  if(exact?.length===1)return exact[0]
  if(matches?.length!==1)throw Error('「'+value+'」無法唯一對應國際服名稱，請改貼英文物品或指定底材。')
  return matches[0]
}
export function globalLink(job,body=job.body){
  if(!webUrl)throw Error('國際服資料尚未載入，請稍後再試。')
  if(![1,2].includes(job.game)||!['search','exchange'].includes(job.op)||
    !job.league?.trim()||/^[.]+$|[/\\?#\x00-\x1f]/.test(job.league))throw Error('請確認國際服聯盟名稱。')
  return webUrl('intl','poe'+job.game,job.op,job.league,body)
}
export function inMarket(job,data,ref){
  if(!data)return job
  const q=job.body.query
  for(const field of ['name','type']){
    const name=q.name?.option||q.name
    const refs=field==='type'&&name?data.bases[name]||[]:[ref]
    if(typeof q[field]==='string')q[field]=englishName(q[field],data,refs)
    else if(q[field]?.option)q[field].option=englishName(q[field].option,data,refs)
  }
  job.realm='intl'
  job.url=globalLink(job)
  return job
}
