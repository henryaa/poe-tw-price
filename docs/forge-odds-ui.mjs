import {node,check,native} from './ui.mjs'
import {otherOdds,branchOdds} from './forge-odds.mjs'
import {div,row,small,btn,fmt,ex,pct,details,strength} from './forge-controls.mjs'

const ratio=(n,d)=>fmt(n)+' / '+fmt(d)
const chance=p=>p>0&&p<.00001?'<0.001%':p<1&&p>.99999?'>99.999%':pct(p)
export function actionBasis(a){
 const rows=branchOdds(a)
 if(a.type==='essence')return '指定精髓詞必出'+(rows[0].remove?' · 移除 '+rows.length+' 選 1':'')
 if(a.type==='clear')return '安全清位 '+ratio(rows.filter(r=>r.p).length,rows.length)+' 種'
 if(rows.length===1)return ratio(rows[0].hitWeight,rows[0].sum)
 return rows.length+' 種移除分支取平均'
}
export function branchPanel(a){
 const box=details('查看每種移除結果的權重',small('假設各移除分支等機率。先移除，再以剩餘詞重算分母。'))
 for(const b of branchOdds(a)){
  const basis=b.sum?ratio(b.hitWeight,b.sum):b.fixed?'保證附加':b.p?'安全清位':'未安全清位'
  box.append(div('fgLine',small('移除 '+strength(b.remove)),small(basis),node('strong',chance(b.p))))
 }
 return box
}
const kindName={double:'雙抽',same:'同類',clear:'清位',mark:'重鑄',fracture:'破裂'}
export function oddsPanel(f){
 const s=f.s
 const extra=otherOdds(f.model,f.pool,f.prices)
 const box=details('各種方式與權重',small('依本件空位、物等和保詞篩選。額外情境只供單手比較，不會代入整件花費預測。'))
 box.className='fgMethodOdds'
 if(f.season.some(x=>x.id.startsWith('season:mark:'))){
  box.append(check('單一熔爐標記沿用普通權重（假設）',!!s.modelMarks,v=>{s.modelMarks=v;f.change()}))
 }
 const all=[...extra,...f.rescues.map(a=>({...a,kind:'rescue'}))]
 const direct=f.actions.filter(a=>a.type!=='clear'&&a.p>0).sort((a,b)=>a.risk-b.risk||b.p-a.p)
 if(direct.length){
  const list=div('fgRows')
  for(const a of direct){
   const pick=btn(a===f.selected?'已選':'選用',()=>{
    f.stop();f.order=null;f.chosen=a.label;f.sims=[];f.draw(true)
   },a===f.selected)
   list.append(div('fgMethod',row(node('span',a.label),node('strong',chance(a.p))),
    row(small((a.cat?'催化假設 ×'+s.mult+' · ':'')+actionBasis(a)+' · '+ex(a.cost)+(a.risk?' · 失詞 '+chance(a.risk):'')),pick)))
  }
  const best=direct[0]
  box.append(details('一般與精髓 · '+direct.length+' 種 · '+best.label+' '+chance(best.p),
   small('先按失詞風險由低到高，再比新增目標機率。單手命中不代表整件完成。'),list))
 }
 if(native&&(all.length||direct.length))box.append(btn(f.busy?'停止取價':'更新比較材料價格',()=>f.price([...new Set([...direct,...all].flatMap(a=>Object.keys(a.needs)))])))
 const group=(title,rows)=>{
  if(!rows.length)return
  const list=div('fgRows')
  for(const x of rows.sort((a,b)=>(b.p??-1)-(a.p??-1))){
   const basis=x.first?'首抽 '+ratio(x.first.hitWeight,x.first.sum)+' · 兩詞都中 '+chance(x.both):
    x.sum?(x.kind==='clear'||x.kind==='fracture'?'組合 ':'權重 ')+ratio(x.hitWeight,x.sum):
    x.kind==='mark'?'確定升階':x.p===1?'確定轉換':'分布未知'
   const line=div('fgMethod',row(node('span',x.label),node('strong',chance(x.p))),
    row(small(basis+(x.risk?' · 失詞 '+chance(x.risk):'')),
     btn(ex(x.cost)+' · 帳單',()=>{f.order={label:x.label,needs:x.needs};f.jump(2)})))
   if(x.kind==='rescue'||x.kind==='mark')line.append(small([x.reason,x.warning].filter(Boolean).join(' ')))
   list.append(line)
  }
  box.append(node('h3',title),list)
  if(!['mark','rescue'].includes(rows[0].kind))box.append(small(rows[0].reason))
 }
 for(const [key,name] of Object.entries(kindName)){
  group(name+' · '+({double:'至少新增一條目標',same:'共用標籤推算',clear:'安全騰位',fracture:'鎖定已達標詞',mark:'單標記達標'})[key],extra.filter(x=>x.kind===key))
 }
 group('補救 · 新增目標',all.filter(x=>x.kind==='rescue'))
 if(!all.length)box.append(small('目前沒有其他可估算的手法。'))
 box.append(small('褻瀆、血鍛和隨機多標記缺完整分布，僅能核對結果。'))
 return box
}
