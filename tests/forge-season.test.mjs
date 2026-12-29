import test from 'node:test'
import assert from 'node:assert/strict'
import {seasonActions,seasonLinks,seasonMods} from '../docs/forge-season.mjs'
import {bloodRows} from '../docs/forge-season-data.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {readForgeItem} from '../docs/forge-item.mjs'
import special from '../docs/data/forge-special.json' with {type:'json'}
import {protectTransition,revealOptions} from '../docs/forge-guide.mjs'
import data from '../docs/data/forge.json' with {type:'json'}

const base='憶念之戒',pool=forgePool(data,base,81)
const pre=pool.find(m=>m.side==='P'&&m.level===1)
const suf=pool.find(m=>m.id==='Intelligence1')
const ring={base,type:'Ring',level:81,rarity:'rare',quality:7,mods:[pre,suf],goals:[]}
const get=(s,material)=>seasonActions(s,pool).find(a=>a.needs[material])
const bench=s=>seasonActions(s,pool).find(a=>a.id==='season:reveal')
const blood=(type,base)=>seasonMods(type,81,base).filter(m=>m.bloodforged)

test('三種部位的普通、高階、完美、升級材料分開，物等 35、50、64 的兩側正確',()=>{
 for(const [type,...materials] of [
  ['Ring','朱紅金錠','燦燿金錠','永恆金錠','腥紅潤油'],
  ['Belt','鮮紅皮革','無救皮革','不死皮革','腥紅絲綢'],
  ['Quiver','腥紅鐵錠','緋紅鐵錠','君王鐵錠','腥紅樹脂']
 ]){
  for(const level of [34,35,36,49,50,64,65,81]){
   const s={...ring,type,level}
   assert.deepEqual(materials.map(k=>!!get(s,k)),[level<=64,level>=35,level>=50,level<=35])
  }
 }
 assert.ok(!get({...ring,type:'Quiver'},'科馬凱的血瓶'))
 assert.ok(!get({...ring,type:'Belt'},'艾爾德拉的血瓶'))
 assert.ok(!get({...ring,level:64},'瑞瑟瓦的血瓶'))
 assert.ok(get({...ring,level:65},'瑞瑟瓦的血瓶'))
})

test('保詞、褻瀆、未辨識與已有破裂狀態不得冒險標記',()=>{
 for(const m of [{lock:true},{desecrated:true},{veiled:true},{fracture:true}]){
  assert.deepEqual(seasonActions({...ring,mods:[{...suf,...m}]},pool),[])
 }
 for(const props of [{unknown:['?']},{level:0},{corrupted:true},{rarity:'unique'},{mods:[pre,pre]},
   {mods:[pre,{...suf,fracture:true}]}])assert.deepEqual(seasonActions({...ring,...props},pool),[])
 const s={...ring,mods:[{...pre,lock:true},suf]}
 for(const a of seasonActions(s,pool))assert.ok(protectTransition(s,a.next))
})

test('多標記同時揭露，保留原始狀態及唯一 ID，不提供部分破裂的下一手',()=>{
 const original=structuredClone(ring)
 const one=get(ring,'永恆金錠').next
 assert.equal(one.mods[0].grade,2)
 assert.equal(one.mods[0].tradeId,'explicit.forgemarked|9')
 const reveal=bench(one)
 assert.equal(reveal.next,undefined)
 assert.ok(reveal.choices.length>0)
 for(const {next} of reveal.choices){
  assert.ok(next.mods[0].fracture&&next.mods[0].lock&&next.mods[0].side==='P')
  assert.ok(protectTransition(one,next))
  assert.equal(next.quality,7)
 }
 const two=get(one,'燦燿金錠').next
 assert.notEqual(two.mods[0].group,two.mods[1].group)
 assert.equal(bench(two).next,undefined)
 assert.equal(bench(two).choices,undefined)
 assert.deepEqual(original,ring)
})

test('低物等保留原詞，升一階且不能超出物等、不能把找不到的詞當成已升階',()=>{
 const s={...ring,level:35}
 const first=get(s,'腥紅潤油').next
 const second=get(first,'腥紅潤油').next
 const next=bench(second).next
 next.mods.forEach((m,i)=>{
  assert.ok(m.fracture&&m.lock&&m.level<=35)
  assert.equal(m.group,s.mods[i].group)
  assert.equal(m.tier,s.mods[i].tier-1)
 })
 assert.equal(bench({...first,mods:[{...first.mods[0],original:null}]}).next,undefined)
 assert.ok(!get({...s,mods:[{...pre,tier:1}]},'腥紅潤油'))
})

test('血鍛資料共 71 組，腰帶之遺拆成 14 個選項，雙來源項鍊只列適用候選',()=>{
 assert.equal(bloodRows.length,71)
 assert.equal(blood('Belt').filter(x=>x.legacy).length,14)
 assert.equal(blood('Ring').length,5)
 assert.equal(blood('Amulet').length,9)
 assert.equal(blood('Boots').length,3)
 assert.equal(blood('Body Armour','深淵胸甲').length,5)
 assert.equal(blood('Body Armour','服裝').length,7)
 assert.ok(blood('Body Armour','貪婪鎧甲').every(m=>m.vials[0]==='艾爾德拉的血瓶'))
 assert.equal(blood('Quiver').length,0)
 assert.equal(blood('Staff','灰燼長杖').length,3)
 assert.equal(blood('Staff','神禦細杖').length,6)
 assert.ok(seasonLinks.every(x=>x.label&&x.url.startsWith('https://')))
 for(const [type,vial,n] of [['Amulet','瑞瑟瓦的血瓶',6],['Amulet','瑟薇拉的血瓶',5],
  ['Boots','艾爾德拉的血瓶',3],['Bow','科馬凱的血瓶',4]]){
  const s={...ring,type}
  const marked=get(s,vial).next
  assert.ok(marked.mods[1].mark&&marked.mods[1].side==='S')
  assert.equal(marked.mods[0],pre)
  assert.ok(!get({...marked,mods:[...marked.mods,{...suf,id:'x'}]},vial))
  const r=bench(marked)
  assert.equal(r.choices.length,n)
  assert.ok(!r.next&&!('p' in r))
  for(const c of r.choices)assert.ok(c.next.mods[1].fracture&&c.next.mods[1].vials.includes(vial))
  assert.equal(revealOptions(marked,pool,seasonMods(type,81)).rows.length,n)
 }
})

test('桑古爾與血縛分別適用施法、軍用武器，隨機替換不假設可以指定移除',()=>{
 for(const [type,base,material,range] of [
  ['Wand','刺鼻法杖','桑古爾精髓',[20,30]],['Staff','灰燼長杖','桑古爾精髓',[20,30]],
  ['Bow','砲火弓','血縛精髓',[21,27]],['Staff','神禦細杖','血縛精髓',[21,27]]
 ]){
  const s={...ring,type,base},a=get(s,material)
  assert.ok(!a.next)
  assert.equal(a.choices.length,2)
  for(const {next} of a.choices){
   const m=next.mods.find(x=>x.seasonEssence===material)
   assert.deepEqual([m.min,m.max],range)
   assert.equal(m.side,'S')
   assert.ok(m.lock&&!m.fracture)
  }
  assert.ok(!get({...s,mods:[pre,{...suf,lock:true}]},material))
  assert.ok(!get({...s,rarity:'magic'},material))
  assert.ok(!get({...s,level:62},material))
  assert.equal(get({...s,mods:[pre,{...suf,fracture:true}]},material).choices.length,1)
 }
 assert.ok(!get({...ring,type:'Sceptre'},'桑古爾精髓'))
})

test('所有血鍛與精髓結果合成進階詞條回讀，包括盾牌細分與陷阱',()=>{
 const seen=new Set()
 for(const [name,,type] of Object.values(data.bases)){
  for(const m of seasonMods(type,81,name)){
   if(seen.has(m.id))continue
   seen.add(m.id)
   const text=['稀有度：稀有','測試',name,'--------','物品等級：81','--------',
    m.bloodforged?'{ 血鍛破裂後綴 }':'{ 精髓後綴 }',m.label.replace('#',String(m.min))].join('\n')
   const result=readForgeItem(text,data,special)
   assert.deepEqual(result.unknown,[],m.id)
   assert.equal(result.mods[0]?.id,m.id)
   assert.ok(result.mods[0].lock)
   assert.equal(result.mods[0].fracture,!!m.bloodforged)
  }
 }
 assert.equal(seen.size,86)
})
