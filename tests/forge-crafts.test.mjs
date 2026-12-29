import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forgePool} from '../docs/forge-pool.mjs'
import {craftActions,craftLinks,craftLimits} from '../docs/forge-crafts.mjs'

const load=n=>JSON.parse(readFileSync(new URL('../docs/data/'+n+'.json',import.meta.url)))
const data=load('forge'),trade=load('poe2')
const pool=forgePool(data,'憶念之戒',81)
const find=id=>({...pool.find(m=>m.id===id)})
const pre=find('IncreasedMana8'),suf=find('Intelligence6'),life=find('IncreasedLife3'),str=find('Strength2')
const start={base:'憶念之戒',level:81,type:'Ring',rarity:'rare',mods:[pre,suf],goals:[],quality:0}
const actions=over=>craftActions({...start,...over},pool)
const get=(rows,id)=>rows.find(a=>a.id===id)
const use=(rows,n)=>rows.filter(a=>Object.hasOwn(a.needs,n))
test('不可加工、未知、空缺與物等錯誤時不提供工藝',()=>{
 for(const bad of [{unknown:['x']},{level:0},{level:101},{level:1.5},{type:'Jewel'},{type:'Flask'},
  {mirrored:true},{sanctified:true},{corrupted:true},{unid:true},{rarity:'unique'},{block:'失敗'}])
   assert.deepEqual(actions(bad),[])
 assert.equal(craftLinks.every(m=>m.label&&m.url.startsWith('https://poe2db.tw/tw/')),true)
})
test('特殊底材逐一調整魔法與稀有上限，超限停止推演',()=>{
 assert.deepEqual(craftLimits('幽暗戒指'),{P:4,S:2})
 assert.deepEqual(craftLimits('黑暗項鍊'),{P:1,S:5})
 assert.deepEqual(craftLimits('虛無護身符','magic'),{P:0,S:0})
 assert.deepEqual(craftLimits('歪曲護身符'),{P:3,S:2})
 assert.deepEqual(craftLimits('黃昏戒指','magic'),{P:0,S:2})
 assert.ok(get(actions({base:'半影戒指',mods:[suf,str]}),'overflow'))
 assert.match(get(actions({base:'獵跡腰帶',type:'Belt'}),'rune-base').reason,/長靴/)
})
test('無限精髓只在魔法起手，可選分支依同組、物等及位置篩選',()=>{
 const state={...start,mods:[pre],rarity:'magic'}
 const a=get(craftActions(state,pool),'attribute-25')
 assert.equal(a.choices.length,3)
 assert.ok(a.choices.every(c=>c.next.rarity==='rare'&&c.next.mods.length===2&&c.next.mods[0]===pre))
 assert.equal(state.mods.length,1)
 assert.equal(get(actions({rarity:'magic',mods:[suf]}),'attribute-25').choices.length,2)
 assert.ok(!get(actions({rarity:'magic',mods:[pre],level:10}),'attribute-25'))
 assert.ok(!get(actions({}),'attribute-25'))
 assert.ok(use(actions({type:'Boots',rarity:'magic',mods:[suf]}),'強化精髓').length)
})
test('精髓與合金按部位、鎖定與破裂判斷，定向結晶只處理移除端',()=>{
 assert.equal(use(actions({}),'裂痕精髓').length,1)
 assert.equal(use(actions({mods:[{...pre,fracture:true},suf]}),'裂痕精髓').length,0)
 const locked=actions({mods:[{...pre,lock:true},suf]})
 assert.equal(use(locked,'裂痕精髓')[0].needs['右旋結晶之兆'],1)
 assert.equal(use(locked,'符文合金').length,0)
 assert.equal(use(locked,'瓦爾寶珠').length,0)
 assert.match(use(actions({}),'符文合金')[0].reason,/37～49/)
 assert.equal(use(actions({}),'完美無限精髓').length,0)
 assert.ok(use(actions({type:'Amulet'}),'完美無限精髓').length)
 assert.ok(use(actions({type:'Body Armour'}),'譫妄精髓').length)
 assert.ok(use(actions({type:'Boots'}),'秘能合金')[0].reason.includes('精魂'))
 assert.ok(use(actions({type:'Bow'}),'符文縛者的合金')[0].reason.includes('印記'))
})
test('單一合法目標才直接推演，隨機結果由玩家依實物選取',()=>{
 const saved={...suf,fracture:true}
 const a=actions({mods:[pre,saved]})
 assert.deepEqual(get(a,'annul-P').next.mods,[saved])
 assert.ok(!get(a,'annul-S'))
 assert.ok(!get(a,'fracture'))
 const many=actions({mods:[pre,life,str,suf]})
 assert.equal(get(many,'fracture').choices.length,4)
 assert.ok(get(many,'fracture').choices.every(c=>c.next.mods.filter(m=>m.fracture).length===1))
 assert.equal(get(many,'annul-P').next,undefined)
 assert.equal(get(many,'annul-P').choices.length,2)
 assert.equal(get(many,'vaal').next,undefined)
 assert.equal(get(many,'changed').next,undefined)
 assert.ok(!start.mods.some(m=>m.fracture))
})
test('褻瀆依裝備部位與骨頭物等限制，光明保留其他詞',()=>{
 for(const [type,part] of [['Quiver','顎骨'],['Shield','肋骨'],['Amulet','鎖骨']]){
  assert.equal(use(actions({type,level:65}),'破碎的'+part).length,0)
  assert.equal(use(actions({type,level:39}),'古老的'+part).length,0)
  assert.ok(use(actions({type,level:64}),'破碎的'+part).length)
 }
 const single=actions({mods:[pre,{...suf,desecrated:true}]})
 assert.deepEqual(get(single,'light').next.mods,[pre])
 assert.ok(!get(single,'echo'))
 assert.ok(!get(actions({mods:[{...pre,lock:true,veiled:true}]}),'light'))
 assert.ok(!get(actions({mods:[{...pre,veiled:true},{...suf,desecrated:true}]}),'light'))
})
test('催化劑限戒指項鍊，品質依底材與武器類別，不取代既有高品質',()=>{
 assert.equal(use(actions({type:'Belt'}),'神經催化劑').length,0)
 assert.equal(use(actions({type:'Quiver'}),'磨刀石').length,0)
 assert.ok(use(actions({type:'Staff',base:'亙古細杖'}),'磨刀石').length)
 assert.ok(use(actions({type:'Staff',base:'灰燼長杖'}),'奧術蝕刻師').length)
 assert.ok(use(actions({type:'Shield'}),'護甲片').length)
 assert.ok(get(actions({base:'戰弓',type:'Bow',quality:20}),'quality').label.includes('40%'))
 assert.ok(get(actions({base:'精製裂痕戒指',quality:20,catalyst:{tag:'mana'}}),'cat-mana').label.includes('45%'))
 assert.ok(!get(actions({quality:20,catalyst:{tag:'mana'}}),'cat-mana'))
 assert.equal(get(actions({quality:19,catalyst:{tag:'mana'}}),'cat-mana').next.quality,20)
 assert.equal(get(actions({quality:19,catalyst:{tag:'life'}}),'cat-mana').next,undefined)
 assert.ok(get(actions({quality:20}),'infuse').warning.includes('汙染'))
})
test('每類合金皆有對應裝備，材料採本機台服物品名',()=>{
 const materials=new Set()
 for(const type of new Set(Object.values(data.bases).map(b=>b[2]))){
  for(const rarity of ['rare','magic','normal']){
   const list=actions({type,rarity,mods:rarity==='normal'?[]:[pre,suf]})
   assert.equal(list.length,new Set(list.map(a=>a.id)).size)
   for(const a of list){
    assert.ok(a.id&&a.label&&a.reason&&a.needs)
    for(const [name,n] of Object.entries(a.needs)){
     assert.ok(Object.hasOwn(trade.items,name),name)
     assert.ok(Number.isInteger(n)&&n>0)
     if(name.endsWith('合金'))materials.add(name)
    }
   }
  }
 }
 assert.equal(materials.size,13)
})
