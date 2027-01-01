// 僅使用傳入的當季圖鑑與這一次框選的 OCR。整行比對，不在詞綴或說明裡找子字串。
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff'’‘.·．‧:：\-‐‑–—「」『』“”"]/gu,'')
// 以 Windows 簡化字轉換核對當季圖鑑，只收一對一的字形。「链」等可能對應不同字的不猜。
const variants=
  '乱亂亘亙亚亞侠俠伦倫伟偉传傳伤傷价價仪儀凶兇内內冻凍凛凜凯凱创創划劃剧劇剑劍剂劑动動务務胜勝汇匯呐吶唤喚丧喪啸嘯啮嚙国國围圍圆圓图圖坚堅埚堝尘塵垫墊坠墜'+
  '坛壇压壓垒壘壮壯寿壽梦夢奥奧夺奪妇婦学學实實审審宽寬宝寶导導层層冈岡师師带帶帜幟库庫弹彈弯彎从從恒恆恶惡爱愛栗慄愤憤惧懼恋戀战戰抛拋扞捍扫掃挣掙挥揮损損'+
  '摇搖拥擁击擊担擔败敗时時会會条條栖棲极極荣榮桨槳桩樁乐樂标標样樣树樹机機权權欧歐残殘殒殞杀殺毁毀毡氈气氣污汙决決凉涼渊淵涡渦涌湧汤湯沟溝灭滅满滿汉漢洁潔'+
  '潜潛泽澤灾災为為乌烏无無炼煉热熱炽熾烛燭烬燼烁爍炉爐争爭尔爾墙牆状狀狮獅独獨猎獵兽獸献獻玛瑪环環产產画畫异異叠疊发發盗盜尽盡盘盤众眾炮砲祸禍礼禮祷禱种種'+
  '秽穢稳穩窃竊节節篮籃笼籠纪紀约約红紅纫紉纹紋纳納纱紗纸紙细細终終绊絆结結绝絕络絡绒絨统統丝絲绑綁经經综綜绿綠绸綢维維绮綺紧緊绯緋线線缘緣编編缚縛缝縫缕縷'+
  '总總绩績绷繃织織绕繞绣繡绳繩绘繪系繫缠纏纤纖罗羅义義圣聖声聲脉脈胫脛脱脫脑腦脚腳肤膚脸臉脏臟临臨与與兴興旧舊兹茲华華莱萊苍蒼盖蓋荨蕁蔷薔萨薩蓝藍药藥兰蘭'+
  '萝蘿号號蜕蛻蚀蝕虫蟲蜡蠟术術卫衛冲衝装裝衬襯袭襲见見视視观觀触觸订訂计計记記许許诅詛诡詭诞誕语語诚誠诲誨调調论論谐諧谕諭诺諾谋謀谜謎证證识識谱譜谵譫议議'+
  '谴譴护護变變丰豐猪豬猫貓贝貝负負贡貢贫貧贪貪责責贵貴费費贼賊宾賓赐賜贤賢质質赌賭赛賽赠贈赎贖迹跡践踐轨軌军軍轭軛载載轻輕辉輝轮輪辐輻转轉轰轟辫辮回迴连連'+
  '运運达達远遠选選遗遺还還边邊释釋钉釘针針钝鈍铆鉚钩鉤银銀铜銅铭銘铐銬锐銳锋鋒钢鋼锤錘锡錫错錯镀鍍锻鍛锁鎖铠鎧镐鎬镜鏡锈鏽镣鐐钟鐘镰鐮镯鐲铁鐵铸鑄镶鑲钻鑽'+
  '长長门門闪閃闭閉闲閒间間阀閥阴陰陈陳阳陽陨隕险險隐隱双雙杂雜难難电電雾霧灵靈缰韁响響顶頂项項颂頌预預领領头頭愿願颤顫风風飞飛饰飾余餘马馬骑騎腾騰惊驚骤驟'+
  '髅髏体體须鬚闹鬧鲁魯鲜鮮鳏鰥鳞鱗鸟鳥鸣鳴鸦鴉鹅鵝丽麗麦麥黄黃点點齐齊龙龍'
const traditional=new Map(variants.match(/../gu).map(pair=>[pair[0],pair[1]]))
const border=/^[|¦丨‖~_•●○◆◇★☆*×<>《》【】\[\](){}\\/!,，。…]+|[|¦丨‖~_•●○◆◇★☆*×<>《》【】\[\](){}\\/!,，。…]+$/gu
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
      result.push({...first,w:right.x+right.w-first.x,text:chosen.map(t=>t.text).join(''),soft:chosen.some(t=>t.soft)})
    }
  }
  return result.concat(hits.filter(t=>!consumed.has(t)))
}

function sameBox(a,b){
  if(!a.box||!b.box||a.text!==b.text)return false
  const dx=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)
  const dy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)
  return dx>=.75*Math.max(a.w,b.w)&&dy>=.7*Math.max(a.h,b.h)
}

// 標題換行時，只把連續、相鄰且能還原為完整圖鑑欄位的碎片接回。
// 「符鍛」與底材被拆開時必須先接回，否則會誤報成普通版本。
function headerLines(hits,index){
  const lines=joinPieces(hits,index)
  const {names,bases,pairs}=index
  lines.sort(lines.every(t=>t.box)?(a,b)=>a.y-b.y||a.x-b.x:(a,b)=>a.index-b.index)
  const out=[]
  for(let i=0;i<lines.length;i++){
    const first=lines[i]
    if(names.has(first.text)||bases.has(first.text)||pairs.has(first.text)){out.push(first);continue}
    let text=first.text,soft=first.soft,joined
    for(let j=i+1;j<lines.length&&j<=i+2&&near(lines[j-1],lines[j]);j++){
      const next=lines[j]
      text+=next.text
      soft||=next.soft
      if(names.has(text)||bases.has(text)){
        joined={...(names.has(text)?next:first),text,soft}
        i=j
        break
      }
    }
    out.push(joined||first)
  }
  return out
}

// 單字與常見介面、技能用字只有搭配底材或明示傳奇才有辨識力。
const common=new Set(['刺殺','鐵握','穿心','突襲','降伏','獨創','救贖','契機','哨兵','豪賭','突圍','voices','opportunity','redemption','ingenuity'])
const distinctive=s=>s.length>=2&&!common.has(s)
const plausible=s=>/^(?:\p{Script=Han}{4,18}|[a-zäöü]{7,42})$/u.test(s)&&
  !/^(?:增加|減少|需求|稀有度|物品|品質|等級|每個|擊中|獲得|提高|附加|rarity|itemlevel|requires|increased|adds|reduced)/.test(s)

function readPass(items,lines){
  const none={kind:'none',matches:[],reason:'未辨識到傳奇名稱或底材，請框選完整物品標題。'}
  if(!Array.isArray(items)||!items.length||!Array.isArray(lines)||!lines.length)return none
  const indexData=catalog(items)
  const {names,bases,pairs,rows}=indexData
  const hits=[],titles=[],materials=[],unknown=[],groups=[]
  let unid=false,unique=false,uncertain=false
  for(const [index,line] of lines.entries()){
    if(typeof line?.text!=='string'||line.text.length>500)continue
    const raw=clean(line.text).replace(border,'')
    let text=raw.replace(/\p{Script=Han}/gu,c=>traditional.get(c)||c)
    let soft=text!==raw
    // 框線有時被辨識成英文字母或 1。只允許在純中文標題兩側移除，結果仍需核對。
    const framed=text.match(/^[il1]{0,2}(\p{Script=Han}{2,24})[il1]{0,2}$/u)
    if(framed&&framed[1]!==text){text=framed[1];soft=true}
    if(!text)continue
    if(/未[鑑鑒鉴鍳]定|unident[i1l]f[i1l]ed/.test(text)){
      unid=true
      text=text.replace(/未[鑑鑒鉴鍳]定的?|unident[i1l]f[i1l]ed/g,'').replace(border,'')
    }
    if(/^(?:稀有度傳奇|rarityunique|傳奇|unique)$/.test(text)){unique=true;continue}
    if(/^(?:稀有度|rarity)?(?:稀有|普通|一般|魔法|rare|normal|magic)$/.test(text)){uncertain=true;continue}
    if(!/^\p{L}+$/u.test(text)&&!/^[a-z01]{5,40}$/.test(text))continue
    const bare=text.replace(/^(?:傳奇|unique)/,'')
    if(bare!==text&&(names.has(bare)||bases.has(bare)||pairs.has(bare))){text=bare;unique=true}
    const {x,y,w,h}=line
    const hit={text,index,x,y,w,h,box:[x,y,w,h].every(Number.isFinite)&&w>0&&h>0,soft}
    const repeated=hits.find(t=>sameBox(t,hit))
    if(repeated)repeated.soft&&=hit.soft
    else hits.push(hit)
  }
  for(const hit of headerLines(hits,indexData)){
    const {text}=hit
    if(pairs.has(text))groups.push({items:pairs.get(text),paired:true,fuzzy:hit.soft})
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
      groups.push({items:both,paired:true,double:true,fuzzy:title.soft||base.soft})
      paired=true
      used.add(base)
    }
    if(!paired&&(unique||distinctive(title.text))){
      const possible=rows.filter(r=>title.items.has(r.item)&&unknown.some(t=>near(title,t)&&r.b.some(b=>typo(b,t.text))))
      groups.push(possible.length?{items:possible.map(r=>r.item),name:true,fuzzy:true,double:true}:{items:title.items,name:true})
    }
  }
  for(const base of materials){
    if(used.has(base))continue
    // 底材可限定短名稱的錯字範圍。未鑑定時不可憑其他字樣排除同底的傳奇。
    const possible=unid?[]:rows.filter(r=>base.items.has(r.item)&&unknown.some(t=>
      t.text.length>=2&&near(t,base)&&r.n.some(n=>n.length>=2&&typo(n,t.text)))).map(r=>r.item)
    groups.push(possible.length?{items:possible,fuzzy:true,double:true}:{items:base.items,base:base.text})
  }
  // 只對像標題的長字串比對誤字。已讀到其他物品時，仍保留另一整組近似的名稱和底材。
  if(!unid&&!uncertain){
    const allowName=!groups.length
    for(const title of unknown){
      const {text}=title
      // 兩行各有一字誤讀仍可提出候選，兩行必須在同一輪相鄰且分別符合名稱與底材。
      if(allowName&&text.length>=2&&text.length<=35){
        const next=unknown.filter(t=>t.text.length>=3&&near(title,t))
        const possible=next.length?rows.filter(r=>r.n.some(n=>n.length>=2&&typo(text,n))&&
          next.some(t=>r.b.some(b=>b.length>=3&&typo(t.text,b)))):[]
        if(possible.length){
          groups.push({items:possible.map(r=>r.item),fuzzy:true,double:true})
          continue
        }
      }
      if(!plausible(text))continue
      const guesses=rows.filter(r=>r.n.some(n=>(allowName&&typo(text,n))||r.b.some(b=>typo(text,n+b)))).map(r=>r.item)
      if(guesses.length)groups.push({items:guesses,fuzzy:true})
    }
  }
  const evidence={groups,unid,uncertain}
  if(!groups.length||uncertain&&!unique&&!titles.length&&!groups.some(g=>g.paired))return {...none,...evidence}
  const found=new Set(groups.flatMap(g=>[...g.items]))
  const matches=[...found]
  const only=groups.length===1&&matches.length===1
  if(only&&groups[0].paired&&!groups[0].fuzzy&&!unid&&!uncertain)
    return {kind:'exact',matches,reason:'傳奇名稱和底材相符。',...evidence}
  const reason=unid?'物品未鑑定，僅列可能的傳奇。':
    uncertain?'稀有度與傳奇不符，請核對物品。':
    groups.length>1?'畫面含多個目標或名稱與底材不符，請單獨框選。':
    groups[0].fuzzy?'文字可能有誤，請核對候選名稱與底材。':
    groups[0].name?(matches.length>1?'同名傳奇有多種底材，請核對底材。':'只讀到名稱，請核對底材。'):
    '只讀到底材，無法確認傳奇名稱。'
  return {kind:'candidate',matches,reason,...evidence}
}

export function matchUniques(items,lines){
  const {kind,matches,reason}=readPass(items,lines)
  return {kind,matches,reason}
}

function rank(pass){
  if(pass.kind==='none')return 0
  if(pass.kind==='exact')return pass.groups[0].double?10:9
  return Math.max(...pass.groups.map(g=>g.paired?g.fuzzy?6:8:g.double?5:g.name?4:g.base?2:1))
}
const generic=new Set(['戒指','鑽石','服裝','ring','diamond'])
function substantial(g){
  return g.paired||g.name||g.double||g.base&&!generic.has(g.base)
}

export function matchUniquePasses(items,passes){
  // 每一輪保留自己的座標與比對結果，絕不將不同輪的單行串成完整標題。
  const valid=Array.isArray(passes)?passes.filter(Array.isArray):[]
  const results=(valid.length?valid:[[]]).map(lines=>({...readPass(items,lines),lines}))
  results.sort((a,b)=>rank(b)-rank(a)||(a.kind==='none'?b.lines.length-a.lines.length:a.lines.length-b.lines.length))
  const [best]=results
  const {kind,matches,reason,lines}=best
  if(kind==='none')return {kind,matches,reason,lines}
  const unid=results.some(r=>r.unid),uncertain=results.some(r=>r.uncertain)
  const found=new Set(matches)
  let conflict=false
  for(const other of results.slice(1)){
    if(other.kind==='none')continue
    for(const group of other.groups){
      const choices=[...group.items]
      if(!substantial(group)&&rank(best)>=4)continue
      if(choices.some(i=>matches.includes(i)))continue
      conflict=true
      for(const item of choices)found.add(item)
    }
  }
  if(!unid&&!uncertain&&!conflict)return {kind,matches,reason,lines}
  return {kind:'candidate',matches:[...found],lines,reason:unid?'畫面可能有未鑑定物品，請先確認名稱和底材。':
    uncertain?'各次辨識的稀有度不一致，請確認物品。':'各次辨識的物品或底材不同，請單獨框選。'}
}
