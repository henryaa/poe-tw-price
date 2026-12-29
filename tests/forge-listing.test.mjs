import test from 'node:test'
import assert from 'node:assert/strict'
import {listingState} from '../docs/forge-listing.mjs'
import {validate} from '../docs/forge-engine.mjs'
import {seasonMods} from '../docs/forge-season.mjs'
import data from '../docs/data/forge.json' with {type:'json'}
import special from '../docs/data/forge-special.json' with {type:'json'}

// 台服 2026-12-29 高價試算掛單的裝備欄位節錄，保留每列來源與重複階級。
// 測試不讀帳號、不依賴現場掛價。
const boot='沙誓便鞋',amulet='赤紅項鍊',robe='惡毒長袍',ring='憶念之戒'
const row=(tier,text,label='一般')=>({tier,text,label})
const item=(base,ilvl,...mods)=>({base,baseType:base,ilvl:String(ilvl),rarity:'Rare',flags:[],mods})
const parse=(x,base=x.base)=>listingState(x,data,special,base)
const ready=x=>{
 const r=parse(x)
 assert.deepEqual(r.unknown,[])
 assert.equal(r.block,'')
 assert.equal(r.mods.length,6)
 assert.equal(r.rarity,'rare')
 assert.equal(r.level,+x.ilvl)
 return r
}
const stopped=x=>{
 const r=parse(x)
 assert.ok(r.unknown.length>0)
 assert.ok(r.block)
 assert.equal(validate({...r,goals:[{side:'S',group:'a',level:1}]}),r.block)
}
const shoes=item(boot,82,row('','增加18%護甲值、閃避和能量護盾','增幅'),
 row('P2','+43最大能量護盾','破裂'),row('S1','+42%火焰抗性','破裂'),
 row('P1','增加35%移動速度'),row('S6','+17%冰冷抗性'),row('S3','+34%閃電抗性'),row('P2','增加91%能量護盾','褻瀆'))
const high=item(robe,82,
 row('S1','獲得等同於最大生命8%的額外最大能量護盾','破裂'),row('P1/P1','+123最大能量護盾'),
 row('P1','增加41%能量護盾'),row('S3','+33%火焰抗性'),row('P1','增加110%能量護盾','褻瀆'),row('S3','+17%混沌抗性','工藝'))

test('沙誓便鞋 · 上一輪昏暗涼靴和災變涼靴，屬性及增幅不占詞位',()=>{
 const input={...shoes,flags:['破裂'],properties:['鞋子','品質　+20%','能量護盾　260']}
 const copy=structuredClone(input),r=ready(input)
 assert.deepEqual(copy,input)
 assert.equal(r.type,'Boots')
 assert.equal(r.qualityText,'品質　+20%')
 assert.deepEqual(r.mods.filter(x=>x.fracture).map(x=>x.id),['LocalIncreasedEnergyShield6','FireResist8'])
 assert.equal(r.mods.find(x=>x.desecrated).level,60)
 assert.deepEqual(r.mods.filter(x=>!x.fracture).map(x=>x.level).sort(),[26,60,60,82])
 ready(item(boot,84,row('P1','增加35%移動速度'),row('P2','增加86%能量護盾'),row('S2','+37%火焰抗性'),
  row('S3','+33%閃電抗性'),row('S1','+27%混沌抗性'),row('P2','+46最大能量護盾','褻瀆')))
})

test('赤紅項鍊 · 心靈護鏈及怒火寶符，特殊偏斜詞保留褻瀆與揭露身分',()=>{
 const r=ready(item(amulet,82,row('','2.3每秒生命回復','固定'),row('P1','增加49%最大能量護盾'),row('P2','+45精魂'),
  row('S1','+3全部法術技能等級'),row('S1','+32點力量'),row('S2','+30點敏捷'),row('P1','增加13%偏斜值','褻瀆')))
 assert.equal(r.type,'Amulet')
 assert.equal(r.mods.filter(x=>x.veiled&&x.desecrated).length,1)
 assert.equal(r.mods.find(x=>x.veiled).level,65)
 ready(item(amulet,79,row('P3','增加33%法術傷害'),row('P1','增加50%最大能量護盾'),row('P1','+50精魂'),
  row('S1','+3全部法術技能等級'),row('S2','+16%全元素抗性'),row('S4','承受的14%傷害補償為魔力')))
})

test('惡毒長袍 · 合計拆為實際詞組，同一複合詞的另一行不重複計數',()=>{
 const a=ready(high)
 assert.equal(a.type,'Body Armour')
 assert.equal(a.mods.filter(m=>m.merged).length,2)
 assert.equal(a.mods.find(m=>m.crafted).id,'ChaosResist4')
 assert.equal(a.mods.find(m=>m.bloodforged).fracture,true)
 assert.ok(a.mods.find(m=>m.id==='LocalIncreasedEnergyShieldAndBase6'))
 const b=ready(item(robe,80,row('S1','減少59%你身上的點燃持續時間','破裂'),
  row('S1','獲得等同於最大生命9%的額外最大能量護盾','破裂'),
  row('P1','+93最大能量護盾'),row('P1','增加107%能量護盾'),row('S5','+24%冰冷抗性'),
  row('P2','+23最大能量護盾','褻瀆'),row('P2','增加37%能量護盾','褻瀆')))
 assert.equal(b.mods.filter(m=>m.desecrated).length,1)
 assert.equal(b.mods.find(m=>m.desecrated).id,'LocalIncreasedEnergyShieldAndBase5')
 assert.equal(b.mods.filter(m=>m.fracture).length,2)
})

const detailed=(source,code,text,tier,name,level,min,max)=>({
 label:({explicit:'一般',fractured:'破裂',desecrated:'褻瀆'})[source],source,hash:'stat.'+source+'.stat_'+code,
 text,tier,details:[{tier,name,level,magnitudes:[{min:String(min),max:String(max)}]}]
})
const live=item(robe,82,
 detailed('fractured',3325883026,'15.5每秒生命回復','S5','康復之',47,13.1,18),
 detailed('fractured',1658498488,'無法對你造成腐化之血','S1','鮮血之',65,1,1),
 detailed('explicit',4052037485,'+83最大能量護盾','P2','熾焰的',70,81,90),
 detailed('explicit',4015621042,'增加105%能量護盾','P1','堅定的',75,101,110),
 detailed('explicit',1671376347,'+29%閃電抗性','S4','暴風雨之',49,26,30),
 detailed('desecrated',4052037485,'+24最大能量護盾','P2','執政官的',60,21,25),
 detailed('desecrated',4015621042,'增加35%能量護盾','P2','執政官的',60,33,38))

test('交易站命運隱袍 · 依同名、詞等、代碼及區間還原複合前綴，矛盾則停止',()=>{
 const r=ready(live)
 assert.equal(r.mods.find(m=>m.bloodforged).id,'ConquerorsBodyArmourImmuneToCorruptedBlood1')
 assert.equal(r.mods.find(m=>m.desecrated).level,60)
 for(const edit of [m=>m.hash='stat.explicit.stat_4052037485',m=>m.source='explicit',
  m=>m.details[0].level=70,m=>m.details[0].name='不同名稱',m=>m.details[0].tier='P1',
  m=>m.details[0].magnitudes[0].min='30',m=>m.details[0].magnitudes[0].max='']) {
  const copy=structuredClone(live)
  edit(copy.mods.at(-1))
  stopped(copy)
 }
})

test('兩行共用同一前綴、兩個不同位置合計及多行交易文字',()=>{
 const r=parse(item(robe,82,row('P1/P1','+123最大能量護盾'),row('P1/P1','增加151%能量護盾')))
 assert.deepEqual(r.unknown,[])
 assert.equal(r.mods.length,3)
 const combined=parse(item(ring,81,row('P1/S2','增加30%找到的物品稀有度')))
 assert.deepEqual(combined.mods.map(x=>x.side+x.tier).sort(),['P1','S2'])
 const multi=parse(item(robe,82,row('P2','增加35%能量護盾\n+24最大能量護盾','褻瀆')))
 assert.equal(multi.mods.length,1)
 assert.equal(multi.mods[0].id,'LocalIncreasedEnergyShieldAndBase5')
 stopped(item(robe,82,row('P1/P1','+123最大能量護盾')))
 stopped(item(robe,82,row('P1/P1','+133最大能量護盾'),row('P1/P1','增加151%能量護盾')))
 stopped(item(ring,81,row('','增加17%物品稀有度')))
})

test('底材、稀有度、物等、旗標與空位矛盾必須拒絕',()=>{
 for(const issue of [{baseType:robe},{base:'' ,baseType:''},{rarity:'Magic'},{ilvl:''},{ilvl:101},
  {identified:false},{corrupted:true},{mirrored:true},{sanctified:true},
  ...['已汙染','雙重汙染','已複製','未鑑定','已聖化','熔爐標記'].map(flag=>({flags:[flag]}))])
  assert.throws(()=>parse({...shoes,...issue},boot))
 assert.throws(()=>parse(shoes,robe))
 stopped({...shoes,mods:[...shoes.mods,row('S1','+32點智慧')]})
 stopped({...shoes,mods:[...shoes.mods,row('S1','未辨識詞綴')]})
 stopped(item(boot,81,row('P1','增加35%移動速度')))
 stopped(item(boot,82,row('P2','增加35%移動速度')))
 stopped({...item(boot,82,row('P1','增加35%移動速度')),flags:['破裂']})
 stopped({...item(ring,81,row('','增加60%魔力回復率')),properties:['品質（魔力）　+20%']})
 stopped(item(boot,82,row('S1','+42%火焰抗性 (破裂)','一般')))
})

test('賽季血鍛與精髓模板逐條回讀，含換行效果、負值及之遺枚舉',()=>{
 const seen=new Set()
 for(const [name,,type] of Object.values(data.bases)){
  for(const m of seasonMods(type,81,name)){
   if(seen.has(m.id)||name==='詛咒之刃')continue
   seen.add(m.id)
   const obs=row('S1',m.label.replace('#',String(m.min)),m.bloodforged?'破裂':'工藝')
   if(m.tradeId)obs.hash='stat.'+m.tradeId
   const result=parse(item(name,81,obs))
   assert.deepEqual(result.unknown,[],m.id)
   assert.equal(result.mods[0].id,m.id)
   assert.ok(result.mods[0].lock)
  }
 }
 assert.equal(seen.size,86)
})
