import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forgeOrigin,originLinks} from '../docs/forge-origin.mjs'
import {forgePool} from '../docs/forge-pool.mjs'
import {readForgeItem} from '../docs/forge-item.mjs'

const read=name=>JSON.parse(readFileSync(new URL('../docs/data/'+name+'.json',import.meta.url)))
const data=read('forge'),special=read('forge-special')

test('物等 81 依來源分池，所有特殊詞只能辨識，普通權重保持獨立',()=>{
  for(const [name,count,caster,minion,a,b] of [
    ['憶念之戒',200,42,35,'首次運作','死墓埋手'],
    ['重革腰帶',137,40,38,'殘缺犧牲','腐屍之臭']
  ]){
    const natural=forgePool(data,name,81),extra=forgePool(data,name,81,true)
    assert.equal(natural.length,count)
    assert.ok(natural.every(m=>!m.genesis&&!forgeOrigin(m,name)))
    assert.equal(extra.length,caster+minion)
    assert.ok(extra.every(m=>m.genesis&&m.weight==null&&!natural.some(n=>n.id===m.id)))
    assert.equal(extra.filter(m=>forgeOrigin(m,name).includes(a)).length,caster)
    assert.equal(extra.filter(m=>forgeOrigin(m,name).includes(b)).length,minion)
  }
  assert.equal(forgePool(data,'Jade Amulet',81,true).length,0)
  assert.equal(forgePool(data,'憶念之戒',81).filter(m=>m.group==='ManaRegeneration').length,6)
})

test('每件可帶創生特殊詞的底材均能取得正確部位說明，貪婪鎧甲不宣稱可套戒指胎贈',()=>{
  for(const [name,index,type] of Object.values(data.bases)){
    if(!data.genesis[index].length)continue
    const extra=forgePool(data,name,100,true)
    assert.equal(extra.length,data.genesis[index].length)
    for(const m of extra){
      const msg=forgeOrigin(m,name)
      if(type==='Body Armour'){
        assert.match(msg,/胸甲.*待確認/)
        assert.doesNotMatch(msg,/胎贈/)
      }else{
        assert.match(msg,type==='Ring'?/圖章之胎贈/:/捆扎之胎贈/)
        assert.match(msg,m.tags.includes('minion')?/額外召喚物詞/:/額外施法詞/)
      }
    }
  }
  assert.equal(forgeOrigin(null,'憶念之戒'),'')
  assert.match(forgeOrigin({genesis:true,group:'Unknown'},'憶念之戒'),/待確認/)
  assert.match(forgeOrigin({genesis:true,group:'MinionLife'},'未知裝備'),/待確認/)
  assert.ok(originLinks.every(x=>x.title&&['pathofexile.tw','poe2db.tw'].includes(new URL(x.url).host)))
})

test('戒指與腰帶的創生詞逐條合成進階貼裝，含無標籤殘留物與兼具施法、召喚物標籤的攻施速',()=>{
  for(const name of ['憶念之戒','重革腰帶']){
    for(const m of forgePool(data,name,100,true)){
      const rolls=m.parts.map(p=>{
        let i=0
        return p.label.replace(/#/g,()=>{
          const [lo,hi]=p.bounds[i++]
          return lo===hi?String(lo):lo+'('+lo+'-'+hi+')'
        })
      })
      const text=['稀有度：稀有','驗收',name,'--------','物品等級：100','--------',
        '{ '+(m.side==='S'?'後綴':'前綴')+' }',...rolls].join('\n')
      const item=readForgeItem(text,data,special)
      assert.deepEqual(item.unknown,[],m.id)
      assert.equal(item.mods[0]?.id,m.id)
      assert.equal(item.mods[0]?.genesis,true)
      assert.ok(forgeOrigin(item.mods[0],item.base).includes('創生之樹'))
    }
  }
})
