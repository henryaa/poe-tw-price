// 2026-12-27 台服 stats 中以「減少／更少」為正向數量的條件。
// 其他「減少」仍可能對應增加類的負數，不能一律取絕對值。
import {clean} from './core.mjs'
const reductions=new Set([
  644456512,986397080,2549889921,99927264,1570770415,2160282525,1874553720,474294393,
  3801067695,1478653032,1269971728,2423248184,785351631,3407849389,2712223935,
  3045154261,1633735772,2146799605,537850431,1274947822,1803659985,1176947534
].map(n=>'explicit.stat_'+n))

export function tuneRows(rows,tolerance){
  for(const row of rows){
    const r=row.roll
    if(!r||!Number.isFinite(r.value))continue
    if(r.isNegated&&row.tradeId?.length&&row.tradeId.every(id=>reductions.has(id)))
      r.tradeInvert=false
    if(tolerance!==0)continue
    // 保留單側的「至少／至多」以及手動欄位，不用容差進位覆蓋原值。
    const raw=row.sources?.length===1?row.sources[0].stat?.roll?.value:null
    if(Number.isFinite(raw)&&row.text?.split('#').length===3&&Math.abs(raw-r.value)<=1&&
      /#\s*至\s*#/.test(row.text)&&!r.isNegated)r.value=raw
    for(const edge of ['min','max']){
      if(r[edge]!=null)r[edge]=r.value
      if(r.default)r.default[edge]=r.value
    }
  }
}
const triples=[
  ['元素之章','explicit.stat_1555892157',/^可以被元素地面強化的疾風技能有[:：](\d+)%機率視為受到點燃地面強化、(\d+)%機率視為受到感電地面強化、(\d+)%機率視為受到冰緩地面強化$/],
  ['奧爾羅斯的決心','explicit.stat_555644318',/^當效果結束時，失去等同於當前符文保護的(\d+)%，以獲得等同於該數值(\d+)%的守護，持續(\d+)秒$/]
]
export function repairTriple(sheet,text,rows,allowed){
  if(!sheet.unique||sheet.unid)return
  const spec=triples.find(([name])=>sheet.name===name)
  if(!spec||!allowed?.[spec[1]])return
  const [,id,pattern]=spec
  const lines=text.split(/\r?\n/).map(clean)
  for(let i=0;i<lines.length;i++){
    const block=lines.slice(i,i+(id.endsWith('1555892157')?4:2))
    const match=block.join('').replace(/\s/g,'').replace(/(\d+)\(\d+[-–]\d+\)/g,'$1').match(pattern)
    if(!match)continue
    const values=match.slice(1).map(Number)
    if(!values.every(n=>Number.isSafeInteger(n)&&n<=9999999))return
    const value=values.reduce((a,b)=>a+b,0)/3
    const label=block.join(' ')+'（均值 '+Number(value.toFixed(3))+'）'
    const row=rows.find(r=>r.tradeId?.length===1&&r.tradeId[0]===id)
    if(row?.roll){
      row.preciseText=label
      row.roll.value=value
      if(row.roll.min!=null)row.roll.min=value
      if(row.roll.max!=null)row.roll.max=value
    }else if(!row){
      const extra=sheet.simple?sheet.mods:(sheet.supplement??=[])
      const info={id,kind:'explicit',text:label,value}
      const old=extra.find(m=>m.id===id)
      if(old)Object.assign(old,info)
      else extra.push(info)
    }
    if(sheet.unmatched)sheet.unmatched=sheet.unmatched.filter(t=>!block.includes(t))
    return
  }
}

// 限傳奇原生、可跨零、整數階級。同名傳奇未顯示的零值，以排除界外值保留。
// 手動要求必須存在的自選列不放寬，其他詞綴或機制也不套用。
export function includeHiddenZero(q,rows){
  if(!q.name)return
  for(const row of rows){
    const r=row.roll
    if(row.disabled||row.tradeId?.length!==1||!row.tradeId[0].startsWith('explicit.')||
        !r?.bounds||!Number.isInteger(r.bounds.min)||!Number.isInteger(r.bounds.max)||
        r.dp||r.tradeInvert||r.bounds.min>0||r.bounds.max<0||
        !(r.bounds.min<r.bounds.max)||r.min>0||r.max<0||(r.min==null&&r.max==null))continue
    const id=row.tradeId[0]
    const group=q.stats.find(g=>g.type==='and'&&!g.disabled&&g.filters.some(f=>!f.disabled&&f.id===id))
    if(!group)continue
    const f=group.filters.find(f=>!f.disabled&&f.id===id)
    if(!f.value||f.value.option!=null||f.value.min!==r.min||f.value.max!==r.max)continue
    const outside=[]
    if(r.min!=null)outside.push({id,value:{max:Math.ceil(r.min)-1}})
    if(r.max!=null)outside.push({id,value:{min:Math.floor(r.max)+1}})
    group.filters.splice(group.filters.indexOf(f),1)
    q.stats.push({type:'not',filters:outside})
  }
}
