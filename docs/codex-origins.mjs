// 僅細分原圖鑑有明確取得方式的限定來源。保留交易名、底材、順序與機率欄位。
// 配方依 codex-unique.json，族裔輔助依 codex-gems.json；同名不同版本必須看原來源。
const groups={
 runeforged:['符文鍛造 · 符鍛裝備','Runeforging · Runeforged','依條目準備傳奇、維里西姆與徽記'],
 runemastered:['符文鍛造 · 符煉裝備','Runeforging · Runemastered','確認配方指定的原底材與徽記'],
 starlit:['符文鍛造 · 星耀礦石','Runeforging · Starlit Ore','使用配方指定的星耀礦石'],
 aldur_legacy:['阿德爾的傳承','Aldur’s Legacy','將阿德爾的傳承放入指定傳奇的插槽'],
 masterwork:['匠鍛符文升級','Masterwork Rune','用匠鍛符文升級已鑲嵌的高階符文'],
 destabilise:['核心擾亂器','Core Destabiliser','改造靈魂核心，有摧毀風險'],
 stone_circle:['艾茲麥巨石','The Ezomyte Megaliths','完成艾茲麥巨石遭遇'],
 essence_prison:['精髓封印怪物','Essence monsters','在異界地圖釋放並擊敗精髓怪物'],
 corrupt_essence:['汙染精髓遭遇','Corrupted Essences','釋放前對含完美精髓的封印使用瓦爾寶珠'],
 azmeri_spirit:['阿茲莫里魂靈附身','Azmeri Spirit possession','追蹤魂靈，擊敗被附身的怪物'],
 bloodbound_feeder:['狩獵場 · 血縛吞噬者','Hunting Grounds · Bloodbound Feeder','地圖須有血縛吞噬者詞綴'],
 omen_altar:['翠綠荒林 · 預兆祭壇','Viridian Wildwood · Omen Altar','尋找荒林中的預兆祭壇'],
 salvage_bench:['拆解台 · 品質與插槽','Salvage Bench','拆解符合條件的裝備'],
 disenchant:['城鎮商人 · 分解裝備','Disenchanting','找提供分解服務的商人'],
 jado_gifts:['賈多 · 神秘饋贈','Jado’s Spycraft · Mysterious Gifts','啟用賈多的神秘饋贈'],
 contamination:['輿圖 · 億萬年的汙染','Eons of Contamination','配置輿圖天賦後進入 70 級以上區域'],
 domination:['輿圖 · 億萬年的宰制','Eons of Domination','配置輿圖天賦後擊敗 70 級以上地圖頭目'],
 ancient_beacon:['神廟 · 古代信標','Ancient Beacon','完成 Ancient Beacon 遭遇'],
 albino_rhoa:['白化恐喙鳥','Albino Rhoa','尋找並擊敗白化恐喙鳥'],
 runic_chests:['探險 · 符文怪物與寶箱','Expedition · Runic monsters and chests','亦可向丹尼格購買'],
 farrow_rune:['法羅 · 注能魔力符文','Farrow · Infused Mana Rune','隱密神廟擊敗烏特雷後找法羅'],
 berek_altar:['阿茲莫里山脈 · 隱藏祭壇','Azmerian Ranges · Hidden Altar','獻祭三種貝雷克戒指'],
 dannig_rings:['丹尼格 · 傳奇戒指兌換','Dannig · Unique ring exchange','第四章完成東遊記後交付 60 枚傳奇戒指'],
 uhtred_boss:['飲星者．烏特雷','Uhtred, the Stardrinker','擊敗飲星者．烏特雷'],
 tul_esh:['裂痕 · 托沃與艾許','Breach · Tul and Esh','挑戰托沃與艾許的合體首領'],
 campaign_act2:['劇情 · 第二章','Campaign · Act 2','第二章區域掉落'],
 race_reward:['官方競速賽排名獎勵','Official race rewards','依官方競速賽排名規則取得'],
 guiding_palm:['引導之掌 · 瓦爾汙染','Guiding Palm · Vaal corruption','用瓦爾寶珠汙染指定版本的引導之掌'],
 disabled_drop:['已停用掉落','Drop disabled','目前無常規掉落途徑'],
 legacy_base:['舊版底材','Legacy base types','交易時核對新版與舊版底材'],
 flux_limit:['奇術熔劑 · 符文石等級限制','Thaumaturgic Flux · Runestone level restriction','低等級版本目前無常規掉落'],
 derelict_mansion:['廢棄宅邸 · 艾維琳與瓦爾洛奇','Derelict Mansion · Avelyne and Varloch','挑戰廢棄宅邸頭目'],
 sealed_vault:['封印的寶庫 · 馬茲里與伊查拉','Sealed Vault · Maztli and Ytzara','挑戰封印的寶庫頭目'],
 sacred_reservoir:['神聖水源地 · 札米爾','Sacred Reservoir · Zahmir','挑戰神聖水源地頭目'],
 jade_isles:['翠玉群島 · 瑪諾奇','The Jade Isles · Manoki','挑戰翠玉群島頭目'],
 styrn_boss:['阿德爾的墮道騎士．斯塔恩','Styrn, Fallen Knight of Aldur','擊敗阿德爾的墮道騎士．斯塔恩']
}
const bosses=[
 ['艾維琳','derelict_mansion'],['馬茲里','sealed_vault'],['札米爾','sacred_reservoir'],
 ['瑪諾奇','jade_isles'],['斯塔恩','styrn_boss'],['烏特雷','uhtred_boss']
]
const spirits={
 'Spring Hare':'春兔','Howling Ape':'嚎叫的猿猴','Raging Ox':'怒牛','Great Bear':'巨熊',
 'Winter Owl':'冬鴞','Ancient Serpent':'遠古蝮蛇','Frenzied Boar':'狂暴野豬','Noble Wolf':'高貴之狼',
 'Wild Cat':'野貓','Fabled Stag':'傳說公鹿','Cunning Fox':'狐狸'
}
const specific={
 '符文探求者之喚':['farrow_rune'],'儀式通道':['azmeri_spirit'],'元素之章':['berek_altar'],'智者織衫':['dannig_rings'],
 '烏特雷的聖杯':['uhtred_boss','擊敗飲星者．烏特雷取得。'],
 '夜墜':['tul_esh','擊敗裂痕中托沃與艾許的合體首領。'],
 '甲蟲噬咬':['campaign_act2'],'瑟雷的毅力':['starlit'],'半神的美德':['race_reward'],'幻夢者之掌':['guiding_palm'],
 '晦澀之鑰':['jado_gifts','啟用賈多的「神秘饋贈」後，稀有保險箱或傳奇怪物有機會掉落。'],
 '輻照碑牌':['contamination','配置「億萬年的汙染」後，可在區域等級 70 以上的地圖取得。'],
 '總督碑牌':['domination','配置「億萬年的宰制」後，擊敗區域等級 70 以上的地圖頭目。'],
 '神廟碑牌':['ancient_beacon','在古代信標（Ancient Beacon）遭遇中取得。'],
 '護甲片':['salvage_bench','在拆解台拆解有品質的防具。'],
 '磨刀石':['salvage_bench','在拆解台拆解有品質的軍用武器。'],
 '奧術蝕刻師':['salvage_bench','在拆解台拆解有品質的法杖、長杖或權杖。'],
 '工匠碎片':['salvage_bench','在拆解台拆解有插槽的軍用武器。'],
 '蛻變石碎片':['disenchant','向城鎮商人分解魔法物品。'],
 '機率碎片':['disenchant','可向城鎮商人分解傳奇物品取得。'],
 '富豪石碎片':['disenchant','可向城鎮商人分解稀有物品取得。'],
 'Bat Idol':['bloodbound_feeder','在有「血縛吞噬者」狩獵場詞綴的地圖中，擊敗受血縛吞噬者影響的怪物。'],
 '白化的羽毛':['albino_rhoa','擊敗白化恐喙鳥（Albino Rhoa）時掉落。'],
 '異域幣鑄':['runic_chests','擊敗探險符文怪物、開啟探險寶箱，或向丹尼格購買。']
}

function origin(i,names){
 const s=i.source
 if(!s||s==='其他機制 / 專屬地圖限定掉落')return
 if(s.startsWith('符文鍛造「'))return [i.base.startsWith('符鍛')?'runeforged':'runemastered']
 if(s.startsWith('台服交易站僅列舊版'))return ['legacy_base']
 if(s.includes('禁止掉落'))return ['disabled_drop']
 if(i.en==='Legacy of Kingsguard'&&s.startsWith('Was '))return ['disabled_drop','1.0 已停用「傳承．皇家衛甲」。以「阿德爾的傳承」轉化皇家衛甲是舊版配方。']
 if(s.startsWith('將「奧杜爾的遺產」')){
  const en=s.split('： ')[1]
  const original=names.get(en==='Horns of Bynden'?'Horns of Brynden':en)||en
  return ['aldur_legacy','將「阿德爾的傳承」鑲入傳奇裝備「'+original+'」，會摧毀原裝備並產生傳承符文。']
 }
 if(s.startsWith('使用大師符文')){
  const en=s.split('： ')[1].split(' （')[0]
  return ['masterwork','將「匠鍛符文」放入已鑲嵌「'+(names.get(en)||en)+'」的插槽來升級。']
 }
 if(s.includes('核心失穩器'))return ['destabilise','對靈魂核心使用「核心擾亂器」，有機會轉化取得，也可能摧毀原核心。']
 if(s.startsWith('艾茲麥巨石陣'))return ['stone_circle','完成艾茲麥巨石遭遇，從獎勵取得。']
 if(s.startsWith('擊殺異界精華'))return ['essence_prison','在異界地圖打開精髓封印，擊敗被囚禁的精髓怪物。']
 if(s.startsWith('瓦爾腐化完美'))return ['corrupt_essence','釋放怪物前用瓦爾寶珠汙染含完美精髓的封印，有機會轉為此精髓。']
 if(s.startsWith('any Azmeri'))return ['azmeri_spirit','追蹤任一阿茲莫里魂靈，擊敗被附身的怪物。']
 if(s.startsWith('Azmeri spirit-possessed')){
  const animal=s.split('Hunted by the ')[1]
  if(spirits[animal])return ['azmeri_spirit','追蹤阿茲莫里魂靈「'+spirits[animal]+'」（'+animal+'），擊敗其狩獵並附身的怪物。']
 }
 if(s.startsWith('翠綠荒林'))return ['omen_altar','在翠綠荒林尋找預兆祭壇，從祭壇獎勵取得。']
 if(s.includes('符文石等級限制'))return ['flux_limit','此等級的奇術熔劑受符文石等級限制，目前無常規掉落途徑。']
 if(s.startsWith('族裔輔助')){
  const key=bosses.find(([boss])=>s.includes(boss))?.[1]
  if(key)return [key,'族裔輔助 · '+(groups[key][0].includes(' · ')?'在'+groups[key][0].split(' · ')[0]:'')+'擊敗'+s.split(' · ')[1].replace('、','或')+'。']
 }
 return Object.hasOwn(specific,i.tw)?specific[i.tw]:null
}

export function refineOrigins(data){
 const names=new Map(data.items.filter(i=>i.matched&&i.en&&i.tw).map(i=>[i.en,i.tw]))
 const used=new Set()
 const items=data.items.map(i=>{
  if(i.group!=='other_restricted')return i
  const info=origin(i,names)
  if(!info)return i
  const [group,source=i.source]=info
  used.add(group)
  return {...i,group,source}
 })
 const out=data.groups.filter(g=>g.key!=='other_restricted'||items.some(i=>i.group===g.key))
 const existing=new Set(out.map(g=>g.key))
 for(const [key,[tw,en,entry]] of Object.entries(groups)){
  if(used.has(key)&&!existing.has(key))out.push({key,tw,en,entry})
 }
 return {...data,items,groups:out}
}
