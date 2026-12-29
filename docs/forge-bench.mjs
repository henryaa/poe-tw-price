import {forgePool} from './forge-pool.mjs'
import {seasonMods} from './forge-season.mjs'

// 取自本機 2026-12-29 三件高價裝備試算，僅保留示範所需的詞條。裝備名稱不是賣家名稱。
export const caseNames=['沙誓便鞋','赤紅項鍊','惡毒長袍']
const samplePrices={'神聖石':799,'崇高石':1,'高階崇高石':18.8,'完美崇高石':4.27*799,
 '削切之兆':6.56*799,'混沌石':30.4,'高階混沌石':77,'完美混沌石':6.05*799,'光明之兆':18*799,'無效石':351,
 '虛空熔劑':83.6,'左旋提升之兆':18.9,'右旋提升之兆':13.4,'右旋廢止之兆':8.16*799,'左旋廢止之兆':9.08*799,
 '右旋抺除之兆':9.4*799,'左旋抺除之兆':11.1*799}
const cases=[
 {type:'Boots',level:84,goals:[['MovementVelocity',1],['LocalEnergyShield',2],['LocalEnergyShieldPercent',2],
   ['FireResistance',2],['LightningResistance',3],['ChaosResistance',1]],
  note:'對照移速 35%、兩條能盾、火抗、電抗與 T1 混抗。達標不要求同一擲值或符文。苦痛涼靴取自 17:45 補查，統一按 14:41 匯率演算。',
  rows:[
   [20,'昏暗 涼靴',82,[['破裂','+43最大能量護盾','P2'],['破裂','+42%火焰抗性','S1'],['一般','增加35%移動速度','P1'],['一般','+17%冰冷抗性','S6'],['一般','+34%閃電抗性','S3'],['褻瀆','增加91%能量護盾','P2']]],
   [95,'災變 涼靴',84,[['一般','增加35%移動速度','P1'],['一般','增加86%能量護盾','P2'],['一般','+37%火焰抗性','S2'],['一般','+33%閃電抗性','S3'],['一般','+27%混沌抗性','S1'],['褻瀆','+46最大能量護盾','P2']]],
   [30,'苦痛 涼靴',82,[['破裂','無法被冰凍','S1'],['一般','增加35%移動速度','P1'],['一般','+52最大能量護盾','P1'],['一般','+32%閃電抗性','S3'],['一般','+25%混沌抗性','S1'],['褻瀆','增加100%能量護盾','P1']]]
  ]},
 {type:'Amulet',level:82,goals:[['GlobalIncreaseSpellSkillGemLevel',1],['BaseSpirit',2],['GlobalEnergyShieldPercent',1],['SpellDamage',3]],
  note:'自用版取四條核心詞，精魂下限 43。100 D 範例另有全抗與魔力補償，未計入目標。',
  rows:[
   [10,'怒火 寶符',82,[['一般','增加49%最大能量護盾','P1'],['一般','+45精魂','P2'],['一般','+3全部法術技能等級','S1'],['一般','+32點力量','S1'],['一般','+30點敏捷','S2'],['褻瀆','增加13%偏斜值','P1']]],
   [100,'心靈 護鏈',79,[['一般','增加33%法術傷害','P3'],['一般','增加50%最大能量護盾','P1'],['一般','+50精魂','P1'],['一般','+3全部法術技能等級','S1'],['一般','+16%全元素抗性','S2'],['一般','承受的14%傷害補償為魔力','S4']]]
  ]},
 {type:'Body Armour',level:82,goals:[['MaximumEnergyShieldAsPercentageOfLife',1],['LocalEnergyShield',1],['LocalEnergyShieldPercent',1],
   ['LocalIncreasedEnergyShieldAndBase',2],['ChaosResistance',3]],
  note:'自用版比較血鍛、三條能盾與混抗。雙破裂款無法再補目標款的火抗。虛空熔劑轉換按區間核對。',
  rows:[
   [20,'符紋 隱袍',80,[['破裂','減少59%你身上的點燃持續時間','S1'],['破裂','獲得等同於最大生命9%的額外最大能量護盾','S1'],['一般','+93最大能量護盾','P1'],['一般','增加107%能量護盾','P1'],['一般','+24%冰冷抗性','S5'],['褻瀆','+23最大能量護盾','P2',60,'執政官的','21','25'],['褻瀆','增加37%能量護盾','P2',60,'執政官的','33','38']]]
  ]}
]
export function scoutExample(index,data){
 const {type,level,goals,note,rows}=cases[index],base=caseNames[index]
 const mods=[...forgePool(data,base,level),...seasonMods(type,level,base)]
 const target={type,level,base,mods:[],rarity:'rare',weights:{},prices:{},goals:goals.map(([group,tier])=>{
  const goal=mods.find(m=>m.group===group&&m.tier===tier)
  if(!goal)throw Error('示範詞池已更動。')
  return goal
 })}
 const scope={sample:true,prices:{...samplePrices},rows:rows.map(([amount,name,l,lines])=>({
  amount,units:1,currency:'divine',item:{base,baseType:base,name,rarity:'Rare',ilvl:String(l),flags:lines.some(x=>x[0]==='破裂')?['破裂']:[],properties:[],
   mods:lines.map(([label,text,tier,level,name,min,max])=>({label,text,tier,...(name?{source:'desecrated',details:[{tier,name,level,magnitudes:[{min,max}]}]}:{})}))}
 }))}
 return {target,note,scope}
}
