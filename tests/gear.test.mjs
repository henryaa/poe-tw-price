import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {equipmentData,gearFromText,gearFromListing,compareEquipment,chooseSlot,physicalHit,simulate,briefMath} from '../docs/equipment.mjs'
import {archiveRole,changes,characterName,normalizeProfile,parseProfile} from '../docs/profiles.mjs'
const file=async path=>JSON.parse(await readFile(new URL(path,import.meta.url)))
const db=equipmentData(await file('../docs/data/equipment.json'))
const fixtures=await file('./fixtures/poe2.json')
const gear=(t,g=2)=>gearFromText(t,g,db)
const reference=prefix=>gear(fixtures.find(x=>x.name.startsWith(prefix)).text)
const spear=reference('spear-rare'),boots=reference('boots-rare'),helm=reference('helmet-rare')
const ring=(text,g=2)=>gear('物品種類: 戒指\n稀有度: 稀有\n測試 戒指\n藍玉戒指\n--------\n物品等級: 80\n--------\n'+text,g)
const pob='Rarity: RARE\nTest Bow\nHeavy Bow\nQuality: 10\nItem Level: 80\nImplicits: 0\n100% increased Physical Damage\nAdds 5 to 15 Physical Damage\nAdds 10 to 20 Cold Damage\n20% increased Attack Speed'
const old=gear(pob)
test('物理與元素分開計算，面板已包含本機詞綴與品質',()=>{
  assert.deepEqual([spear.stats.physicalDps,spear.stats.elementalDps,spear.stats.avg,spear.stats.dps],[272,80.8,220.5,352.8])
  assert.equal(briefMath(spear,'dps'),'220.5 × 1.6')
  assert.equal(boots.stats.es,173)
  assert.equal(helm.stats.es,528)
  assert.equal(helm.stats.ward,55)
})
test('雙抗、褻瀆、汙染附魔與裝備防禦不重複',()=>{
  assert.equal(boots.stats.lightning,51)
  assert.equal(boots.stats.chaos,16)
  assert.equal(helm.stats.chaos,25)
  assert.equal(helm.stats.mana,148)
  assert.equal(helm.stats.int,34)
})
test('二代 PoB 武器採底材、平傷、物理增加、品質、攻速，元素另計',()=>{
  assert.equal(old.stats.aps,1.38)
  assert.equal(old.stats.physicalDps,212.52)
  assert.equal(old.stats.elementalDps,20.7)
  assert.equal(old.stats.dps,233.22)
  assert.ok(old.estimated.includes('dps'))
  assert.ok(old.math.range.includes('110～198'))
})
test('PoB 防具還原基底，外加生命與抗性分開',()=>{
  const x=gear('Rarity: RARE\nWard\nWoven Cap\nQuality: 20\nImplicits: 0\n+54 to Evasion Rating\n20% increased Evasion Rating\n+100 to maximum Life\n+24% to Fire and Cold Resistances')
  assert.equal(x.stats.evasion,504)
  assert.equal(x.stats.life,100)
  assert.equal(x.stats.fire,24)
  assert.equal(x.stats.cold,24)
})
test('掛單讀取交易 API 的全形間隔與多個傷害區間',()=>{
  const x=gearFromListing({name:'驗算',baseType:'翱翔長矛',properties:['物理傷害　125-175','元素傷害　10-20、5-15','混沌傷害　4-6','每秒攻擊次數　1.5','暴擊率　5.5%'],mods:[{label:'一般',text:'增加100%物理傷害'}]},{item:{category:'Spear'},game:2},db)
  assert.equal(x.stats.dps,270)
  assert.equal(x.stats.crit,5.5)
  assert.equal(x.stats.physicalDps,225)
  assert.equal(x.stats.elementalDps,37.5)
  assert.equal(x.stats.chaosDps,7.5)
})
test('排除未鑑定與混貼的裝備，禁止跨代或錯位比較',()=>{
  assert.equal(gearFromListing({flags:['未鑑定'],mods:[{text:'+20最大生命'}]},{game:2},db),null)
  assert.equal(gear(pob+'\n未鑑定'),null)
  assert.equal(gear(pob+'\n'+pob),null)
  assert.throws(()=>compareEquipment(spear,boots))
  assert.throws(()=>compareEquipment(ring('+50最大生命',1),ring('+60最大生命')))
})
test('全抗疊加、抗性上限分流、左右戒和備用武器正確對應',()=>{
  const x=ring('+10% 全元素抗性 (implicit)\n+12(11-15)%火焰與冰冷抗性\n+1%最大冰冷抗性\n+35 最大生命\n+12 敏捷')
  assert.deepEqual([x.stats.fire,x.stats.cold,x.stats.lightning,x.stats.coldMax,x.stats.life,x.stats.dex],[22,22,10,1,35,12])
  assert.equal(chooseSlot(x,null,'Ring 2'),'Ring 2')
  assert.equal(chooseSlot(x,null,'Helmet'),'Ring 1')
  assert.equal(chooseSlot(old,{weapon:'II',items:{'Weapon 1 Swap':'item'}}),'Weapon 1 Swap')
})
test('符號與比例使用實際舊值，從零開始不捏造百分比',()=>{
  const all=compareEquipment(ring('+100最大生命'),ring('+140最大生命\n+24%閃電抗性')).flatMap(([,rows])=>rows)
  const life=all.find(x=>x.key==='life'),light=all.find(x=>x.key==='lightning')
  assert.deepEqual([life.diff,life.pct,light.diff,light.pct],[40,40,24,null])
})
test('兩代依單擊量計算護甲，物理減傷上限與輸入驗證',()=>{
  assert.equal(physicalHit(1,5000,1000).taken,500)
  assert.equal(physicalHit(2,5000,1000).taken,666.6667)
  assert.equal(physicalHit(2,200000,1000).taken,100)
  assert.equal(physicalHit(2,0,1000).taken,1000)
  assert.throws(()=>physicalHit(2,0,0))
  assert.throws(()=>physicalHit(1,-1,10))
})
test('換裝試算保留溢出抗性、不同上限與負抗，生命套用增量倍率',()=>{
  const a=ring('+30%火焰抗性\n+60最大生命'),b=ring('+10%火焰抗性\n+90最大生命\n+5%混沌抗性')
  const list=simulate(a,b,{life:1200,lifeFactor:1.5,fire:92,fireCap:75,chaos:-20,hit:1000})
  const pair=k=>list.filter(x=>x.key===k).map(x=>[x.oldValue,x.newValue])[0]
  assert.deepEqual(pair('fire'),[75,72])
  assert.deepEqual(pair('fireHit'),[250,280])
  assert.deepEqual(pair('chaosHit'),[1200,1150])
  assert.deepEqual(pair('life'),[1200,1245])
  assert.equal(pair('armour'),undefined)
  assert.throws(()=>simulate(a,b,{life:1,lifeFactor:-2}))
})
test('攻擊點傷只套用一次，比例試算不自動假定技能 DPS',()=>{
  const a=ring('攻擊附加10至20火焰傷害'),b=ring('攻擊附加10至30冰冷傷害')
  assert.equal(a.stats.add,15)
  const base=simulate(a,b,{},spear)
  assert.equal(base.length,1)
  assert.equal(base[0].oldValue,376.8)
  assert.equal(base[0].newValue,384.8)
  assert.equal(simulate(a,b,{skillDps:3768},spear)[0].newValue,3848)
})
const raw={Role:{Name:'本機範例',Class:'測試',League:'標準模式',Level:72,WeaponSet:'I',Equipment:{'Weapon 1':pob+'\nUnique ID: ignore-me'},Skills:['範例 Lv.1 Q0'],Nodes:'1,,7,1,12',Stats:{Armour:'5000',Unknown:1}},SiteTime:'2026-06-06 16:20:00'}
test('靈鑑只接受有效欄位，去除識別碼、重複節點與多餘資料',async()=>{
  const p=await parseProfile(JSON.stringify(raw))
  assert.deepEqual(p.nodes,['1','7','12'])
  assert.equal(p.items['Weapon 1'],pob)
  assert.deepEqual(p.stats,{Armour:5000})
  assert.throws(()=>normalizeProfile({Role:{...raw.Role,Skills:[]}}))
  await assert.rejects(()=>parseProfile('{"Role":{}}'))
})
test('較舊來源、倒退等級、不同聯盟不覆蓋歷史，重複同步僅更新時間',()=>{
  const p=normalizeProfile(raw)
  const old=archiveRole(null,p)
  assert.equal(archiveRole(old,p).history.length,1)
  assert.throws(()=>changes(p,{...p,level:69}))
  assert.throws(()=>changes(p,{...p,league:'另一個聯盟'}))
  assert.throws(()=>changes(p,{...p,sourceTime:'2025-01-01 00:00:00'}))
  const next=archiveRole(old,{...p,items:{'Weapon 1':pob+'\\n+1 to Dexterity'},nodes:['1','3']})
  assert.equal(next.history.length,2)
  assert.deepEqual(next.last.changes,['主手','天賦'])
})
test('角色名稱、匯入連結只允許指定公開角色格式',()=>{
  assert.equal(characterName('https://poe2db.tw/tw/poe_build?name=Test_1'),'Test_1')
  for(const v of ['','https://example.test/tw/poe_build?name=test','https://poe2db.tw/x?name=hi','a@x','A/B'])assert.throws(()=>characterName(v))
})

test('匯出 PoB 2 時，繁中詞綴轉成對應英文並去除數值區間',()=>{
  assert.match(spear.engineItem,/Rarity: RARE\nXing Heng\nFlying Spear/)
  assert.match(spear.engineItem,/Adds 30 to 52 Fire Damage/i)
  assert.match(spear.engineItem,/176% increased Physical Damage/i)
  assert.ok(!spear.engineItem.includes('170-179'))
  assert.ok(boots.engineItem.includes('Quality: 20'))
})
test('攻速取位與固定版本引擎一致，直接複製的面板值優先',()=>{
  const bow=gear(pob.replace('20% increased Attack Speed','10% increased Attack Speed'))
  assert.equal(bow.stats.aps,1.26)
  const reported=gear(pob.replace('Implicits: 0','Attacks per Second: 1.27\nImplicits: 0'))
  assert.equal(reported.stats.aps,1.27)
})
test('PoB 2 比對數值錯位、無有效技能和無裝備時明示',async()=>{
  const {engineSummary}=await import('../docs/pob.mjs')
  const request={warnings:[],itemCount:1,slot:'Weapon 1',skill:'Skill'}
  const base={gearCount:1,skill:'Skill',Life:100,TotalDPS:120,Armour:120,count:1,items:{'Weapon 1':{dps:150}}}
  const after={...base,TotalDPS:150,Life:130,skill:'Default Attack'}
  const summary=engineSummary({before:base,after},request,spear,spear)
  assert.ok(!summary.rows.some(r=>r.key==='TotalDPS'))
  assert.ok(summary.rows.some(r=>r.key==='Life'&&r.diff===30))
  assert.ok(summary.warnings.some(s=>s.includes('武器 DPS不一致')))
  assert.throws(()=>engineSummary({before:base,after:{...base,items:{}}},request,spear,spear),/未被引擎裝上/)
})

test('匯入舊歷史不降級現裝，不混合不同角色、聯盟或未來資料',async()=>{
  const {mergeHistory}=await import('../docs/profiles.mjs')
  const p=normalizeProfile(raw),now=archiveRole(null,p)
  const past={...p,level:63,sourceTime:'2026-06-01 11:20:00'},future={...p,sourceTime:'2026-06-08 15:01:00'}
  const r=mergeHistory(now,[p,past,past,{...past,name:'別人'},{...past,league:'別處'},future])
  assert.equal(r.history.length,2)
  assert.equal(r.last.level,72)
  assert.equal(r.history[1].level,63)
  assert.deepEqual(r.last.changes,['等級 63 → 72'])
  assert.throws(()=>mergeHistory(now,[future]))
})
