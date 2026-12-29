// PoB 提供底材／詞綴身分。詞族與階級倍率依 CoE 社群數值校準，不使用可出性 1 代替缺值。
const indexes=new WeakMap()
function indexFor(data){
  if(indexes.has(data))return indexes.get(data)
  const names=new Map(), byName=new Map(), buckets=new Map()
  for(const [en,[tw,pool]] of Object.entries(data.bases)){
    const list=names.get(tw)||[]
    list.push([en,pool])
    names.set(tw,list)
    byName.set(en,pool)
  }
  const bases=[]
  for(const [tw,list] of names){
    if(list.some(([,pool])=>pool!==list[0][1])){
      // 同名異部位不可以猜測，以英名消歧。
      for(const [en,pool] of list){
        const label=tw+'（'+en+'）'
        bases.push(label)
        byName.set(label,pool)
      }
    }else{
      bases.push(tw)
      byName.set(tw,list[0][1])
    }
  }
  bases.sort(new Intl.Collator('zh-TW').compare)
  const unknown=new Set()
  for(const en of data.unverifiedBases||[]){
    const tw=data.bases[en]?.[0]
    unknown.add(en);unknown.add(tw);unknown.add(tw+'（'+en+'）')
  }
  const result={byName,bases,buckets,unknown}
  indexes.set(data,result)
  return result
}

export function forgeBases(data){
  return indexFor(data).bases.slice()
}

function partFor([hash,aliases,en,bounds]){
  const label=aliases[0]||en
  const endpoints=bounds.length===2 && !en.includes('chance for Spell Skills')
  let i=0
  const text=label.replace(/#/g,()=>{
    const [a,b]=bounds[i++]
    if(a===b)return String(a)
    return endpoints?'('+a+'～'+b+')':a+'～'+b
  })
  const [min,max]=endpoints?bounds[0].map((n,j)=>(n+bounds[1][j])/2):bounds[0]||[1,1]
  return {tradeId:hash?'explicit.stat_'+hash:'',label,text,aliases,en,bounds,min,max}
}

// 按詞族套用共同曲線，部位有差異才採該池的倍率。物等篩選前先計算階序。
function profileWeights(data,index){
  const model=data.profiles,groups=new Map(),out=new Map()
  for(const [i] of data.pools[index]){
    const key=data.rows[i][0].replace(/\d+_*$/,'')
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(i)
  }
  const overrides=model.overrides[index]||{}
  for(const [key,ids] of groups){
    const rule=Object.hasOwn(overrides,key)?overrides[key]:model.families[key]
    if(!rule)continue
    const [scale,curveId]=rule,curve=model.curves[curveId]
    if(!curve?.length)continue
    ids.sort((i,j)=>data.rows[j][3]-data.rows[i][3]||(data.rows[i][0]<data.rows[j][0]?1:-1))
    ids.forEach((i,n)=>out.set(i,Math.round(scale*curve[Math.min(n,curve.length-1)])))
  }
  return out
}
function expand(data,index,genesis){
  const ranks=new Map()
  const fitted=!genesis&&data.profiles?profileWeights(data,index):null
  const rows=(genesis?data.genesis[index]:data.pools[index]).map(entry=>{
    const [i,raw,veto]=entry
    const value=fitted?fitted.get(i):raw,blocks=fitted?raw:veto
    const weight=data.weightMode==='community'&&Number.isFinite(value)&&value>1?value:null
    const [id,group,side,level,tags,stats,grants]=data.rows[i]
    const parts=stats.map(partFor)
    const {min,max,tradeId}=parts[0]
    const label=parts.map(p=>p.label).join(' ／ ')
    const text=parts.map(p=>p.text).join(' ／ ')
    const key=side+':'+group
    if(!ranks.has(key))ranks.set(key,new Set())
    ranks.get(key).add(level)
    return {id,group,side,level,weight,genesis,tags,grants,blocks,parts,label,min,max,text,tradeId}
  })
  // 先由整個底材詞池排階，物等低不能把 T2 改標 T1。
  for(const row of rows){
    row.tier=1+[...ranks.get(row.side+':'+row.group)].filter(l=>l>row.level).length
  }
  return rows
}

export function forgePool(data,base,level,genesis=false){
  if(typeof level==='string'&&/^\d+$/.test(level))level=Number(level)
  if(!Number.isInteger(level)||level<1||level>100)return []
  const {byName,buckets,unknown}=indexFor(data)
  const index=byName.get(String(base).trim())
  if(index===undefined)return []
  const key=index+':'+genesis
  if(!buckets.has(key))buckets.set(key,expand(data,index,genesis))
  const missing=unknown.has(String(base).trim())
  // Callers can annotate their own copy with lock/actual/price. Never persist
  // such per-item fields in a cached pool shared by other items or characters.
  return buckets.get(key).filter(m=>m.level<=level).map(m=>({...m,weight:missing?null:m.weight}))
}

// An alternative scenario always changes the entire denominator. Never mix
// an unverified value of 1 with community weights in the hundreds.
export function weightScenario(pool,overrides={},equal=false){
  const rows=pool.map(m=>{
    const manual=!equal&&Object.hasOwn(overrides,m.id)&&Number.isFinite(overrides[m.id])&&overrides[m.id]>0
    return {...m,reference:m.weight,manual,weight:equal?1:manual?overrides[m.id]:m.weight}
  })
  const known=rows.filter(m=>m.reference>1).length
  const missing=rows.filter(m=>!(m.weight>0)).length
  const edited=rows.filter(m=>m.manual).length
  return {rows,known,missing,edited,label:equal?'等權對照':edited?'自訂權重':missing?'權重缺漏':'社群權重'}
}

const normalize=s=>s.normalize('NFKC').toLowerCase()
  .replace(/[\s+]/g,'').replace(/點(?=力量|智慧|敏捷)|找到的(?=物品稀有度)|\(部分\)/g,'')
  .replace(/魔力上限/g,'最大魔力').replace(/生命上限/g,'最大生命')
  .replace(/^物品稀有度(?:提高|增加)#%$/,'增加#%物品稀有度')
  .replace(/^魔力(?:回復|再生)率(?:提高|增加)#%$/,'增加#%魔力回復率')

function parseLine(line){
  const rolls=[]
  const pattern=line.normalize('NFKC').trim()
    .replace(/\s*\((?:已?破裂|已?分裂|fractured|部分)\)$/i,'')
    .replace(/(\d+(?:\.\d+)?)\s*(?:\(\s*\+?(\d+(?:\.\d+)?)\s*[-~–至]\s*\+?(\d+(?:\.\d+)?)\s*\))?/g,(_,n,a,b)=>{
      rolls.push([+n,a===undefined?null:+a,b===undefined?null:+b])
      return '#'
    })
  return {pattern:normalize(pattern),rolls}
}

function matches(part,{pattern,rolls}){
  return [...part.aliases,part.en].some(s=>{
    const template=parseLine(s)
    if(template.pattern!==pattern)return false
    // 部分台服文字含固定數字（如額外 1 發弩箭），不當成可擲數值。
    let index=0,rollIndex=0
    for(const m of s.matchAll(/#|\d+(?:\.\d+)?/g)){
      const [n,a,b]=rolls[index++]||[]
      const [lo,hi]=m[0]==='#'?part.bounds[rollIndex++]||[]:[+m[0],+m[0]]
      if(!(n>=lo&&n<=hi)||a!==null&&(a!==lo||b!==hi))return false
    }
    return index===rolls.length
  })
}

// 僅比對單一前後綴組，複合詞須整組吻合，不將兩行拆為兩個空位。
export function matchForgeMod(pool,text,side){
  side=({prefix:'P',suffix:'S','前綴':'P','後綴':'S'})[side]||side
  if(!['P','S'].includes(side)||typeof text!=='string'||!text||text.length>1200)return null
  const header=text.match(/^\s*\{([^}]+)\}/)?.[1]||''
  if(/褻瀆|工藝|精髓|隱匿|固定詞綴|附魔|implicit|crafted|essence|desecrated|veiled/i.test(header))return null
  if(side==='P'?/後綴|suffix/i.test(header):/前綴|prefix/i.test(header))return null
  const tier=header.match(/(?:階級|階層|Tier)\s*[:：]?\s*(\d+)/i)?.[1]
  const bare=text.replace(/^\s*\{[^}]+\}/,'').trim()
  const lines=bare.split(/\r?\n|／/).filter(s=>s.trim()).map(parseLine)
  if(!lines.length||lines.length>3)return null
  // Without an advanced header the caller may be reading half of a hybrid
  // line-by-line. Do not silently turn it into a separate ordinary modifier.
  if(!header&&lines.length===1&&pool.some(row=>row.side===side&&row.parts.length>1&&
    row.parts.some(part=>matches(part,lines[0]))))return null
  const candidates=pool.filter(row=>{
    if(row.side!==side||tier&&row.tier!==+tier||row.parts.length!==lines.length)return false
    if(row.text===bare)return true
    const remaining=lines.slice()
    for(const part of row.parts){
      const i=remaining.findIndex(line=>matches(part,line))
      if(i<0)return false
      remaining.splice(i,1)
    }
    return true
  })
  return candidates.length===1?candidates[0]:null
}
