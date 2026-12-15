import {analyze} from './analysis.mjs'
import {button,go,node,toast} from './ui.mjs'

const categories={Boots:'Boots',Gloves:'Gloves',Helmet:'Helmets','Body Armour':'Body_Armours',Belt:'Belts',Ring:'Rings',
  Amulet:'Amulets',Spear:'Spears',Wand:'Wands',Sceptre:'Sceptres',Bow:'Bows',Shield:'Shields',Crossbow:'Crossbows',Quiver:'Quivers',
  Staff:'Staves',Quarterstaff:'Quarterstaves',Warstaff:'Quarterstaves',Focus:'Foci',Buckler:'Bucklers',Talisman:'Talismans',
  'One Hand Mace':'One_Hand_Maces','Two Hand Mace':'Two_Hand_Maces',Dagger:'Daggers',Claw:'Claws',Flail:'Flails'}
const armour=new Set(['Boots','Gloves','Helmet','Body Armour','Shield'])
let dictionary,loading
export function loadLibrary(){
  loading??=fetch(new URL('./data/lexicon.json',import.meta.url)).then(r=>{
    if(!r.ok)throw Error()
    return r.json()
  }).then(values=>{dictionary=values;return true}).catch(()=>{loading=null;return false})
  return loading
}
const slug=text=>encodeURIComponent(text.trim().replaceAll(' ','_')).replace(/[!'()*]/g,l=>'%'+l.charCodeAt(0).toString(16).toUpperCase())
export function pagesFor(sheet,dict=dictionary){
  if(!dict||sheet?.game!==2)return null
  const item=sheet.item
  const isBase=!!(sheet.rare||sheet.unid&&!sheet.candidate)
  const names=isBase?[sheet.base,item?.baseType]:[sheet.name,item?.info?.name,sheet.base]
  const key=names.find(n=>n&&Object.hasOwn(dict,n))
  if(!key)return null
  const options=dict[key]
  const ref=options.length===1?options[0]:options.find(n=>n===item?.info?.refName)
  if(!ref||ref.length>145||/[/\\?#\x00-\x1f]|^\.+$/.test(ref))return null
  const db='https://poe2db.tw/tw/'
  const wiki='https://www.poe2wiki.net/wiki/'
  const pages={name:key,db:db+slug(ref.replaceAll("'",'')),wiki:wiki+slug(ref)}
  if(isBase&&Object.hasOwn(categories,item?.category)){
    let group=categories[item.category]
    if(armour.has(item.category)){
      const suffix=(item.armourAR?'_str':'')+(item.armourEV?'_dex':'')+(item.armourES?'_int':'')
      if(!suffix)return pages
      group+=suffix
    }
    pages.mods=db+group+'#ModifiersCalc'
  }
  return pages
}
export function bookButtons(sheet){
  const pages=pagesFor(sheet)
  if(!pages)return null
  const buttons=node('div','','bookButtons')
  for(const [key,title] of [['db','編年史'],['mods','詞綴庫'],['wiki','Wiki']]){
    if(!pages[key])continue
    const b=button(title+' ↗',()=>go(pages[key]),'link')
    b.title=(key==='wiki'?'英文 Wiki':key==='mods'?'編年史詞綴表':'編年史物品頁')+' · '+pages.name
    buttons.append(b)
  }
  return buttons
}
export function listingBooks(item,game){
  const unique=['Unique','Relic','傳奇'].includes(item.rarity)
  const unknown=item.flags?.includes('未鑑定')
  return bookButtons({game,rare:!unique||unknown,name:item.name,base:item.base||item.baseType})
}
export function fromShortcut(text,market,site){
  try{
    const sheet=analyze(text,market)
    const pages=pagesFor(sheet)
    if(!pages||!['db','wiki'].includes(site))throw Error()
    go(pages[site])
    return true
  }catch{
    toast('無法確認二代物品的百科頁，請複製完整繁中物品再試。')
    return false
  }
}
