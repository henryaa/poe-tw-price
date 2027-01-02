// 套用於 expandDrops 合併後的圖鑑。只填補舊的籠統註記，保留後續已核實的資料。
// 版本依據 https://poe2db.tw/us/Version_1.0.0 與 https://poe2db.tw/us/Version_0.4.0
// 其他狀態依 PoE2DB 同名物品的 Acquisition 或掉落註記。缺少取得證據不推定為地圖掉落。
const labels={
 "ritual":["祭祀預兆（停止掉落）","Ritual omens (disabled)"],
 "vision":["遠見符文（停用）","Vision Runes (disabled)"],
 "abyss":["深淵骨骸（停止掉落）","Abyssal Bones (disabled)"],
 "tablet":["探險碑牌（停止掉落）","Expedition Tablets (disabled)"],
 "inactive":["未實裝物品","Unavailable items"],
 "metal":["探險金屬（未實裝）","Expedition metals (unavailable)"],
 "sacrifice":["獻祭通貨（資料站標為未實裝）","Sacrifice orbs (listed as unavailable)"],
 "convention":["展會試玩獎品","Convention demo prizes"],
 "pending":["限定來源待查","Unverified sources"]
}
const origins=new Map()
function add(names,key,source,sourceEn){
  for(const name of names)origins.set(name,{group:'special_'+key,source,sourceEn})
}
add(["Omen of Chaotic Quantity","Omen of Chaotic Rarity","Omen of Chaotic Effectiveness","Omen of Chaotic Monsters"],'ritual',
  '1.0.0 起祭祀不再提供這種混沌石重骰換界石的預兆，現已無法取得。',
  "Removed in 1.0.0. This Ritual omen for rerolling Waystones with Chaos Orbs is no longer obtainable.")
add(["Perfect Vision Rune"],'vision',
  '1.0.0 起遠見符文已無法取得。舊版匠鍛符文升級法不列為現季取得途徑。',
  'Vision Runes are unavailable as of 1.0.0. The previous Masterwork Rune recipe is historical.')
add(["Greater Vision Rune","Lesser Vision Rune","Vision Rune"],'vision',
  '1.0.0 起遠見符文已無法取得。舊版三合一配方不列為現季取得途徑。',
  "Vision Runes became unobtainable in 1.0.0. The old three-to-one recipe is historical.")
add(["Preserved Vertebrae"],'abyss',
  '深淵的換界石用骨骸，0.4.0 起停止掉落。',
  "This Abyssal Bone for Waystones stopped dropping in 0.4.0.")
add(["Omen of Homogenising Coronation","Omen of Homogenising Exaltation"],'ritual',
  '0.4.0 起停止掉落，既有存貨仍可使用。',
  "Drops were disabled in 0.4.0. Existing copies remain usable.")
add(["Forgotten By Time"],'tablet',
  '0.5.0 起暫停掉落，編年史仍標示停用。',
  "This Expedition Tablet was disabled in 0.5.0 and is still listed as drop disabled.")
add(["Bloodstone of Sevira"],'inactive',
  '編年史標為未實裝。勿與瑟薇拉的血瓶混淆。',
  "Listed as unavailable in game. Distinct from Bloodvial of Sevira.")
add(["Cartographer's Chisel"],'inactive',
  '編年史將此製圖釘列為未實裝，無法在《流亡黯道 2》刷取。',
  "The PoE 2 entry is marked unavailable in game.")
add(["Corrupted Verisium","Founders Verisium","Mutated Verisium"],'metal',
  '編年史標為未實裝，不列為探險怪物或首領掉落。',
  "Listed as unavailable in game. No Expedition monster or boss farm applies.")
add(["Brutal Orb of Sacrifice","Profane Orb of Sacrifice","Royal Orb of Sacrifice"],'sacrifice',
  '編年史舊資料標為未實裝，不套用阿茲里寶庫同系列通貨的掉落條件。',
  "Archived records mark this variant as unavailable in game. No Atziri treasury drop is verified.")
add(["Red Packet"],'inactive',
  '編年史標為未實裝，無台服掉落途徑。',
  "Listed as unavailable in game. No Taiwanese realm drop is documented.")
add(["Warding Rune of Bravado"],'pending',
  '待查。僅有舊版胸甲符文資料，現行維金殘片配方表查無此名，缺符文組合及取得紀錄。',
  "Unverified. An older body armour rune entry exists, but no current Verisium Remnant combination or reward is confirmed.")
add(["Coalesced Essence"],'pending',
  '待查。僅查到 MoltenLump 資料與任務圖示，未確認任務名稱、交付角色或掉落區域。',
  "Unverified. The MoltenLump record has a quest icon but no confirmed quest, NPC or drop area.")
add(["Convention Treasure"],'convention',
  '展會試玩用的領獎提示，獎品依活動而異。物品說明要求向現場工作人員領取，未查到台服一般掉落途徑。',
  "A convention demo prize notice. The item directs winners to demo staff. No regular Taiwan realm drop is documented.")
add(["Fortified Orb of Sacrifice"],'sacrifice',
  'Pathofexile.gg 將此變體列為無法取得，未查到官方掉落說明。請勿套用其他獻祭通貨的神廟獎勵條件。',
  "Pathofexile.gg lists this variant as unavailable. No official Temple reward source has been confirmed.")

export function specialOrigins(data){
  const groups=[...data.groups],known=new Set(groups.map(g=>g.key))
  const items=data.items.map(item=>{
    if(item.group!=='other_restricted'||(item.source!=='其他機制 / 專屬地圖限定掉落'&&item.en!=='Perfect Vision Rune'))return item
    const origin=origins.get(item.en)
    if(!origin||item.en==='Forgotten By Time'&&item.category!=='tablet')return item
    const key=origin.group
    if(!known.has(key)){
      const [tw,en]=labels[key.slice('special_'.length)]
      groups.push({key,tw,en,entry:''})
      known.add(key)
    }
    return {...item,...origin}
  })
  return {...data,items,groups}
}
