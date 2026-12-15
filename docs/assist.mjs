// 倉庫搜尋與圖像比對的純函式，不存放使用者文字或讀取裝置。
export function stashExpression(input,mode,level,mod){
  const words=[...new Set(input.split(/[\n,，、]+/).map(s=>s.trim()).filter(Boolean))]
  const terms=words.map(s=>s.replace(/"/g,'').trim().replace(/[\\^$.|?*+()[\]{}]/g,c=>'\\'+c).replace(/^!/,'\\!')).filter(Boolean)
  const tokens=mode==='all'?terms.map(t=>'"'+t+'"'):terms.length?['"'+(mode==='none'?'!':'')+terms.join('|')+'"']:[]
  if(level!==''&&level!=null){
    if(!Number.isInteger(Number(level))||Number(level)<1||Number(level)>100)throw Error('物品等級請填 1 到 100。')
    const pattern=mod.rangeRegex({min:Number(level),max:100},{digits:3})
    tokens.push('"物品等級: ('+pattern+')"')
  }
  return tokens.join(' ')
}

export function recognizeLines(input,market,lastItem){
  const {game,mod,db}=market
  if(game!==2)return {type:'none',message:'請先切換至 PoE 2。'}
  if(!input.length)return {type:'none',message:'沒有辨識到文字，請重新框選清楚的選項區域。'}
  const rows=input.slice(0,500).filter(o=>o&&typeof o.text==='string'&&o.text.length<512&&Number.isFinite(o.y)&&o.w>0&&o.h>0)
  const match=mod.matchReveal(rows,mod.desecrationData(),{lang:'zh',refName:lastItem?.info?.refName,category:lastItem?.category})
  if(match.ok&&match.groups?.length===3){
    const groups=match.groups.map(g=>{
      const candidates=g.candidates||[]
      const tiers=[...new Set(candidates.map(c=>c.tier?'T'+c.tier:c.tierRange.map(t=>'T'+t).join('–')))]
      const ranges=[...new Set(candidates.flatMap(c=>c.ranges.filter(Boolean).map(r=>r[0]===r[1]?String(r[0]):r.join('–'))))]
      const pools=[...new Set(candidates.flatMap(c=>c.gods?.length?c.gods:[c.pool]))]
      return {text:g.lines.map(l=>l.text.replace(/\s+/g,'')).join(' · '),tier:tiers.join(' / ')||'無法判斷',
        ranges:ranges.join('、'),pools,partial:g.numberMissing||g.partial||candidates.some(c=>c.fuzzy)}
    })
    return {type:'well',groups,exact:match.profileExact&&!match.rejectedHint}
  }
  const lines=mod.matchRunesRows(rows)
  const seen=new Set(),hits=[]
  for(const r of lines){
    if(r.offPanel||r.undiscovered||!r.match||!r.name||r.unpriced==='recipe'||!db.names.has(r.name))continue
    const key=r.name+'#'+(r.level||0)
    if(seen.has(key))continue
    seen.add(key)
    hits.push({name:r.name,level:r.level,quantity:r.quantity,fuzzy:r.match==='fuzzy'})
  }
  if(hits.length)return {type:'runes',hits}
  return {type:'none',message:'無法確認三組揭露詞綴或符文塑形項目。請用繁中介面，框選完整選項再試。'}
}

export function dustRanking(mod,level,quality){
  if(!Number.isFinite(level)||level<1||level>100||!Number.isFinite(quality)||quality<0||quality>100)throw Error('等級或品質超出範圍。')
  return mod.dustItems().map(row=>({...row,dust:mod.dustAt(row.value,{ilvl:level,quality})})).sort((a,b)=>b.dust-a.dust)
}
