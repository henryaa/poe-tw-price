import {node,button,labeled} from './ui.mjs'
import {sideName} from './forge-engine.mjs'
const div=(cls,...children)=>{const d=node('div','',cls);d.append(...children);return d}
const row=(...c)=>div('fgRow',...c),grid=(...c)=>div('fgGrid',...c)
const txt=(t,cls='')=>node('p',t,cls),small=t=>node('small',t),head=t=>node('h3',t)
const btn=(s,fn,primary=false)=>button(s,fn,primary?'fgMain':'fgBtn')
const fmt=n=>Number.isFinite(n)?n.toLocaleString('zh-TW',{maximumFractionDigits:3}):'—'
const ex=n=>Number.isFinite(n)?fmt(n)+' Ex':'待估'
const pct=n=>Number.isFinite(n)?fmt(n*100)+'%':'待估'
const tag=m=>sideName[m.side]+(m.forgemark?' · 熔爐標記':m.season?' · 賽季專屬':m.genesis?' · 創生特殊':m.mark?' · 鮮血標記':m.essence?' · '+m.essence:m.veiled?' · 褻瀆':' T'+m.tier)
const strength=m=>m.actual||m.text
function input(placeholder,value=''){
 const i=node('input');i.placeholder=placeholder;i.value=value??'';i.setAttribute('aria-label',placeholder);return i
}
function num(name,v,fn,min=0,max=1e9,step='any'){
 const i=input('待填',v);i.type='number';i.min=min;i.max=max;i.step=step;i.setAttribute('aria-label',name)
 i.onchange=()=>{if(!i.validity.valid){i.reportValidity();i.value=v??'';return}fn(i.value===''?null:i.valueAsNumber)}
 return labeled(name,i)
}
function choice(name,opts,val,fn){
 const i=node('select');i.setAttribute('aria-label',name)
 for(const [v,t] of Object.entries(opts))i.add(new Option(t,v))
 i.value=val;i.onchange=()=>fn(i.value)
 return labeled(name,i)
}
function details(title,...c){const d=node('details');d.append(node('summary',title),...c);return d}
function metric(k,v){return div('fgMetric',small(k),node('strong',v))}
export {div,row,grid,txt,small,head,btn,fmt,ex,pct,tag,strength,input,num,choice,details,metric}
