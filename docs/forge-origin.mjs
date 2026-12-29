// PoB 2 0.26.0 ModItem.lua 的 genesis_tree_* 來源按部位、詞族核對。
// 不可由 modTags 推斷分支：召喚物攻施速同時含 caster，殘留物詞沒有標籤。
const sources={
  ring:{
    gift:'圖章之胎贈',
    branches:[
      ['首次運作','施法',new Set([
        'ArcaneSurgeEffect','CurseEffectiveness','GlobalIncreaseSpellSkillGemLevel',
        'RemnantPickupRadiusIncrease','SpellAreaOfEffectPercent','SpellCriticalStrikeChance',
        'SpellCriticalStrikeMultiplier','SpellDamage','SpellManaCostEfficiency'
      ])],
      ['死墓埋手','召喚物',new Set([
        'MinionAttackSpeedAndCastSpeed','MinionCriticalStrikeChanceIncrease',
        'MinionCriticalStrikeMultiplier','MinionDamage','MinionElementalResistance','MinionLife'
      ])]
    ]
  },
  belt:{
    gift:'捆扎之胎贈',
    branches:[
      ['殘缺犧牲','施法',new Set([
        'CastSpeedDuringManaFlaskEffect','DamageRemovedFromManaBeforeLife','EnergyShield',
        'ManaRegeneration','RemnantGrantEffectTwiceChance','SpellCooldownRecovery',
        'SpellDamageDuringManaFlaskEffect'
      ])],
      ['腐屍之臭','召喚物',new Set([
        'GlobalIncreaseMinionSpellSkillGemLevel','MinionAreaOfEffect','MinionCommandSkillDamage',
        'MinionImmobilisationBuildup','MinionLife','MinionMovementSpeed','MinionReviveSpeed','OfferingDuration'
      ])]
    ]
  }
}

export const originLinks=[
  {title:'台服公告 · 裂痕與創生之樹',url:'https://pathofexile.tw/forum/view-thread/293372'},
  {title:'胎贈與巢血',url:'https://poe2db.tw/tw/Hiveblood'},
  {title:'創生之樹 · 部位與天賦',url:'https://poe2db.tw/tw/The_Genesis_Tree'},
  {title:'貪婪鎧甲 · 戒指詞綴',url:'https://poe2db.tw/tw/Grasping_Mail'}
]

export function forgeOrigin(mod,base){
  if(!mod?.genesis)return ''
  const name=String(base??'').trim()
  if(/(?:貪婪鎧甲|Grasping Mail)$/i.test(name))
    return '貪婪鎧甲可帶戒指詞綴。此特殊詞的胸甲取得條件尚待確認，僅供實物辨識，不列入普通打造。'
  const src=/(?:腰帶|負載重腰|Belt|Golden Obi)$/i.test(name)?sources.belt:
    /(?:戒指|之戒|深淵之記|Ring|Signet|Golden Hoop)$/i.test(name)?sources.ring:null
  const branch=src?.branches.find(([, ,groups])=>groups.has(mod.group))
  if(!branch)return '創生特殊詞的取得分支尚待確認，僅供實物辨識，不列入普通打造。'
  const [node,kind]=branch
  return '在裂痕收集巢血與「'+src.gift+'」，到黯焰修道院的創生之樹配置「'+node+'」再孵化，有機會出現額外'+kind+'詞。普通通貨無法補回，想保留請勾選保詞。'
}
