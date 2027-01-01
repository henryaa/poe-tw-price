// 僅使用傳入的當季圖鑑與這一次框選的 OCR。整行比對，不在詞綴或說明裡找子字串。
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff'’‘.·．‧:：\-‐‑–—「」『』“”"]/gu,'')
const catalogCache=new WeakMap()
function catalog(items){
  const cached=catalogCache.get(items)
  if(cached&&cached.rows.length===items.length&&cached.rows.every(({item,raw},i)=>
    item===items[i]&&item.tw===raw[0]&&item.en===raw[1]&&item.base===raw[2]&&item.baseEn===raw[3]))return cached
  const names=new Map(),bases=new Map(),pairs=new Map(),rows=[]
  function add(map,key,item){
    if(!map.has(key))map.set(key,new Set())
    map.get(key).add(item)
  }
  for(const item of items){
    const raw=[item.tw,item.en,item.base,item.baseEn]
    const keys=raw.map(s=>typeof s==='string'?clean(s):'')
    const n=keys.slice(0,2).filter(Boolean),b=keys.slice(2).filter(Boolean)
    for(const name of n){
      add(names,name,item)
      for(const base of b)add(pairs,name+base,item)
    }
    for(const base of b)add(bases,base,item)
    rows.push({item,raw,n,b})
  }
  const result={names,bases,pairs,rows}
  catalogCache.set(items,result)
  return result
}

// 限一個錯字、漏字、多字或相鄰顛倒。模糊命中永遠只列候選。
function typo(a,b){
  if(a===b||Math.abs(a.length-b.length)>1)return false
  if(a.length>b.length)return typo(b,a)
  let i=0
  while(i<a.length&&a[i]===b[i])i++
  if(a.length!==b.length)return a.slice(i)===b.slice(i+1)
  return a.slice(i+1)===b.slice(i+1)||
    a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2)
}

function near(a,b){
  if(!a.box||!b.box)return b.index===a.index+1
  const h=Math.max(a.h,b.h)
  const dy=b.y+b.h/2-a.y-a.h/2
  if(Math.abs(dy)<h*.55){
    const gap=b.x-a.x-a.w
    return gap>=-h*.25&&gap<=h*2
  }
  return dy>=h*.55&&dy<=h*3.2&&Math.min(a.x+a.w,b.x+b.w)>=Math.max(a.x,b.x)-h*.25
}

// Windows 有時把同一個標題斷成數個方框，只在同一列、間隔很小且合起來確實對應名稱時接回。
function joinPieces(hits,{names,bases,pairs}){
  const sorted=hits.filter(t=>t.box).sort((a,b)=>a.x-b.x||a.y-b.y)
  const consumed=new Set(),result=[]
  for(let i=0;i<sorted.length;i++){
    const first=sorted[i]
    if(consumed.has(first))continue
    let last=first,text=first.text,count=0
    const parts=[first]
    for(let j=i+1;j<sorted.length&&parts.length<10;j++){
      const t=sorted[j],gap=t.x-last.x-last.w
      if(gap>last.h*1.5)break
      if(consumed.has(t)||gap<-last.h*.2||Math.abs(t.y+t.h/2-first.y-first.h/2)>first.h*.4)continue
      text+=t.text
      parts.push(t)
      last=t
      if(names.has(text)||bases.has(text)||pairs.has(text))count=parts.length
    }
    if(count){
      const chosen=parts.slice(0,count),right=chosen.at(-1)
      for(const t of chosen)consumed.add(t)
      result.push({...first,w:right.x+right.w-first.x,text:chosen.map(t=>t.text).join('')})
    }
  }
  return result.concat(hits.filter(t=>!consumed.has(t)))
}

// 單字與常見介面、技能用字只有搭配底材或明示傳奇才有辨識力。
const common=new Set(['刺殺','鐵握','穿心','突襲','降伏','獨創','救贖','契機','哨兵','豪賭','突圍','voices','opportunity','redemption','ingenuity'])
const distinctive=s=>s.length>=2&&!common.has(s)
const plausible=s=>/^(?:\p{Script=Han}{4,18}|[a-zäöü]{7,42})$/u.test(s)&&
  !/^(?:增加|減少|需求|稀有度|物品|品質|等級|每個|擊中|獲得|提高|附加|rarity|itemlevel|requires|increased|adds|reduced)/.test(s)

export function matchUniques(items,lines){
  const none={kind:'none',matches:[],reason:'未辨識到傳奇名稱或底材，請框選完整物品標題。'}
  if(!Array.isArray(items)||!items.length||!Array.isArray(lines)||!lines.length)return none
  const indexData=catalog(items)
  const {names,bases,pairs,rows}=indexData
  const hits=[],titles=[],materials=[],unknown=[],groups=[]
  let unid=false,unique=false,uncertain=false
  for(const [index,line] of lines.entries()){
    if(typeof line?.text!=='string'||line.text.length>500)continue
    let text=clean(line.text)
    if(!text)continue
    if(/未[鑑鑒鉴]定|unidentified/.test(text)){
      unid=true
      text=text.replace(/未[鑑鑒鉴]定的?|unidentified/g,'').replace(/[()]/g,'')
    }
    if(/^(?:稀有度傳奇|rarityunique|傳奇|unique)$/.test(text)){unique=true;continue}
    if(/^(?:稀有度|rarity)?(?:稀有|普通|一般|魔法|rare|normal|magic)$/.test(text)){uncertain=true;continue}
    if(!text||!/^\p{L}+$/u.test(text))continue
    const bare=text.replace(/^(?:傳奇|unique)/,'')
    if(bare!==text&&(names.has(bare)||bases.has(bare)||pairs.has(bare))){text=bare;unique=true}
    const {x,y,w,h}=line
    hits.push({text,index,x,y,w,h,box:[x,y,w,h].every(Number.isFinite)&&w>0&&h>0})
  }
  for(const hit of joinPieces(hits,indexData)){
    const {text}=hit
    if(pairs.has(text))groups.push({items:pairs.get(text),paired:true})
    else if(names.has(text))titles.push({...hit,items:names.get(text)})
    else if(bases.has(text))materials.push({...hit,items:bases.get(text)})
    else if(text.length<=48)unknown.push(hit)
  }

  const used=new Set()
  for(const title of titles){
    let paired=false
    for(const base of materials){
      if(!near(title,base))continue
      const both=[...title.items].filter(i=>base.items.has(i))
      if(!both.length)continue
      groups.push({items:both,paired:true})
      paired=true
      used.add(base)
    }
    if(!paired&&(unique||distinctive(title.text))){
      const possible=rows.filter(r=>title.items.has(r.item)&&unknown.some(t=>near(title,t)&&r.b.some(b=>typo(b,t.text))))
      groups.push(possible.length?{items:possible.map(r=>r.item),fuzzy:true}:{items:title.items,name:true})
    }
  }
  for(const base of materials){
    if(used.has(base))continue
    // 底材可限定短名稱的錯字範圍。未鑑定時不可憑其他字樣排除同底的傳奇。
    const possible=unid?[]:rows.filter(r=>base.items.has(r.item)&&unknown.some(t=>
      t.text.length>=2&&near(t,base)&&r.n.some(n=>n.length>=2&&typo(n,t.text)))).map(r=>r.item)
    groups.push(possible.length?{items:possible,fuzzy:true}:{items:base.items})
  }
  // 只對像標題的長字串比對誤字。已讀到其他物品時，仍保留另一整組近似的名稱和底材。
  if(!unid&&!uncertain){
    const allowName=!groups.length
    for(const {text} of unknown){
      if(!plausible(text))continue
      const guesses=rows.filter(r=>r.n.some(n=>allowName&&typo(text,n)||r.b.some(b=>typo(text,n+b)))).map(r=>r.item)
      if(guesses.length)groups.push({items:guesses,fuzzy:true})
    }
  }
  if(!groups.length||uncertain&&!unique&&!titles.length&&!groups.some(g=>g.paired))return none
  const found=new Set(groups.flatMap(g=>[...g.items]))
  const matches=[...found]
  const only=groups.length===1&&matches.length===1
  if(only&&groups[0].paired&&!unid&&!uncertain)
    return {kind:'exact',matches,reason:'傳奇名稱和底材相符。'}
  const reason=unid?'物品未鑑定，僅列可能的傳奇。':
    uncertain?'稀有度與傳奇不符，請核對物品。':
    groups.length>1?'畫面含多個目標或名稱與底材不符，請單獨框選。':
    groups[0].fuzzy?'文字可能有誤，請核對候選名稱與底材。':
    groups[0].name?(matches.length>1?'同名傳奇有多種底材，請核對底材。':'只讀到名稱，請核對底材。'):
    '只讀到底材，無法確認傳奇名稱。'
  return {kind:'candidate',matches,reason}
}
