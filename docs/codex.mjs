const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s'’·．]/g,'')
export function searchDrops(data,{query='',group='',category='',mode=''}={}){
  const groups=new Map(data.groups.map(g=>[g.key,g]))
  const key=norm(query).replace('蒼白王諭','蒼白君主的號令')
  return data.items.filter(i=>{
    if(group&&i.group!==group||category&&category!==i.category)return false
    if(mode==='numeric'?i.rate==null:mode&&i.mode!==mode)return false
    const g=groups.get(i.group)
    return !key||[i.en,i.tw,i.base,i.baseEn,i.source,i.sourceEn,g?.tw,g?.en].some(t=>norm(t).includes(key))
  })
}
export function findAffinity(rows,id,text=''){
  const key=norm(text)
  return rows.find(a=>a.id===id)||rows.find(a=>key.includes(norm(a.name))||key.includes(norm(a.alias)))
}
export const types=['physical','fire','cold','lightning','chaos']
export const scopes=['all','elemental',...types]
export const kinds=['increased','reduced','more','less']
export function damage(base,type,conditions,modifiers){
  if(!Number.isFinite(base)||base<0||!types.includes(type))return null
  const tags=new Set(conditions)
  let increased=0,more=1
  const rows=modifiers.map(([scope,requires,kind,value])=>{
    const matches=scope==='all'||type===scope||scope==='elemental'&&['fire','cold','lightning'].includes(type)
    const missing=requires.filter(t=>!tags.has(t))
    const valid=kinds.includes(kind)&&Number.isFinite(value)&&value>=0&&(kind!=='less'||value<=100)
    const active=matches&&!missing.length&&valid
    if(active){
      if(kind==='increased')increased+=value
      if(kind==='reduced')increased-=value
      if(kind==='more')more*=1+value/100
      if(kind==='less')more*=1-value/100
    }
    return {matches,missing,valid,active}
  })
  const multiplier=Math.max(0,1+increased/100)*more
  if(!Number.isFinite(base*multiplier)||rows.some(row=>!row.valid))return null
  return {increased,more,multiplier,total:base*multiplier,rows}
}
// 只讀取當前配置，可覆寫的節點須另行核對。武器組專屬節點以使用中的組別為準。
export function selectedTalents(data,profile,spec){
  if(!profile||profile.tree!==data.meta.tree||spec?.localName!=='Spec')return null
  const skip=new Set()
  for(const name of ['VariantOverride','Override']){
    for(const el of spec.getElementsByTagName(name))skip.add(el.getAttribute('nodeId'))
  }
  for(const set of ['I','II']){
    if(set===profile.weapon)continue
    for(const el of spec.getElementsByTagName('WeaponSet'+set.length)){
      for(const id of (el.getAttribute('nodes')||'').split(','))skip.add(id.trim())
    }
  }
  return [...new Set(profile.nodes.map(String))].filter(id=>!skip.has(id)&&Object.hasOwn(data.talents,id))
}
