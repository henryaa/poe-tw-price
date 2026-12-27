import assert from 'node:assert/strict'
import test from 'node:test'
import {cleanBookmark,shareBookmark,importBookmark,loadDrafts,favoriteLimit} from '../docs/atlas.mjs'
import {priceTier,scaleSettings,scaleCoins} from '../docs/value-scale.mjs'
import {hourlyTask,rateBook} from '../docs/board.mjs'

const [D,C,Ex]=scaleCoins
const rates=new Map([[D,100],[C,5],[Ex,1]])
test('七種通貨組合與分檔邊界，不改原始匯率',()=>{
  const expected=[[D,D,D],[C,C,C],[D,C,C],[Ex,Ex,Ex],[D,Ex,Ex],[C,C,Ex],[D,C,Ex]]
  for(let mask=1;mask<=7;mask++){
    const coins=scaleCoins.filter((_,i)=>mask&(1<<i)).reverse()
    const s=scaleSettings({coins})
    const tiers=[100,15,14.999].map(n=>priceTier(n,Ex,rates,s))
    assert.deepEqual(tiers.map(t=>t.coin),expected[mask-1])
    tiers.forEach((t,i)=>assert.ok(Math.abs(t.price*rates.get(t.coin)-[100,15,14.999][i])<1e-8))
  }
  assert.deepEqual([...rates.values()],[100,5,1])
  const custom=scaleSettings({divine:2,chaos:10})
  assert.equal(priceTier(1,D,rates,custom).price,20)
  assert.equal(priceTier(1,D,rates,custom).level,C)
  assert.equal(priceTier(2,D,rates,custom).level,D)
  assert.equal(priceTier(9,C,rates,custom).level,Ex)
  assert.deepEqual(scaleSettings({coins:[],divine:-1,chaos:Infinity}),scaleSettings())
})
test('缺匯率、過期、不同聯盟、非核心幣別都不猜價',()=>{
  const hour=3600000,league='甲',now=hour*10
  const hourly=[{coin:D,volume:100,price:100,time:now-hour},{coin:C,volume:20,price:5,time:now-hour}]
  const cache=new Map([[hourlyTask(league).key,{hourly}]])
  assert.equal(priceTier(3,C,rateBook(cache,league,{},now).rates).level,C)
  for(const map of [rateBook(cache,league,{},now+hour*2).rates,rateBook(cache,'乙',{},now).rates,
    new Map([[D,100],[C,NaN],[Ex,1]]),null]){
    assert.deepEqual(priceTier(7,Ex,map),{coin:Ex,price:7,level:null})
    assert.equal(priceTier(7,D,map).level,D)
  }
  assert.deepEqual(priceTier(1,'chance',rates),{price:1,coin:'chance',level:null})
  const scan=new Map([...rates,['chance',20]])
  assert.deepEqual(priceTier(2,'chance',scan),{price:8,coin:'chaos',level:'chaos'})
  assert.equal(priceTier(0,D,rates).level,null)
})
test('舊書籤與 XH1 格式相容，本機草稿、常用及產生器設定不進分享碼',()=>{
  const old={title:'高階地圖',folder:'輿圖',text:'"怪物|生命"'}
  const upgraded=cleanBookmark({...old,favorite:true,recipe:{terms:'怪物\n生命',mode:'all',level:'80'}})
  assert.deepEqual(cleanBookmark(old),old)
  assert.equal(shareBookmark(2,upgraded),shareBookmark(2,old))
  assert.deepEqual(importBookmark(2,shareBookmark(2,upgraded)),old)
  assert.throws(()=>importBookmark(1,shareBookmark(2,old)))
  assert.equal(favoriteLimit,16)
  const draft={...old,...upgraded.recipe,text:'自己修改'}
  const saved={selected:old.text,drafts:[['',{title:'新草稿'}],[old.text,draft],['已刪除',draft],null]}
  const parsed=loadDrafts(saved,[upgraded])
  assert.equal(parsed.selected,old.text)
  assert.equal(parsed.drafts.size,2)
  assert.deepEqual(parsed.drafts.get(old.text),draft)
  assert.equal(parsed.drafts.get('').title,'新草稿')
  assert.equal(loadDrafts(saved,[]).selected,'')
  assert.equal(loadDrafts({drafts:'異常'},[]).drafts.size,0)
})
