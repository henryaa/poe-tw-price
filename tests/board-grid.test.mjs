import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {cropGrid,detectGrid,matchingGrid,rememberGrid,sameGridContent,scanBoard} from '../docs/board-vision.mjs'

// 只有線條與色塊的測試圖。前兩欄被裝備遮住，右邊場景有額外直線。
function frame({rows=10,dim=false,occluded=false,x=104,y=91,p=39}={}){
  const width=1000,height=680,data=new Uint8ClampedArray(width*height*4)
  const pixel=(i,j,color)=>data.set([...color,255],(j*width+i)*4)
  const line=dim?[50,49,49]:[91,72,46]
  for(let i=0;i<=12*p;i++)for(let j=0;j<=rows*p;j++){
    if(i%p&&j%p)continue
    if(occluded&&i<2*p&&j>0&&j<rows*p&&j%5)continue
    pixel(x+i,y+j,line)
  }
  if(occluded)for(let i=13;i<=14;i++)for(let j=0;j<=rows*p;j+=2)pixel(x+i*p,y+j,line)
  return {width,height,data,pixel}
}
function shape(g){return [g.x,g.y,g.cols,g.rows,g.dx,g.dy]}

test('左側遮線、右方場景與較淡的祭祀格線不會造成漏欄或把商店多算一列',()=>{
  for(const rows of [10,11,12])for(const dim of rows===11?[true]:[true,false]){
    const im=frame({rows,dim,occluded:true})
    const g=detectGrid(im)
    assert.ok(g)
    assert.deepEqual([g.cols,g.rows],[12,rows])
    assert.ok(Math.abs(g.x-104)<1.5&&Math.abs(g.y-91)<1.5)
    assert.ok(Math.abs(g.x+12*g.dx-572)<1.5&&Math.abs(g.y+rows*g.dy-91-rows*39)<1.5)
  }
})
test('手動框選吸附附近格線，外部光影不丟資料，換圖或移動整格不沿用舊內容',()=>{
  const a=frame(),b=frame()
  const g=cropGrid(a,{x:100,y:94,w:477,h:384})
  assert.ok(Math.abs(g.x-104)<1.5&&Math.abs(g.y-91)<1.5)
  assert.ok(Math.abs(g.dx-39)<.1&&Math.abs(g.dy-39)<.1)
  const stored=rememberGrid(a,g)
  b.pixel(650,154,[240,170,76])
  b.pixel(127,97,[2,2,1])
  assert.equal(sameGridContent(a,b,g),true)
  for(let k=0;k<8;k++)assert.deepEqual(shape(matchingGrid(b,stored)),shape(g))
  b.pixel(127,97,[200,200,200])
  assert.equal(sameGridContent(a,b,g),false)
  assert.deepEqual(shape(matchingGrid(b,stored)),shape(g))
  assert.equal(matchingGrid(frame({x:143}),stored),null)
  assert.equal(matchingGrid(frame({y:130}),stored),null)
  assert.equal(matchingGrid(frame({rows:12}),stored),null)
  assert.equal(sameGridContent(a,{...a,height:667},g),false)
})
test('格線清楚但只有未知外觀時保留原位，不猜品名或送查',()=>{
  const im=frame()
  for(let y=95;y<127;y++)for(let x=108;x<139;x++)im.pixel(x,y,[14,20,80])
  const scan=scanBoard(im,[])
  assert.deepEqual(scan.items.map(t=>[t.at,t.name,t.certain]),[['A1','',false]])
})
test('補充傳奇來源都有對應的台服名稱與特徵，盾牌與權杖的跨格尺寸正確',async()=>{
  const json=async file=>JSON.parse(await readFile(new URL(file,import.meta.url)))
  const extra=await json('../tools/board-extra.json'),{rows}=await json('../docs/data/board.json')
  const names=new Map(rows.flatMap(([w,h,ns])=>ns.map(n=>[n,[w,h]])))
  assert.equal(Object.keys(extra).length,62)
  for(const name of Object.keys(extra))assert.ok(names.has(name),name)
  assert.deepEqual(names.get('堅毅頌歌'),[2,2])
  assert.deepEqual(names.get('死神之手'),[2,3])
})
