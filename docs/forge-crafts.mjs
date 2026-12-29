// 萬象：以實物為起點。只有不改變未知數值的操作，或確認過的分支，能產生 next。
// 合金的 Required Level 是角色需求，不拿它當物等門檻。資料只列可核對的屬性。
const links=[
 ['虛空熔劑轉換表','Void_Flux'],['精髓','Essence'],['預兆','Omen'],['褻瀆','Desecrated_Modifiers'],['合金與熔劑','Stackable_Currency'],
 ['品質','Quality'],['催化劑','Catalysts'],['特殊詞數','Changes_to_Allowed_Modifier_Count'],
 ['裂痕精髓','Essence_of_the_Breach'],['裂痕戒指','Breach_Ring'],['精製裂痕戒指','Refined_Breach_Ring'],['汙染','Corrupted']
]
export const craftLinks=links.map(([label,path])=>({label,url:'https://poe2db.tw/tw/'+path}))

const sides=['P','S'],suffix={P:'前綴',S:'後綴'},spin={P:'左旋',S:'右旋'}
const limits=[
 ['幽暗戒指|幽暗項鍊|Dusk Ring|Dusk Amulet',1,-1],
 ['黃昏戒指|黃昏項鍊|Gloam Ring|Gloam Amulet',-1,1],
 ['半影戒指|半影項鍊|Penumbra Ring|Penumbra Amulet',2,-2],
 ['黑暗戒指|黑暗項鍊|Tenebrous Ring|Tenebrous Amulet',-2,2],
 ['悼亡護身符|扭曲項鍊|Lament Amulet|Twisted Amulet',-1,0],
 ['惡兆護身符|歪曲護身符|Portent Amulet|Distorted Amulet',0,-1],
 ['虛無護身符|Absent Amulet',-1,-1]
]
export function craftLimits(base,rarity='rare'){
 const n=rarity==='rare'?3:rarity==='magic'?1:0
 const [,p,s]=limits.find(([names])=>names.split('|').includes(base))||['',0,0]
 return {P:n?Math.max(0,n+p):0,S:n?Math.max(0,n+s):0}
}
const runes=new Map([['抓取之戒','手套'],['Grasping Ring','手套'],['日冕護身符','頭盔'],['Corona Amulet','頭盔'],['獵跡腰帶','長靴'],['Stalking Belt','長靴']])
const categories={
 martial:/^(?:One Hand (?:Sword|Axe|Mace)|Two Hand (?:Sword|Axe|Mace)|Dagger|Talisman|Spear|Warstaff|Bow|Crossbow|Flail|TrapTool|Trap)$/,
 caster:/^(?:Staff|Wand|Sceptre)$/,
 shield:/^(?:Shield|TowerShield|Buckler|Targe|CrestShield)$/,
 armour:/^(?:Body Armour|Helmet|Boots|Gloves|Focus)$/,
 jewellery:/^(?:Ring|Amulet|Belt)$/
}
const catalysts=[
 ['life','血肉','生命'],['mana','神經','魔力'],['defences','甲殼','防禦'],['physical','烏爾尼多的','物理'],
 ['fire','索伏的','火焰'],['cold','托沃的','冰冷'],['lightning','艾許的','閃電'],['chaos','夏烏拉的','混沌'],
 ['attack','掠奪','攻擊'],['caster','嘶鳴','法術'],['speed','飛掠','速度'],['attribute','適性','能力值'],['minion','死靈','召喚物']
]
// 每列以裝備類別或具體部位篩選，P/S 為新增位置，與隨機移除的位置分開。
// 對照各合金台服物品頁 Class / Modifier / Pre-Suf，範圍合併為單一複合詞。
const alloys=[
 ['符文合金', {Ring:'P最大符文保護 +37～49',Amulet:'P最大符文保護 +6～10%',Belt:'P符文保護回復率 +15～20%'}],
 ['適應合金', {Staff:'P失去符文保護時獲得 42～52% 額外火焰傷害',Wand:'P失去符文保護時獲得 21～26% 額外火焰傷害',
  Sceptre:'P號令技能有 30～50% 滿溢機率獲得傀儡大師層數',Gloves:'S有符文保護損失時攻速 +10～15%'}],
 ['防護合金',{Belt:'P用護符時回復 32～45 符文保護',weapon:'S最大符文保護 +51～74',shield:'S格擋時回復 10～15 符文保護'}],
 ['延展合金',{Gloves:'S痕跡撿拾距離 +35～50%', 'Body Armour':'S存在範圍效果 +35～50%',Helmet:'P魔力消耗效用 +18～29%',Boots:'S暫時召喚物技能召出上限 +1～2'}],
 ['迅捷合金',{Gloves:'S施法速度 +9～12%',Ring:'S攻擊速度 +7～9%',shield:'S圖騰設置速度 +30～49%',Focus:'S圖騰設置速度 +30～49%'}],
 ['氣旋合金',{'Body Armour':'S受到的減益緩速程度降低 15～30%',Boots:'S技能效果持續時間 +15～19%',Gloves:'S敵人受傷害型異常持續時間 +20～25%',Helmet:'S統治者持續時間 +35～42%'}],
 ['煥彩合金',{Gloves:'P穿透 9～15% 元素抗性',martial:'S施加異常幅度 +20～30%',Focus:'S曝曬效果 +40～50%',Sceptre:'S召喚物施加的傷害型異常幅度 +40～49%',caster:'S曝曬效果 +40～50%'}],
 ['秘能合金',{Helmet:'S法術範圍 +10～15%',Gloves:'S攻擊範圍 +10～15%',Boots:'S精魂 +10～15',Quiver:'S投射物攻擊連鎖機率 25～35%',caster:'S最大元素灌注數 +1'}],
 ['君主合金',{weapon:'S鑲嵌物品效果 +20～30%',armour:'P符文保護 +24～30%',jewellery:'P變動抗性詞綴幅度 +20～30%'}],
 ['星界合金',{Staff:'P最大魔力 +142～188、全部法術技能 +1',Wand:'P最大魔力 +142～188、全部法術技能 +1',martial:'P命中 +327～427、暴擊率 +5～8%'}],
 ['超凡合金',{Staff:'S元素傷害的 11～16% 轉為額外冰傷、施法速度 +39～47%',Wand:'S元素傷害的 7～11% 轉為額外冰傷、施法速度 +26～31%',Focus:'S元素傷害的 7～11% 轉為額外冰傷、施法速度 +26～31%',martial:'S物理傷害 +15～20%、全能力 +7～10'}],
 ['符文縛者的合金',{Staff:'S植物過度生長時 25～50% 機率獲得自然統治者',Wand:'S元素技能上限 +1',Sceptre:'S傀儡大師層數上限 +3～4',Crossbow:'S砲塔圖騰上限 +2',Bow:'S印記技能效果 +40～50%'}],
 ['符文之父的合金',{'One Hand Mace':'S技能有 60～75% 機率保留 40% 榮耀','Two Hand Mace':'S技能有 60～75% 機率保留 40% 榮耀',Warstaff:'S風暴之鐘可多承受 4～5 次擊中',Spear:'S武器距離 +8～10',Talisman:'S閃電擊中也計入易燃及點燃幅度'}]
]

const display=m=>m.actual||m.text||m.label||m.id||m.group
const list=ms=>ms.map(display).join('、')
const protects=m=>m.lock||m.mark||m.forgemark||m.season||m.genesis
const reveal=m=>m.veiled||m.desecrated
const qty=name=>({[name]:1})
const hasTag=(m,t)=>m.tags?.includes(t)
function qualityActions(s,type,classes,add,desired,room,cap){
 const {base,mods}=s
 const jewel=type==='Ring'||type==='Amulet'
 const [kind,infuser,purpose]=jewel?['催化劑','催化','強化對應標籤的詞綴']:
  classes.includes('armour')?['護甲片','護甲鍛造師的','提高本件護甲、閃避、能量護盾及符文保護']:
  classes.includes('caster')?['奧術蝕刻師','奧術師的','提升裝備授予的技能品質']:
  classes.includes('martial')?['磨刀石','鐵匠的','提高武器本地物理傷害，純元素傷不受益']:[]
 if(!kind)return
 const q=Number(s.quality>0?s.quality:s.qualityText?.match(/(\d+)\s*%/)?.[1]??s.quality??0)
 const max=/^(精製裂痕戒指|Refined Breach Ring)$/.test(base)?45:/^(裂痕戒指|Breach Ring|戰弓|雙肢弓|Greatbow|Warbow)$/.test(base)?40:20
 const limit=max+(jewel&&mods.some(m=>m.id==='EssenceBreach'||m.group==='LocalMaximumQuality')?20:0)
 if(!Number.isInteger(q)||q<0||q>100)return
 const bonus=limit===20?'':'（本件上限 '+limit+'%）'
 const warning='材料按單次計。每次提升幅度看實物，別按缺口直接購足。'
 if(q<limit&&!jewel){
  add('quality',kind+' · '+q+'% → '+limit+'%',qty(kind),purpose+'。尚差 '+(limit-q)+' 個百分點。'+bonus,{warning})
 }
 if(jewel){
  const cur=catalysts.find(([t,n,desc])=>s.qualityText?.includes(desc)||(!s.qualityText&&
    (s.catalyst?.tag===t||s.catalyst?.name===n+'催化劑')))
  const ranked=catalysts.map(c=>({c,now:mods.filter(m=>hasTag(m,c[0])),want:desired.filter(m=>hasTag(m,c[0]))}))
   .filter(({c,now,want})=>now.length||want.length||c===cur)
   .sort((a,b)=>b.now.length-a.now.length||b.want.length-a.want.length)
  if(!ranked.length)add('jewellery','催化品質 · '+q+'% ／ '+limit+'%',{},'先指定要提升的詞綴。戒指、項鍊用一般催化劑，精製型供珠寶使用。')
  for(const {c,now,want} of ranked){
   const [tag,stem,desc]=c,name=stem+'催化劑',same=q===0||c===cur
   if(q>=limit||q>0&&!cur)continue
   const d=limit-(same?q:0)
   add('cat-'+tag,name+' · '+desc+bonus,qty(name),
    (now.length?'可強化 '+list(now)+'。':'目前無對應顯性詞。')+
    (want.length?'目標 '+list(want)+'。':'')+'補滿尚差 '+d+' 個百分點。',{
     warning:(same?'':'會取代原有 '+q+'% 品質。')+warning,
     ...(same&&d===1?{next:{...s,quality:limit,qualityText:'品質（'+desc+'）+'+limit+'%',catalyst:{tag,name}}}:{})
    })
  }
  if(q>0&&!cur)add('unknown-cat','核對品質類別',{},'目前 '+q+'%，上限 '+limit+'%。先核對進階說明的品質類別。換催化劑會覆蓋原品質。')
  if(q>0&&cur&&s.rarity==='rare'&&room&&desired.some(m=>!m.essence&&!m.veiled&&cap[m.side]>0&&hasTag(m,cur[0])))
   add('catalysing','催化喜悅之兆 → 崇高石',{'催化喜悅之兆':1,'崇高石':1},'消耗現有 '+q+'% '+cur[2]+'品質，提高對應詞的出現機會。',{warning:'不保證命中。做完重讀實物，最後再補品質。'})
 }
 if(q>=limit&&q<limit+10&&!mods.some(protects)){
  const n='瓦爾'+infuser+'灌注器'
  add('infuse',n+' · '+q+'% ／ '+(limit+10)+'%',qty(n),'可嘗試突破一般上限，最多額外 10 個百分點。',{warning:'每手都有汙染風險，先完成詞綴與插槽。效果未確認前請勿連點。'})
 }
}

export function craftActions(s,pool=[]){
 if(!s||!['normal','magic','rare'].includes(s.rarity)||!Array.isArray(s.mods)||!Array.isArray(s.goals)||
    !Number.isInteger(s.level)||s.level<1||s.level>100||s.unknown?.length||s.block||
    s.corrupted||s.mirrored||s.sanctified||s.unid||!s.base)return []
 const {base,mods,goals,level,rarity}=s,rare=rarity==='rare',magic=rarity==='magic'
 const type=s.type==='Staff'&&/細杖$|Quarterstaff$/i.test(base)?'Warstaff':s.type
 const classes=Object.keys(categories).filter(k=>categories[k].test(type))
 if(classes.includes('shield'))classes.push('armour')
 if(classes.includes('caster')||classes.includes('martial'))classes.push('weapon')
 if(!classes.length&&type!=='Quiver')return []
 const armour=classes.includes('armour'),jewel=classes.includes('jewellery')
 const actions=[]
 const add=(id,label,needs,reason,more={})=>actions.push({id,label,needs,reason,...more})
 const limitsNow=craftLimits(base,rarity),target=craftLimits(base)
 const count=k=>mods.filter(m=>m.side===k).length
 const cap={P:target.P-count('P'),S:target.S-count('S')}
 const room=cap.P+cap.S
 const special=target.P!==3||target.S!==3
 if(special)add('capacity','特殊底材 · '+base,{},'目前上限 '+limitsNow.P+' 前 '+limitsNow.S+' 後，稀有上限 '+target.P+' 前 '+target.S+' 後。',{
  warning:'一般三前、三後試算不適用。實物上限若不同，請先核對固定詞綴。'})
 if([mods,goals].some(rows=>rows.some(m=>!m||!sides.includes(m.side)))||
   sides.some(k=>count(k)>limitsNow[k]||goals.filter(m=>m.side===k).length>target[k])){
  add('overflow','詞綴超出底材上限',{},'請修正實物或目標後再繼續。')
  return actions
 }
 if(runes.has(base))add('rune-base','特殊鑲嵌效果',{},'這件底材的鑲嵌加成視同'+runes.get(base)+'。以該部位的增幅文字核對，先檢查槽數。')
 if(/^(符鍛|符煉|Runeforged |Runemastered )/.test(base))add('runic','保留完整底材名',{},'確認符文槽位及實物固定詞綴。比較底價時請勿混入普通版本。')
 const desired=goals.filter(g=>!mods.some(m=>m.group===g.group&&m.side===g.side&&
  (g.essence||g.mark||g.veiled?m.id===g.id:m.tier<=g.tier)))
 const available=pool.filter(m=>m.level<=level&&!m.genesis&&!m.mark&&!m.essence&&!reveal(m)&&
  cap[m.side]>0&&!mods.some(x=>x.group===m.group||x.grants?.some(t=>m.blocks?.includes(t))))
 const mutable=mods.filter(m=>!m.fracture),safe=mutable.filter(m=>!protects(m))
 const unlocked=mutable.length&&safe.length===mutable.length
 const warnRemove=ms=>'可能移除 '+list(ms)+'。核對同組衝突，操作後重新匯入。'
 const remove=m=>({...s,mods:mods.filter(x=>x!==m)})
 const veiled=mods.filter(reveal)
 const specialMark=mods.some(m=>m.mark||m.forgemark||m.season)
 const onSide=k=>mutable.filter(m=>m.side===k)
 const safeSide=k=>onSide(k).length&&onSide(k).every(m=>!protects(m))
 const primarySides=sides.filter(k=>cap[k]>0&&(!desired.length||desired.some(m=>m.side===k)))
 if(magic&&mods.length){
  for(const [prefix,lo,hi,defence] of [['低階',9,12,'27～42'],['',17,20,'56～67'],['高階',25,27,'68～79']]){
   const attrs=available.filter(m=>['Strength','Dexterity','Intelligence'].includes(m.group)&&m.min===lo&&m.max===hi)
   if(attrs.length){
    const name=prefix+'無限精髓'
    add('attribute-'+lo,name+' · 魔法升稀有',qty(name),'力量、敏捷或智慧隨機一條，實際出現後再選。',{
     choices:attrs.map(m=>({label:'已出現 '+m.text,reason:'依實物進階說明確認後綴與階級。',next:{...s,rarity:'rare',mods:[...mods,{...m}]}})),
     warning:'只列詞池中吻合的數值區間。若沒有相符選項請重新匯入。'})
   }
   if(armour&&cap.P>0){
    const n=prefix+'強化精髓'
    add('defences-'+lo,n+' · 魔法升稀有',qty(n),'提升本件防禦 '+defence+'%。依底材核對護甲、閃避及能量護盾。',{warning:'先確認前綴未有同組防禦詞。'})
   }
  }
 }
 if(!rare){
  for(const k of primarySides){
   const omen=spin[k]+'煉金之兆'
   if(!special&&!mods.some(protects))add('alchemy-'+k,omen+' → 點金石',{[omen]:1,'點金石':1},
    '升稀有並使'+suffix[k]+'數量達上限。請核對實際四詞，不能指定階級。')
  }
 }
 if((rare||magic)&&mods.length&&room){
  const currency=rare?'崇高石':'富豪石'
  for(const k of primarySides){
   const targets=available.filter(m=>m.side===k&&desired.some(g=>g.group===m.group&&!g.essence&&!g.veiled&&m.tier<=g.tier))
   if(!targets.length)continue
   const omen=spin[k]+(rare?'提升':'加冕')+'之兆'
   add('side-'+k,omen+' → '+currency,{[omen]:1,[currency]:1},'限定新增'+suffix[k]+'，可對應 '+targets.slice(0,3).map(m=>m.text).join('、')+'。未指定命中或階級。')
  }
  const tags=[...new Set(mods.flatMap(m=>m.tags||[]))].filter(t=>desired.some(g=>hasTag(g,t)&&available.some(m=>m.group===g.group)))
  if(tags.length){
   const omen=rare?'均勻喜悅之兆':'均勻加冕之兆'
   add('homogenise',omen+' → '+currency,{[omen]:1,[currency]:1},'增加與現有詞同類的詞。目標與現有詞共用 '+tags.join('、')+'，仍須核對遊戲允許的類型。')
  }
  if(rare&&room>=2)add('double','大幅提升之兆 → 崇高石',{'大幅提升之兆':1,'崇高石':1},
   '尚有 '+cap.P+' 前 '+cap.S+' 後空位，一次隨機新增兩詞。',{warning:'可能同時塞滿兩格，先保留精髓與褻瀆所需的位置。'})
 }
 if(rare&&mods.length){
  if(unlocked&&mutable.every(m=>Number.isInteger(m.level)&&m.level>0&&!reveal(m)&&!m.essence)){
   const min=Math.min(...mutable.map(m=>m.level)),lowest=mutable.filter(m=>m.level===min)
   add('whittle','削切之兆 → 混沌石',{'削切之兆':1,'混沌石':1},
    '最低詞等 '+min+'。按詞綴等級移除後再隨機加詞，不能用 T 級排序。',{warning:warnRemove(lowest)})
  }
  for(const k of sides.filter(safeSide)){
   const victims=onSide(k),n=spin[k]+'廢止之兆'
   add('annul-'+k,n+' → 無效石',{[n]:1,'無效石':1},'只移除'+suffix[k]+'中的一條。破裂詞已排除。',{
    warning:warnRemove(victims),...(victims.length===1?{next:remove(victims[0])}:
    {choices:victims.map(m=>({label:'已移除 '+display(m),next:remove(m)}))})})
   const erase=spin[k]+'抺除之兆'
   add('erase-'+k,erase+' → 混沌石',{[erase]:1,'混沌石':1},'移除端限定'+suffix[k]+'，新增端仍為隨機。',{warning:warnRemove(victims)})
  }
  if(unlocked&&mutable.length>=2)add('annul-two','大幅廢止之兆 → 無效石',{'大幅廢止之兆':1,'無效石':1},
   '一次移除兩條可變動詞。',{warning:warnRemove(mutable),...(mutable.length===2?{next:{...s,mods:mods.filter(m=>m.fracture)}}:{})})
  const canFracture=mods.filter(m=>!reveal(m))
  if(canFracture.length>=4&&!specialMark&&!mods.some(m=>m.fracture))add('fracture','破裂石 · 核對命中詞',{'破裂石':1},
   '褻瀆詞已排除。請在遊戲使用後，選擇實際出現破裂標記的詞。',{
    warning:'隨機鎖定，不能重新指定。若標記不符請改用實物匯入。',
    choices:canFracture.map(m=>({label:'破裂 '+display(m),next:{...s,mods:mods.map(x=>x===m?{...x,fracture:true}:x)}}))})
  // 左右旋結晶限制精髓或熔劑的移除端，不假設同樣適用合金。
  function replace(name,side,text,alloy=false){
   const canFit=k=>!side||cap[side]>0||k===side
   if(!mutable.length)return
   const direct=unlocked&&mutable.every(m=>canFit(m.side))
   if(alloy&&!direct)return
   const k=direct?'':sides.find(x=>safeSide(x)&&canFit(x))
   if(!direct&&!k)return
   const omen=k?spin[k]+'結晶之兆':''
   const selection=k?onSide(k):mutable
   add('replace-'+name,(omen?omen+' → ':'')+name+(side?' · '+suffix[side]:''),
    omen?{[omen]:1,[name]:1}:qty(name),'先移除一詞，再加入'+(side?suffix[side]:'')+'。'+text,
    {warning:warnRemove(selection)})
  }
  if(!veiled.length&&!specialMark&&!mods.some(m=>m.group==='AbyssTargetMod')&&!/^Trap/.test(type))
   replace('深淵精髓','','得到深淵領主印記。下次褻瀆會消耗印記，換成高一階未揭露詞。')
  if((type==='Ring'||type==='Amulet')&&!mods.some(m=>m.fracture||m.group==='LocalMaximumQuality'))
   replace('裂痕精髓','P','新增破裂工藝詞，最大品質 +20%。仍須另補品質。')
  if(type==='Amulet'&&!mods.some(m=>m.group==='EssenceDisplayAttributesIncrease'))
   replace('完美無限精髓','S','力量、敏捷或智慧其中之一提高 7～10%。')
  if(type==='Body Armour')replace('譫妄精髓','P','隨機配置一個核心天賦，可能改變角色機制。')
  for(const [name,rows] of alloys){
   const key=[type,...classes].find(k=>Object.hasOwn(rows,k))
   if(key)replace(name,rows[key][0],rows[key].slice(1)+'。',true)
  }
  if(!unlocked&&mutable.length)add('guard','保詞限制',{},'已隱藏會隨機移除保留詞的工藝。結晶預兆只限制熔劑、完美或腐化精髓的移除位置，不套用到合金。')
 }

 if(rare&&veiled.length===1){
  const m=veiled[0]
  if(!m.fracture&&!protects(m))add('light','光明之兆 → 無效石',{'光明之兆':1,'無效石':1},
   '僅一條褻瀆詞，移除 '+display(m)+'，騰出一格'+suffix[m.side]+'。',{next:remove(m)})
  else add('veil-guard','保留現有褻瀆詞',{},'已標為保留，請勿使用光明之兆移除。')
 }else if(rare&&!veiled.length&&mods.length&&!specialMark){
  const bone=jewel?'鎖骨':armour?'肋骨':'顎骨'
  const choices=['保存良好的'+bone]
  if(level<=64)choices.unshift('破碎的'+bone)
  if(level>=40)choices.push('古老的'+bone)
  if(jewel)choices.push('畸變的鎖骨')
  const main=(level>=40?'古老的':'保存良好的')+bone
  if(room||unlocked){
   const warning=room?'加入未揭露詞後前往靈魂之井，三選一再匯入。':'滿詞會替換現有詞。'+warnRemove(mutable)
   for(const name of choices)add('bone-'+name,name+' · 褻瀆',qty(name),
    name.startsWith('古老')?'最小詞等 40，不能保證高階。':name.startsWith('畸變')?'有機會出現異界詞。':
    name.startsWith('破碎')?'限物品等級 64 以下。':'一般褻瀆，依實際揭露選擇。',{warning})
   for(const side of (room?primarySides:[])){
    const n=spin[side]+'死靈術之兆'
    add('veil-'+side,n+' → '+main,{[n]:1,[main]:1},'限定加入'+suffix[side]+'。若要再看一次揭露選項，先備好深淵迴響之兆。',{warning})
   }
   if(!armour&&type!=='Quiver'&&level>=65&&room){
    for(const [family,n] of [['ulaman','領主之兆'],['amanamu','諸侯之兆'],['kurgal','黑血者之兆']]){
     const targets=desired.filter(m=>m.veiled&&cap[m.side]>0&&
      (hasTag(m,family+'_mod')||m.id?.toLowerCase().includes(family)))
     if(targets.length)add('veil-'+family,n+' → '+main,{[n]:1,[main]:1},
      '限定深淵領主類別，類內隨機。目標 '+list(targets)+'。',{warning})
    }
   }
   add('echo','深淵迴響之兆 · 揭露前',{'深淵迴響之兆':1},'在揭露前啟用，下一次揭露可重骰一次。保留前先核對三個選項與目標。')
  }else add('veil-full','褻瀆前先騰出空位',{},'裝備已滿詞，直接褻瀆可能替換保留詞。')
 }
 if(magic||rare){
  const elements={FireResistance:['火焰','烈火熔劑'],ColdResistance:['冰冷','冰寒熔劑'],LightningResistance:['閃電','碎雷熔劑'],ChaosResistance:['混沌','虛空熔劑']}
  for(const [key,[element,name]] of Object.entries(elements)){
   const from=mutable.filter(m=>Object.hasOwn(elements,m.group)&&m.group!=='ChaosResistance'&&m.group!==key)
   if(!from.length||from.some(protects)||mods.some(m=>m.group===key))continue
   add('flux-'+key,name+' · 轉'+element+'抗性',qty(name),key==='ChaosResistance'?'依熔劑對照表轉為混沌抗性，數值區間會變動。例如 21–25% 元素抗性對應 16–19% 混沌抗性。':'將一條可轉換元素抗性換成同數值的'+element+'抗性。',{
    warning:'先確認實物屬單抗且可轉換。候選 '+list(from)+'。轉換後重讀實際階級。'})
  }
 }
 qualityActions(s,type,classes,add,desired,room,cap)
 if(classes.includes('martial')||armour||type==='Wand'||type==='Staff'){
  const sockets=s.sockets??s.socketCount
  if(!Number.isInteger(sockets)||!Number.isInteger(s.socketLimit)||sockets<s.socketLimit)
   add('socket','巧匠石 · 檢查增幅槽',{'巧匠石':1},'先檢查已開槽數、底材上限與卓越額外槽。確認未滿才用一顆，增加一個符文槽。')
 }
 if(rare&&mods.length){
  if(mods.some(m=>!m.fracture&&m.min<m.max)&&!mods.some(protects)){
   add('divine','神聖石 · 變動數值',{'神聖石':1},
    '核對可變動的數值區間。'+list(mods.filter(m=>!m.fracture&&m.min<m.max))+'。',
    {warning:'高數值也可能被洗低。按下前先記下現況，使用後重讀實物。'})
  }
  if(!special&&!runes.has(base)&&!specialMark){
   add('blessed','祝福之兆 → 神聖石',{'祝福之兆':1,'神聖石':1},'只重骰固定詞綴。先在進階說明確認底材具有可變動的固定數值，沒有範圍就略過。')
  }
  const done=goals.length&&!desired.length
  if(mods.some(m=>m.lock||m.mark||m.forgemark||m.season||m.genesis)){
   add('finish-guard','保詞中 · 暫緩汙染',{},'汙染可能改變整件裝備。保留標記無法阻止遊戲重鑄，請先核對風險。')
  }else{
   add('preview','悉妮蔻拉的髮絲 · 預覽收尾',{'悉妮蔻拉的髮絲':1},
    '昂貴底材可先預覽下一次通貨的實際結果，核對後再決定是否使用該通貨。',{warning:'任何物品變更都會移除預覽。'})
   const warning=(done?'':'尚未確認全部目標。')+'汙染後不能再依一般工藝加工。可能改壞現有成果，效果以實物為準。'
   add('vaal','瓦爾寶珠 · 最後收尾',{'瓦爾寶珠':1},'先完成品質、插槽、詞綴及數值。使用一次後立即停止，核對新附魔、詞綴與汙染狀態。',{warning})
   add('changed','腐化之兆 → 瓦爾寶珠',{'腐化之兆':1,'瓦爾寶珠':1},'要求發生改變，不保證變好，也不保證多一槽。',{warning})
   add('sanctify','聖化之兆 → 神聖石',{'聖化之兆':1,'神聖石':1},'只用在稀有裝備。先完成其他加工，再考慮聖化。',{warning:'聖化後停止一般打造，不能假設仍可重骰。'})
  }
 }
 return actions
}
