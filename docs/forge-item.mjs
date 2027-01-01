import {craftLimits} from './forge-crafts.mjs'
import {forgeBases,forgePool,matchForgeMod} from './forge-pool.mjs'
import {forgeSpecial} from './forge-special.mjs'
import {allowed} from './forge-engine.mjs'
const compact=s=>s.normalize('NFKC').replace(/\s+/g,'')
import {seasonMods} from './forge-season.mjs'
const forgeTag=/(?:普通|高階|完美|升階|升級)?熔爐標記|(?:greater |perfect |upgrading )?forgemark(?:ed)?/i
function readMarker(g,side,pool,mods,level){
 const title=g.match(forgeTag)?.[0]
 if(!side||!title)return null
 const grade=/升階|升級|upgrading/i.test(title)?3:/完美|perfect/i.test(title)?2:/高階|greater/i.test(title)?1:0
 if(level<[1,35,50,1][grade]||level>[64,100,100,35][grade])return null
 const bare=g.replace(/^\s*\{[^}]+\}/,'').replace(forgeTag,'').replace(/[（(]\s*[）)]/g,'').trim()
 const original=grade===3&&matchForgeMod(pool,'{ '+(side==='P'?'前綴':'後綴')+' }\n'+bare,side)
 if(grade===3&&(!original||original.tier<2))return null
 if(grade!==3&&bare&&!/^(?:[（(]?(?:武器|護甲|飾品|珠寶|首飾|Weapons|Armour|Jewellery)[）)]?)$/i.test(bare))return null
 const id='forge:'+side+':'+mods.length
 return {side,level:1,group:original?.group||id,id,grade,forgemark:true,lock:true,original:original||undefined,text:title,tags:[]}
}
function readSeason(rows,bare,side,header){
 const clean=compact(bare).replace(/\((?:已?破裂|fractured|血鍛|精髓|bloodforged)\)$/i,'').replace(/\([-+]?\d+(?:\.\d+)?[-～~–—][-+]?\d+(?:\.\d+)?\)/g,'')
 const matched=rows.filter(x=>{
  if(side&&x.side!==side)return false
  if(x.bloodforged&&!/破裂|血鍛|fractured|bloodforged/i.test(header+bare))return false
  if(x.seasonEssence&&!/精髓|essence/i.test(header+bare))return false
  if(!x.label)return false
  const label=compact(x.label).replace(/\+/g,'')
  if(!label.includes('#'))return label===clean.replace(/\+/g,'')
  if(label.split('#').length!==2||!Number.isFinite(x.min)||!Number.isFinite(x.max))return false
  const [pre,post]=label.split('#'),src=clean.replace(/\+/g,'')
  if(!src.startsWith(pre)||!src.endsWith(post))return false
  const n=src.slice(pre.length,src.length-post.length)
  return /^-?\d+(\.\d+)?$/.test(n)&&+n>=x.min&&+n<=x.max
 })
 return matched.length===1?{...matched[0],lock:true}:null
}
const marks=['科馬凱','艾爾德拉','瑞瑟瓦','瑟薇拉']
export function bloodOptions(type,level,base){
 const valid=new Set(seasonMods(type,level,base).flatMap(x=>x.vials||[]))
 const options=marks.map((name,i)=>valid.has(name+'的血瓶')?i:-1).filter(i=>i>=0)
 return options.map(i=>({id:'blood'+i,group:'Bloodmark',side:'S',level:65,weight:0,tags:[],mark:true,
  tradeId:'explicit.forgemarked|'+(11+i),vial:marks[i]+'的血瓶',text:marks[i]+'的鮮血標記',lock:true}))
}
export function readForgeItem(raw,data,special,baseHint){
 if(!raw||raw.length>16000)throw Error('請複製一件完整裝備。')
 const text=raw.replace(/\r/g,'').trim()
 const lines=text.split('\n').map(l=>l.trim()).filter(Boolean)
 const headers=lines.filter(l=>/^(稀有度|Rarity)\s*[:：]/i.test(l))
 if(headers.length!==1||lines.length>260)throw Error('需要單一裝備的稀有度、底材及物品等級。')
 const rarity=({普通:'normal',一般:'normal',魔法:'magic',稀有:'rare',normal:'normal',rare:'rare',magic:'magic'})[headers[0].split(/[:：]/)[1].trim().toLowerCase()]
 if(!rarity||/(?:^|\n)(?:未鑑定|已?[汙污]染|已聖化|已鏡像|已複製|已腐化|鏡像|Mirrored|Corrupted|Sanctified|Unidentified)(?:$|\s)/i.test(text))throw Error('傳奇、未鑑定、汙染、鏡像或聖化裝備不適用。')
 if(/(?:額外|上限|最多).{0,8}(前綴|後綴)|(?:前綴|後綴).{0,8}上限|鮮血印記|血液印記|深淵領主印記|未揭露|unrevealed|bloodline|blood mark/i.test(text))throw Error('特殊上限、印記或未揭露詞需個別核對，已停止推算。')
 const level=Number(text.match(/^(?:物品等級|Item Level)\s*[:：]\s*(\d+)\s*$/im)?.[1])
 if(!Number.isInteger(level)||level<1||level>100)throw Error('缺少物品等級，不能用需求等級推算。')
 const title=lines.slice(lines.indexOf(headers[0])+1).join('\n').split('---')[0].trim().split('\n').at(-1)
 const bases=forgeBases(data)
 const base=bases.includes(title)?title:baseHint&&bases.includes(baseHint)?baseHint:data.bases[title]?.[0]||
   (rarity==='magic'&&bases.filter(b=>title.includes(b)).sort((a,b)=>b.length-a.length)[0])
 if(!base||!bases.includes(base))throw Error('找不到唯一支援的繁中底材。')
 const type=Object.values(special.bases).find(x=>x[0]===base)?.[1]||
  (base==='符煉制裁者外衣'?data.bases['Runemastered Reckoner Jacket']?.[2]:undefined)
 const pool=forgePool(data,base,level),spec=forgeSpecial(special,base,level)
 if(!pool.length)throw Error('此底材沒有一般詞池。')
 const genesis=forgePool(data,base,level,true),season=seasonMods(type,level,base)
 const mods=[],unknown=[]
 const catalyst=lines.some(l=>/^(?:品質|Quality)\s*[(（].+?[)）].*[1-9]\d*%/i.test(l))
 const sections=text.split(/^-{3,}\s*$/m)
 const last=sections.findIndex(s=>/^(?:物品等級|Item Level)\s*[:：]/mi.test(s))
 for(const section of sections.slice(last+1)){
  for(const block of section.trim().split(/\n(?=\s*\{)/)){
   if(!block.trim())continue
   const header=block.match(/^\s*\{([^}]+)\}/)?.[1]||''
   if(/固定詞綴|附魔|增幅|符文|implicit|rune|enchant/i.test(header)&&!/前綴|後綴|prefix|suffix/i.test(header))continue
   const side=/前綴|prefix/i.test(header)?'P':/後綴|suffix/i.test(header)?'S':''
   const groups=header?[block]:block.split('\n')
   for(const g of groups){
    if(!g.trim()||/^(?:破裂之物|Fractured Item)$/i.test(g.trim())||/^(?:備註|Note|帳號|Account)[:：]|(?:\(implicit\)|\(rune\)|\(enchant\)|\(固定詞綴\)|\(符文\)|\(增幅\))$/i.test(g.trim()))continue
    const bare=g.replace(/^\s*\{[^}]+\}/,'').trim()
    const options=(side?[side]:['P','S']).map(k=>matchForgeMod(pool,g,k)).filter(Boolean)
    let m=options.length===1?options[0]:null
    if(genesis.length){
     const extra=(side?[side]:['P','S']).map(k=>matchForgeMod(genesis,g,k)).filter(Boolean)
     if(extra.length)m=extra.length===1&&!options.length?extra[0]:null
    }
    if(!m&&side&&!/褻瀆|工藝|隱匿|desecrated|veiled|crafted/i.test(header)){
     const clean=compact(bare).replace(/\(\d+[-～~–]\d+\)/g,'').replace(/\(精髓\)$/,'')
     const found=spec.filter(x=>x.side===side&&compact(x.label).replace(/\+/g,'')===clean.replace(/\+?\d+(?:\.\d+)?/g,'#')&&
       +clean.match(/\d+(\.\d+)?/)?.[0]>=x.min&&+clean.match(/\d+(\.\d+)?/)?.[0]<=x.max)
     if(found.length===1&&(/精髓|essence/i.test(g)||!pool.some(x=>x.id===found[0].id)))m=found[0]
    }
    if(!m&&side&&/褻瀆|desecrated/i.test(header)){
     const plain=bare.replace(/\((?:褻瀆|desecrated)\)$/i,'').trim()
     const revealed=matchForgeMod(pool,'{ '+(side==='S'?'後綴':'前綴')+' }\n'+plain,side)
     if(revealed)m={...revealed,desecrated:true}
    }
    if(side!=='P'&&bare.includes('鮮血標記')){
     m=bloodOptions(type,level,base).find(x=>bare.includes(x.text))
    }
    if(forgeTag.test(g))m=readMarker(g,side,pool,mods,level)
    else if(!m||/血鍛|bloodforged/i.test(header))m=readSeason(season,bare,side,header)
    if(!m?.mark&&!m?.forgemark&&catalyst&&!/(?:階級|階層|Tier)\s*[:：]?\s*\d+/i.test(header))m=null
    if(!m||!allowed(mods,m,craftLimits(base,rarity))){unknown.push(g.trim());continue}
    mods.push({...m,actual:bare||m.text,fracture:!!m.fracture||/^(?:已?破裂|已分裂|Fractured)\s*(?:的)?\s*(?:前綴|後綴|Prefix|Suffix)/i.test(header.trim())||/[（(](?:已?破裂|已分裂|fractured)[）)]\s*$/im.test(g)||/(?:前綴|後綴|prefix|suffix).*(?:[（(](?:破裂|fractured)[）)]|[·・]\s*破裂)/i.test(header)})
   }
  }
 }
 if(mods.some(m=>m.forgemark||m.mark)&&mods.some(m=>m.fracture))unknown.push('同時讀到待重鑄與破裂詞，請核對。')
 if(rarity!=='normal'&&!mods.length&&!unknown.length)unknown.push('未讀到詞綴，請重新複製進階說明')
 if(/^(?:破裂之物|Fractured Item)$/im.test(text)&&!mods.some(m=>m.fracture))unknown.push('破裂物品尚未指定破裂詞，請核對。')
 return {base,level,rarity,mods,unknown,qualityText:lines.find(l=>/^(品質|Quality)/i.test(l))||''}
}
