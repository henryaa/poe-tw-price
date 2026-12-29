import test from 'node:test'
import assert from 'node:assert/strict'
import {treasure} from '../docs/forge-treasure.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {scoutExample} from '../docs/forge-bench.mjs'
import {listingState} from '../docs/forge-listing.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}

function sample(i){
 const {target,scope}=scoutExample(i,data)
 return listingState(scope.rows[0].item,data,special,target.base)
}
const base='憶念之戒',pool=forgePool(data,base,85)
const pick=(group,tier=1)=>pool.find(m=>m.group===group&&m.tier===tier)
const mana={...pick('IncreasedMana'),actual:'+179(165-179)最大魔力'}
const regen={...pick('ManaRegeneration'),actual:'增加65%魔力回復率'}
const ring={base,level:85,rarity:'rare',mods:[mana,regen]}

test('沙誓便鞋區分固定移速、T2 頂值與同階位置，保留原始實物',()=>{
 const s=sample(0),before=structuredClone(s)
 const t=treasure(s)
 assert.deepEqual(s,before)
 assert.ok(t.builds.includes('能盾跑圖流'))
 assert.match(t.rolls.join(' '),/T1 · 增加35%移動速度.*固定/)
 assert.match(t.rolls.join(' '),/T2 · 增加91%能量護盾.*80～91.*頂值/)
 assert.match(t.rolls[0],/43.*42～47.*20%/)
 assert.ok(t.reasons.some(s=>s.includes('優先查')))
 assert.ok(t.score>treasure({...s,mods:s.mods.slice(0,2)}).score)
})
test('赤紅項鍊法術、精魂與能盾搭配，召喚等級不能冒充法術等級',()=>{
 const s=sample(1)
 const t=treasure(s)
 assert.ok(t.builds.includes('精魂法術流')&&t.builds.includes('能盾法術流'))
 assert.match(t.rolls[0],/49.*80%/)
 assert.match(t.rolls[2],/\+3全部法術技能等級.*固定/)
 assert.doesNotMatch(t.rolls[5],/T1/)
 const minion=forgePool(data,s.base,s.level).find(m=>m.group==='GlobalIncreaseMinionSpellSkillGemLevel'&&m.tier===1)
 const alt=treasure({...s,mods:s.mods.filter(m=>!m.group.includes('SpellSkillGemLevel'))},minion)
 assert.ok(alt.builds.includes('精魂召喚流'))
 assert.ok(!alt.builds.some(b=>b.includes('法術')))
})

test('憶念之戒按新詞搭配與階級排序，不重複計分、不把未擲詞當頂值',()=>{
 const cast=pick('IncreasedCastSpeed'),t=treasure(ring,cast)
 assert.ok(t.builds.includes('大法師流')&&t.builds.includes('魔力堆疊流'))
 assert.ok(t.score>treasure(ring,pick('FireDamage')).score)
 assert.ok(t.score>treasure(ring,pick('IncreasedCastSpeed',2)).score)
 assert.deepEqual(t,treasure({...ring,mods:[...ring.mods,cast]},{...cast}))
 assert.match(t.rolls[0],/頂值/)
 assert.match(t.rolls[1],/55\.6%/)
 assert.match(t.rolls[2],/未擲值/)
 assert.ok(treasure(ring).score>treasure({...ring,mods:[{...mana,actual:'+165最大魔力'},regen]}).score)
 assert.doesNotMatch(t.reasons.join(' '),/倍率|成交|Ex|神聖石/)
})
test('催化劑不倒推原值，未受影響的抗性仍可比對，合計值與矛盾區間保留待核對',()=>{
 const fire={...pick('FireResistance'),actual:'+45%火焰抗性'}
 const t=treasure({...ring,qualityText:'品質 (魔力調節): +20%',mods:[mana,regen,fire]})
 assert.match(t.quality,/魔力調節.*20%.*催化劑/)
 assert.match(t.rolls[0],/179.*品質加成/)
 assert.doesNotMatch(t.rolls[0],/頂值/)
 assert.match(t.rolls[2],/頂值/)
 for(const m of [{...mana,merged:true},{...mana,actual:'+179(150-179)最大魔力'},{...mana,actual:'+215最大魔力'}]){
  const r=treasure({...ring,mods:[m]})
  assert.doesNotMatch(r.rolls[0],/頂值/)
  assert.match(r.rolls[0],/合計|待核對/)
 }
})
test('雙端點傷與複合詞逐一比對，部分頂值不列為全詞頂值',()=>{
 const damage={...pick('FireDamage'),actual:'攻擊附加29(25-29)至41(37-45)火焰傷害'}
 const t=treasure({...ring,mods:[damage]})
 assert.match(t.rolls[0],/29.*25～29.*頂值.*41.*37～45.*50%/)
 assert.doesNotMatch(t.reasons.join(' '),/頂值/)
 const robe=sample(2),hybrid=robe.mods.at(-1)
 assert.match(treasure(robe).rolls.at(-1),/23.*21～25.*50%.*37.*33～38.*80%/)
 const reverse={...hybrid,actual:'增加38(33-38)%能量護盾\n+25(21-25)最大能量護盾'}
 assert.equal(treasure({mods:[reverse]}).rolls[0].match(/頂值/g).length,2)
})
test('空件不憑空估值，全池分支都輸出有界分數，火抗不能當火傷',()=>{
 assert.equal(treasure({base,mods:[]}).score,0)
 for(const m of pool){
  const t=treasure(ring,m)
  assert.ok(Number.isInteger(t.score)&&t.score>=0&&t.score<=100)
 }
 const alt=treasure({base,mods:[pick('FireResistance'),pick('IncreasedCastSpeed')]})
 assert.ok(!alt.builds.includes('元素施法流'))
})
