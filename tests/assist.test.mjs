import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,analyze,plan,allRows,statTiers} from '../docs/analysis.mjs'
import {dustRanking,recognizeLines,stashExpression,lineBounds,scanLabels,shortTiers} from '../docs/assist.mjs'
const read=name=>readFile(new URL('../docs/'+name,import.meta.url))
const [one,two]=await Promise.all([openMarket(1,read),openMarket(2,read)])
const source=JSON.parse(await readFile(new URL('./fixtures/ocr.json',import.meta.url)))
for(const [name,lines] of Object.entries(source)){
  if(name.startsWith('well-'))test('辨識三組揭露 · '+name,()=>{
    const out=recognizeLines(lines,two)
    assert.equal(out.type,'well')
    assert.equal(out.groups.length,3)
    const labels=scanLabels(out)
    assert.equal(labels.length,3)
    assert.ok(labels.every((l,i)=>l.label.includes('T')&&(!i||l.y>labels[i-1].y)))
    assert.ok(out.groups.every(g=>g.tier.includes('T')))
    if(name.includes('helmet'))assert.ok(out.groups[1].partial)
  })
}
test('模糊、未辨識與一般文字不虛構報價',()=>{
  assert.equal(recognizeLines([],two).type,'none')
  assert.equal(recognizeLines(source['runeshape-skills-01'],two).type,'none')
  assert.equal(recognizeLines(source['well-of-souls-helmet-05'],one).type,'none')
})
test('符文獎勵可選擇明確品名，保留堆疊與等級',()=>{
  const out=recognizeLines(source['runeshape-rewards-02'],two)
  assert.equal(out.type,'runes')
  assert.equal(out.hits.length,6)
  const hit=out.hits.find(row=>row.name==='富豪石')
  const s=analyze(hit.name,two,{hit})
  assert.equal(s.stack,3)
  assert.deepEqual(scanLabels(out),[])
  hit.quote='約 9 崇高石'
  const [row]=scanLabels(out)
  assert.match(row.label,/共約 9 崇高石.*富豪石 ×3/)
  assert.equal(row.y,hit.boxes[0].y)
  hit.fuzzy=true
  assert.deepEqual(scanLabels(out),[])
  assert.deepEqual(plan(s,'標準模式').body.query.want,['regal'])
  const gem=analyze('傳導符文',two,{hit:{name:'傳導符文',level:20}})
  assert.equal(plan(gem,'標準模式',{level:gem.level}).body.query.filters.misc_filters.filters.gem_level.min,20)
})
test('褻瀆一般文字明確標為推定',async()=>{
  const fixtures=JSON.parse(await readFile(new URL('./fixtures/poe2.json',import.meta.url)))
  const text=fixtures.find(f=>f.name.includes('helmet')).text.replace(/^\{.*\}\n/gm,'').replace(/\([\d-]+\)/g,'').replace('增加96%能量護盾','增加96%能量護盾 (desecrated)')
  const s=analyze(text,two)
  assert.ok(allRows(s).some(r=>statTiers(r).includes('褻瀆 推定 T1')))
})
test('倉庫搜尋 · 正則特殊字元、排除與數值邊界',()=>{
  const generate=(text,mode,level='')=>stashExpression(text,mode,level,two.mod)
  assert.equal(generate('a.b、a.b，c+','any'),'"a\\.b|c\\+"')
  assert.equal(generate('鞋子,頭盔','none'),'"!鞋子|頭盔"')
  assert.equal(generate('火焰,冰冷','all'),'"火焰" "冰冷"')
  const re=new RegExp(generate('','any',84).replaceAll('"',''))
  for(let level=1;level<=100;level++)assert.equal(re.test('物品等級: '+level),level>=84)
  assert.throws(()=>generate('','any',120))
})
test('一代拆粉數量排序與品質加成',()=>{
  const rows=dustRanking(one.mod,84,0)
  assert.equal(rows.length,1219)
  assert.ok(rows.every((v,i)=>!i||v.dust<=rows[i-1].dust))
  const item=rows.find(x=>x.name==='獵首')
  assert.equal(item.dust,2227900)
  assert.equal(one.mod.dustAt(item.value,{ilvl:84,quality:20}),3119060)
})

test('快照標記採用整組外框，忽略不可靠座標，重複列保留位置',()=>{
  assert.equal(shortTiers('T1 / T2 / T3 / T4 / T5 / T6 / T7 / T8'),'T1–T8')
  assert.equal(shortTiers('T9 / T2 / T3–T5 / T6 / T10'),'T2–T6 / T9–T10')
  const b={x:30,y:40,w:55,h:20}
  assert.deepEqual(lineBounds([b,{x:40,y:60,w:50,h:18}]),{x:30,y:40,w:60,h:38})
  for(const rows of [[],[b,null],[{...b,x:-2}],[{...b,y:Infinity}],[{...b,w:0}]])assert.equal(lineBounds(rows),null)
  const labels=scanLabels({type:'runes',hits:[{name:'富豪石',quantity:1,quote:'約 1 崇高石',boxes:[{...b,y:80},b]}]})
  assert.deepEqual(labels.map(r=>r.y),[40,80])
})
