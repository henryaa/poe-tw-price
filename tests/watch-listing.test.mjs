import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket} from '../docs/analysis.mjs'
import {affixIndex} from '../docs/affixes.mjs'
import {listingLocks} from '../docs/watch-listing.mjs'

const load=async game=>affixIndex((await openMarket(game,f=>readFile(new URL('../docs/'+f,import.meta.url)))).db.trade)
const index=await load(2)
const mod=(text,label='一般',tier='',extra={})=>({text,label,tier,...extra})
const parse=(...mods)=>listingLocks({mods},index)
const reject=(...mods)=>assert.deepEqual(parse(...mods),{rows:[],skipped:mods.length})

test('沙誓便鞋的舊格式明細，依機制保留單值，不猜能盾的局部代碼',()=>{
 const item={flags:['破裂'],base:'沙誓便鞋',seller:'私有帳號',mods:[
  mod('增加18%護甲值、閃避和能量護盾','增幅'),mod('+43最大能量護盾','破裂','P2'),
  mod('+42%火焰抗性','破裂','S1'),mod('增加35%移動速度','一般','P1'),
  mod('+17%冰冷抗性','一般','S6'),mod('+34%閃電抗性','一般','S3'),mod('增加91%能量護盾','褻瀆','P2')
 ]}
 const copy=structuredClone(item)
 const {rows,skipped}=listingLocks(item,index)
 assert.equal(skipped,1)
 assert.deepEqual(rows.map(r=>[r.id,r.min]),[
  ['rune.stat_3523867985',18],['fractured.stat_3372524247',42],['explicit.stat_2250533757',35],
  ['explicit.stat_4220027924',17],['explicit.stat_1671376347',34],['desecrated.stat_4015621042',91]
 ])
 for(const r of rows)assert.ok(r.numeric&&r.label&&!('max' in r))
 assert.deepEqual(item,copy)
 assert.doesNotMatch(JSON.stringify(rows),/私有帳號/)
})

test('明確 hash 可區分局部、全域與等效代碼，保留實際交易 ID',()=>{
 const {rows,skipped}=parse(
  mod('+83最大能量護盾','一般','P2',{hash:'stat.explicit.stat_4052037485',source:'explicit'}),
  mod('+24最大能量護盾','褻瀆','P2',{hash:'desecrated.stat_4052037485'}),
  mod('+45精魂','一般','P2',{hash:'stat.explicit.stat_3981240776'}),
  mod('增加18%攻擊速度','一般','S1',{hash:'stat.explicit.stat_681332047'})
 )
 assert.equal(skipped,0)
 assert.deepEqual(rows.map(r=>[r.id,r.min]),[
  ['explicit.stat_4052037485',83],['desecrated.stat_4052037485',24],['explicit.stat_3981240776',45],['explicit.stat_681332047',18]
 ])
 reject(mod('+83最大能量護盾'),mod('增加18%攻擊速度'),mod('+45精魂'))
})

test('來源或 hash 與文字不符、選項不詳、同名多碼不猜測',()=>{
 const text='+17%混沌抗性'
 reject(mod(text,'破裂','S2',{source:'explicit'}),mod(text,'一般','S2',{hash:'stat.fractured.stat_2923486259'}),
  mod(text,'一般','',{hash:'stat.explicit.stat_3299347043'}),mod(text,'一般','',{hash:'stat.explicit.stat_9999999999'}),
  mod(text,'一般','',{hash:'fake'}),mod(text,'其他'),mod(text,'合計'),{text},mod('擊中時有5%機率造成閃電曝曬'))
 const exact=mod('擊中時有5%機率造成閃電曝曬','一般','',{hash:'stat.explicit.stat_3602667353'})
 assert.equal(parse(exact).rows[0].id,'explicit.stat_3602667353')
})

test('原生空白欄位沿用文字，賽季標記需機制及完整已知代碼',()=>{
 const text='科馬凱的鮮血標記'
 const known=mod(text,'一般','',{source:'explicit',hash:'stat.explicit.forgemarked|11'})
 const {rows,skipped}=parse(known,mod('+99最大生命','一般','P1',{source:'',hash:''}))
 assert.deepEqual(rows.map(r=>[r.id,r.numeric]),[['explicit.forgemarked|11',false],['explicit.stat_3299347043',true]])
 assert.equal(skipped,0)
 reject(mod(text),{...known,hash:'stat.explicit.forgemarked|12'},{...known,source:'fractured'})
})

test('固定、工藝、正負與零、固定常數和無數值狀態',()=>{
 const {rows,skipped}=parse(mod('２．３ 每秒生命回復','固定'),mod('＋１７％ 混沌抗性','工藝'),
  mod('−12%火焰抗性'),mod('+0最大生命'),mod('每10智慧每秒回復4.5生命'),
  mod('無法對你造成腐化之血','破裂','S1'))
 assert.equal(skipped,0)
 assert.deepEqual(rows.map(r=>[r.id,r.min]),[
  ['implicit.stat_3325883026',2.3],['crafted.stat_2923486259',17],['explicit.stat_3372524247',-12],
  ['explicit.stat_3299347043',0],['explicit.stat_1312381104',4.5],['fractured.stat_1658498488',undefined]
 ])
 assert.deepEqual(rows.at(-1),{id:'fractured.stat_1658498488',label:'破裂 · 無法對你造成腐化之血',numeric:false})
})

test('不推測雙擲值、條件合併、單位、異常數值或未知文字',()=>{
 reject(mod('攻擊附加12至18冰冷傷害','一般','P2',{hash:'stat.explicit.stat_4067062424'}),
  mod('+25最大生命\n+12%混沌抗性'),mod('每15智慧每秒回復4.5生命'),mod('+17混沌抗性'),
  mod('+1 2最大生命'),mod('+10000000最大生命'),mod('增加#%移動速度'),mod('+20%火焰抗性（褻瀆）'),
  mod('只要增加35%移動速度'),mod('增加35%移動速度時'),mod(''),null,{text:5})
})

test('相同詞只列一次，數值矛盾整組略過，未鑑定不顯示可鎖定選項',()=>{
 const one=mod('+80最大生命')
 assert.deepEqual(parse(one,one),{rows:parse(one).rows,skipped:1})
 reject(one,mod('+65最大生命'),one)
 for(const flags of [{flags:['未鑑定']},{unid:true},{identified:false},{identified:'False'},{unidentified:true}]){
  assert.deepEqual(listingLocks({...flags,mods:[one]},index),{rows:[],skipped:1})
 }
 assert.deepEqual(listingLocks(null,index),{rows:[],skipped:0})
})
test('使用傳入的一代台服詞庫，與二代隔離',async()=>{
 const poe1=await load(1)
 const {rows,skipped}=listingLocks({mods:[mod('+51最大生命'),mod('+24%冰冷抗性'),mod('增加91%能量護盾','褻瀆')]},poe1)
 assert.deepEqual(rows.map(r=>[r.id,r.min]),[['explicit.stat_3299347043',51],['explicit.stat_4220027924',24]])
 assert.equal(skipped,1)
})
