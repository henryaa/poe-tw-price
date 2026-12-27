// PoE 2 碑牌底材的共用、專屬及傳奇詞綴。數字是交易站 stat 代碼，不按「地圖」字樣推測。
const groups=[
  ['通用','Common',null,[
    2065500219,2306002879,2017682521,3873704640,3793155082,4142653832,
    1276056105,57434274,231864447,2777224821,689816330,1468737867,
    4279535856,3040603554,1825943485,395808938,3815617979,358129101,
    1352729973,3550168289,2839545956,267210597,588512487,3371085671
  ]],
  ['裂痕','Breach',2219129443,[2778285247,472809816,2889272422,2433436306,3762913035,2895378479,1210760818,2734787892,4104094246]],
  ['探險','Expedition',1714888636,[3039133122,1083387327,1640965354,3520418269,3963944561,1109460697,2905096233,1183698646,181823691,2852112245,3653794255,779964546,3871299443,144770454,2816104578]],
  ['譫妄','Delirium',3879011313,[3836551197,3226351972,3350944114,1769611692,3465791711,551040294,2323782229,3962960008,900933517,1084853859]],
  ['祭祀','Ritual',3166002380,[159726667,2282052746,1345835998,28208665,120737942,937291386,1031644647,3979184174,4219853180,1228222525,2500154144]],
  ['輻照','Irradiated',4041853756,[3418590244,2371108370,3271982291]],
  ['總督','Overseer',3376302538,[3240183538,3042527515,2162684861,775597083,1457896329,3860150265,4255069232,3119172063,2588474575,1458461453]],
  ['深淵','Abyss',2369421690,[944630113,243380454,664606484,2722831300,1070816711,4256531808,2890355696,2789248444,1710200734,3490187949,2741291867]],
  ['神廟','Temple',3035440454,[890040946,3294218801,1359775981,632698321,1940774881,3937291366,2514439422]]
]

// 交易詞庫部分數量只列單數。自選詞綴與貼上解析共用實際可變的數量。
const amounts={
  231864447:'地圖內含有額外的#個稀有箱子',
  1468737867:'地圖內含有額外的#個神殿',3042527515:'地圖內含有額外的#個神殿',
  395808938:'地圖內含有額外的#個精髓',2162684861:'地圖內含有額外的#個精髓',
  775597083:'地圖內含有額外的#個阿茲莫里魂靈',
  3762913035:'地圖內的不穩定裂痕會在穩定後生成#名額外稀有怪物',
  2734787892:'地圖內的裂痕巢穴擁有額外#波巢裔怪物',
  4104094246:'地圖內的不穩定裂痕會在計時器填滿後再過額外#秒才崩塌',
  3963944561:'地圖中前#名出土的符文怪物會是稀有怪物',
  1109460697:'地圖中的探險含有#個額外維里西姆守望',
  181823691:'地圖中的探險含有#個埋藏的保險箱',
  2852112245:'地圖中的探險含有#個瓦爾遺物',
  2323782229:'地圖內的譫妄迷霧在擊殺稀有怪物時會暫停#秒',
  120737942:'地圖內的祭祀神壇可以額外重骰#次'
}
export const tabletTerms=new Map()
const tabletAliases=[]
for(const [zh,en,implicit,explicit] of groups){
  const terms=[zh+'碑牌',en.toLowerCase()+'tablet']
  if(!implicit)for(const [name,ref] of groups.slice(1))terms.push(name+'碑牌',ref.toLowerCase()+'tablet')
  else tabletTerms.set('implicit.stat_'+implicit,{terms})
  for(const code of explicit){
    const id='explicit.stat_'+code,label=amounts[code]
    tabletTerms.set(id,{terms,label})
    if(label)tabletAliases.push([id,label])
  }
}

tabletAliases.push(
  ['explicit.stat_2839545956','地圖內含有額外的1個召喚法陣'],
  ['explicit.stat_1276056105','增加#%地圖內所獲取的金幣數量'],
  ['explicit.stat_3240183538','區域含有#個額外保險箱'],
  ['explicit.stat_3762913035',amounts[3762913035]+']'],
  ['explicit.stat_3653794255','探險擁有+#%滿溢機率含有額外一個維里西姆遺物','Expeditions have +#% Surpassing chance to contain an additional Verisium Remnant']
)

// 遊戲以正數呈現減少量，交易站以負數篩選同一代碼。
const reversible=new Set([2282052746,1345835998,3350944114,1210760818,1769611692].map(n=>'explicit.stat_'+n))

// 主解析器將這兩組的固定單數和可變數量視為同一條件，後備解析維持相同的任一符合查詢。
const alternatives=[
  ['explicit.stat_3240183538','explicit.stat_3040603554'],
  ['explicit.stat_3490187949','explicit.stat_1070816711'],
  ['explicit.stat_358129101','explicit.stat_775597083'],
  ['explicit.stat_1174954559','explicit.stat_3226351972']
]
export function tabletIds(id){
  return alternatives.find(group=>group.includes(id))||[id]
}

// 同一固定詞綴在遊戲與交易站的換行、單複數和次數尾字可能不同。
export function tabletVariants(maps){
  const rows=[...tabletAliases]
  for(const [id,zh,en] of maps){
    if(!tabletTerms.has(id))continue
    if(id.startsWith('implicit.')){
      const title=zh.split('剩餘')[0].trim()
      const titles=id==='implicit.stat_3376302538'?[title,'強化地圖的頭目']:[title]
      for(const name of titles)for(const tail of ['使用','使用次數'])
        rows.push([id,name+'\n剩餘#次'+tail])
      rows.push([id,en.replace(/use remaining/i,'uses remaining')])
    }else if(reversible.has(id)&&zh.includes('增加')){
      rows.push([id,zh.replace('增加','減少'),null,-1])
    }
  }
  return rows
}

// 鮮血祝聖僅國際服交易站列出。繁中為搜尋用譯名，英文沿用官方文字。
export const bloodMods=new Map([
  [3674114622,'無法用於狩獵場'],
  [3289741000,'地圖含有額外 # 名血縛盜賊流亡者'],
  [900830418,'含有額外 # 座羅米拉神殿'],
  [856054164,'地圖含有血縛餵食者'],
  [1987995822,'地圖內的精髓怪物為血縛怪物'],
  [4095432077,'召喚法陣受羅米拉控制'],
  [2392272770,'地圖內的保險箱召喚血縛稀有怪物'],
  [4103496559,'地圖內所有額外內容有機率受到 Sanguar 影響'],
  [2862642443,'地圖含有猩紅荒林'],
  [1592393706,'地圖含有黑鴉與荊棘野獸群'],
  [286272493,'地圖含有 Gorian 與蟲群'],
  [2771409108,'地圖含有 Xilozoma 與元素野獸群'],
  [1869653754,'地圖含有 Caedron 與野獸群'],
  [1269385073,'地圖含有 Zekoa 與四足猛獸群'],
  [2389318376,'地圖含有 Chetza 與變異野獸群'],
  [3289135505,'地圖含有 Karash 與蛛形怪物群'],
  [2331158889,'地圖含有沙行者與水生變異怪物群']
].map(([code,label])=>['explicit.stat_'+code,label]))

export function bloodVariants(entries){
  const rows=[]
  for(const [id,,en] of entries){
    if(!bloodMods.has(id))continue
    rows.push([id,en])
    if(id==='explicit.stat_3289741000')rows.push([id,'Map contains # additional Bloodbound Rogue Exiles'])
    if(id==='explicit.stat_900830418')rows.push([id,'Contains # additional Shrines to Romira'])
  }
  return rows
}

// 遊戲複製時會帶實際數量，交易站常只給單數範例。僅在碑牌解析中使用。
const englishRolls=[
  [1276056105,'#% increased Gold found in Map'],
  [231864447,'Map contains # additional Rare Chests'],
  [1468737867,'Map contains # additional Shrines'],[3042527515,'Map contains # additional Shrines'],
  [395808938,'Map contains # additional Essences'],[2162684861,'Map contains # additional Essences'],
  [358129101,'Map contains # additional Azmeri Spirits'],[775597083,'Map contains # additional Azmeri Spirits'],
  [3550168289,'Map is inhabited by # additional Rogue Exiles'],
  [2839545956,'Map contains 1 additional Summoning Circles'],
  [588512487,'Map has # additional random Modifiers'],
  [3371085671,'Unique Monsters have # additional Rare Modifiers'],
  [1458461453,'Map Bosses have # additional Modifiers'],
  [3762913035,'Unstable Breaches in Map spawn # additional Rare Monsters when Stabilised'],
  [2734787892,'Breach Hives in Map have # additional waves of Hiveborn Monsters'],
  [4104094246,'Unstable Breaches in Map take # additional seconds to collapse after timer is filled'],
  [3963944561,'The first # unearthed Runic Monsters will be Rare Monsters in Map'],
  [1109460697,'Expeditions contain # Additional Verisium Sentries in Map'],
  [1183698646,'Expeditions contain 1 Additional Bosses encased in ice in Map'],
  [181823691,'Expeditions contain # buried Strongboxes in Map'],
  [2852112245,'Expeditions contain # Vaal Relics in Map'],
  [2323782229,'Slaying Rare Monsters in Map pauses the Delirium Mirror Timer for # seconds'],
  [120737942,'Ritual Altars in Map allow rerolling Favours # additional times'],
  [3294218801,'# extra packs of Monsters around Vaal Beacons in Map'],
  [3350944114,'Delirium Fog in Map dissipates #% slower',-1],
  [2282052746,'Rerolling Favours at Ritual Altars in Map costs #% reduced Tribute',-1],
  [1345835998,'Deferring Favours at Ritual Altars in Map costs #% reduced Tribute',-1],
  [1210760818,'Breaches in Map have #% reduced Pack Size',-1],
  [1769611692,'Delirium Fog in Map applies #% reduced Deliriousness to Players',-1]
]
for(const [code,label,sign] of englishRolls)tabletAliases.push(['explicit.stat_'+code,label,null,sign])
