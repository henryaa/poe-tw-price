import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {cleanBookmark,importBookmark,mapSource,matchMap,readTerms,shareBookmark} from '../docs/atlas.mjs'
const fixtures=JSON.parse(await readFile(new URL('./fixtures/poe1.json',import.meta.url)))
const maps=fixtures.filter(f=>f.name.startsWith('map-'))
const first=maps[0].text
const body=mapSource(first,1)
const book={title:'跑圖 · 排除',text:'"!怪物生命|命中值" "物品等級: 8[3-5]"',folder:'地圖'}

test('四張一代地圖不把階級說明視為詞綴',()=>{
  assert.equal(maps.length,4)
  for(const {text} of maps){
    const map=mapSource(text,1)
    assert.equal(map.type,'地圖')
    assert.ok(map.lines.every(s=>!s.startsWith('{')))
  }
  assert.ok(body.lines.some(s=>s.includes('31% 更多怪物生命')))
  assert.ok(body.lines.every(s=>!s.includes('(30-39)')))
})
test('排除優先，保留符合和未命中的條件',()=>{
  const res=matchMap(body.lines,book.text+' "怪物生命" "無法回復"')
  assert.equal(res.excluded,2)
  assert.deepEqual(res.missing,['無法回復'])
  assert.deepEqual(res.rows.filter(r=>!r.bad),[{line:'物品等級: 83',bad:false}])
})
test('只排除的書籤可分辨未命中與命中',()=>{
  assert.deepEqual(matchMap(body.lines,'"!不存在"'),{rows:[],excluded:0,missing:[]})
  assert.equal(matchMap(body.lines,'!命中值').excluded,1)
})
test('多行、全形標點、物等、未鑑定與二代換界石',()=>{
  const t='物品種類： 換界石\r\n稀有度: 稀有\r\n換界石\r\n--------\r\n物品等級：84\r\n未鑑定'
  const source=mapSource(t,2)
  assert.equal(source.unid,true)
  assert.ok(source.lines.includes('物品等級: 84'))
  assert.equal(mapSource(t,1),null)
  assert.equal(mapSource(first+'\n'+first,1),null)
  assert.equal(mapSource(fixtures[1].text,1),null)
  assert.equal(mapSource(first+'x'.repeat(16000),1),null)
})
test('拆分引號和空白，拒絕格式不完整的正則式',()=>{
  assert.deepEqual(readTerms(' "更多 怪物"\n "!精髓"   '),[{body:'更多 怪物',negative:false},{body:'精髓',negative:true}])
  for(const bad of ['','"未成對','[','!','(物品)?','1 '.repeat(55),'a'.repeat(501)])assert.throws(()=>matchMap(body.lines,bad))
})
test('書籤分享碼可以還原繁中、資料夾及正則式，兩代不互用',()=>{
  const code=shareBookmark(1,book)
  assert.deepEqual(importBookmark(1,code),book)
  assert.throws(()=>importBookmark(2,code),/PoE 1/)
  assert.equal(cleanBookmark({title:' 舊書籤 ',text:'值'}).folder,'')
})
test('拒絕無效分享碼、超長名稱和多餘資料',()=>{
  for(const bad of ['XH1.xxxx','XH1.'+'n'.repeat(3300),'http://example.org','XH1.'+btoa('[1,1,{},null]')])assert.throws(()=>importBookmark(1,bad))
  assert.throws(()=>cleanBookmark({...book,title:'x'.repeat(49)}))
  assert.deepEqual(cleanBookmark({...book,account:'額外欄位'}),book)
})
