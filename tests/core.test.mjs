import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog,examples,leagues,parseItem,request,summarize} from '../docs/core.mjs'

const db={}
for(const g of [1,2])db[g]=catalog(JSON.parse(readFileSync(new URL('../docs/data/poe'+g+'.json',import.meta.url))))
for(const g of [1,2]){
  const league=leagues[g][0], suffix=g===1?'':'2'
  test('PoE '+g+' 傳奇使用該代底材與台服網址',()=>{
    const item=parseItem(examples.傳奇(g),db[g])
    const req=request(item,g,league)
    assert.equal(req.body.query.type,g===1?'皮革腰帶':'重革腰帶')
    assert.equal(req.body.query.name,'獵首')
    const link=new URL(req.url)
    assert.equal(link.origin,'https://pathofexile.tw')
    assert.equal(decodeURIComponent(link.pathname),'/trade'+suffix+'/search/'+(g===2?'poe2/':'')+league)
    assert.deepEqual(JSON.parse(link.searchParams.get('q')),req.body)
    assert.equal(parseItem('獵首',db[g]).base,item.base)
  })
  test('PoE '+g+' 稀有物品略過隨機名稱、套用勾選詞綴',()=>{
    const item=parseItem(examples.稀有(g).replaceAll('\n','\r\n'),db[g])
    assert.equal(item.mods.length,4)
    assert.equal(item.mods[0].id,'implicit.stat_4220027924')
    const life=item.mods.find(m=>m.id==='explicit.stat_3299347043')
    assert.equal(life.value,85)
    const q=request(item,g,league,{mods:[{...life,min:75,max:100}],ilvl:'80',corrupted:'false',currency:'divine'}).body.query
    assert.equal(q.name,undefined)
    assert.equal(q.type,'藍玉戒指')
    assert.equal(q.filters.type_filters.filters.rarity.option,'nonunique')
    assert.equal(q.filters[g===2?'type_filters':'misc_filters'].filters.ilvl.min,80)
    assert.equal(q.filters.misc_filters.filters.corrupted.option,'false')
    assert.equal(q.filters.trade_filters.filters.price.option,'divine')
    assert.deepEqual(q.stats[0].filters,[{id:life.id,value:{min:75,max:100}}])
    assert.throws(()=>request(item,g,league,{mods:[{...life,min:90,max:75}]}))
  })
  test('PoE '+g+' 大宗買入方向、數量、避免自換',()=>{
    const item=parseItem(examples.通貨(g),db[g])
    assert.equal(item.stack,3)
    const req=request(item,g,league)
    assert.equal(req.op,'exchange')
    assert.deepEqual(req.body.query.want,['divine'])
    assert.deepEqual(req.body.query.have,[g===2?'exalted':'chaos'])
    assert.deepEqual(JSON.parse(new URL(req.url).searchParams.get('q')).exchange,req.body.query)
    assert.throws(()=>request(item,g,league,{currency:'divine'}))
  })
}
test('寶石等級與品質分開，支援 v0.6.9 補登的名稱',()=>{
  const gem=parseItem('物品種類: 輔助寶石\n稀有度: 寶石\n巨狼之災\n--------\n等級: 18\n品質: +20%\n--------\n需求:\n等級: 72',db[2])
  assert.equal(gem.kind,'寶石')
  assert.equal(gem.level,18)
  const q=request(gem,2,'標準模式',{level:gem.level,quality:gem.quality}).body.query
  assert.equal(q.filters.misc_filters.filters.gem_level.min,18)
  assert.equal(q.filters.type_filters.filters.quality.min,20)
})
test('魔法詞綴與進階複製格式',()=>{
  const item=parseItem('稀有度：魔法\n寒冷的 藍玉戒指 之勇士\n--------\n{ 前綴 "某某" (階級：2) }\n+85(80-89) 最大生命\n+40% 火焰抗性 (fractured)\n已汙染',db[2])
  assert.equal(item.base,'藍玉戒指')
  assert.equal(item.corrupted,true)
  assert.equal(item.mods[0].value,85)
  assert.equal(item.mods[1].kind,'fractured')
})
test('未鑑定傳奇不臆測名稱',()=>{
  const item=parseItem('稀有度: 傳奇\n重革腰帶\n--------\n未鑑定',db[2])
  const q=request(item,2,'標準模式').body.query
  assert.equal(q.name,undefined)
  assert.equal(q.type,'重革腰帶')
  assert.equal(q.filters.misc_filters.filters.identified.option,'false')
})
test('屬性點數支援兩代寫法，堆疊數量可含千分位',()=>{
  for(const g of [1,2]){
    const ring=parseItem(examples.稀有(g).replace('+27 敏捷','+27 點敏捷'),db[g])
    assert.ok(ring.mods.some(m=>m.id==='explicit.stat_3261801346'&&m.value===27))
  }
  assert.equal(parseItem(examples.通貨(2).replace('3/10','1,000/5,000'),db[2]).stack,1000)
})
test('不傳送其他剪貼簿內容與備註',()=>{
  assert.throws(()=>parseItem('私人訊息\n其他文字',db[2]))
  assert.throws(()=>parseItem('https://example.org',db[2]))
  assert.throws(()=>parseItem(examples.稀有(2)+'\n'+examples.傳奇(2),db[2]))
  const item=parseItem(examples.稀有(2)+'\n備註: 測試文字',db[2])
  assert.ok(!JSON.stringify(request(item,2,'新聯盟')).includes('測試文字'))
  assert.throws(()=>request(item,2,'../x'))
})
test('通貨分組、同賣家最低報價、剔除缺價及零數量',()=>{
  assert.equal(db[1].currencies.get('chrome'),'幻色石')
  assert.equal(db[2].currencies.get('aug'),'增幅石')
  const rows=[['divine',2,1,1],['divine',1,1,1],['divine',4,1,2],['chaos',10,5,1],['chaos',2,0,3],['chaos',0,1,4]]
  const groups=summarize(rows.map(([currency,amount,units,seller])=>({currency,amount,units,seller})))
  assert.equal(groups.length,2)
  assert.equal(groups[0].listings.length,2)
  assert.equal(groups[0].median,2.5)
  assert.equal(groups[1].min,2)
  assert.deepEqual(summarize([]),[])
})
