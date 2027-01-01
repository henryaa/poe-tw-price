import {comparison,sample,difference} from './appraisal.mjs'
import {affixIndex,affixKinds} from './affixes.mjs'
import {money} from './core.mjs'
import {$,amount,button,choices,native,node,send,showDialog,toast} from './ui.mjs'

let sequence=1000000000
const waitMs=buffer=>(2.4+Math.max(0,Number(buffer)||0))*1000

export class Appraisal{
  constructor(owner){
    this.owner=owner
    $('auditClose').onclick=()=>this.close()
    $('audit').onclose=()=>{if(!$('audit').open)this.cancel()}
    $('auditCancel').onclick=()=>this.cancel()
    $('auditStart').onclick=()=>this.start()
  }
  cancel(){
    clearTimeout(this.timer)
    clearTimeout(this.timeout)
    this.expected=null
    this.running=false
    $('auditCancel').hidden=true
    $('auditStart').disabled=false
    $('auditCurrency').disabled=$('auditCurrency').options.length<2
    if(this.next&&this.next<=this.rows?.length)$('auditStatus').textContent='已停止，保留已完成的比較。'
  }
  close(){
    this.cancel()
    $('audit').close()
  }
  show(job,currency){
    const {sheet,db,prefs}=this.owner.getState()
    if(!sheet||job.realm==='intl'||job.game!==2||job.op!=='search'||job.parts||this.owner.pending)return
    this.job=job
    this.buffer=prefs.buffer
    this.index=affixIndex(db.trade)
    this.next=0
    const fixed=job.body.query.filters.trade_filters?.filters?.price?.option
    const units=fixed?[fixed]:job.coins||[...new Set([currency,'chaos','divine','exalted'].filter(Boolean))]
    const select=$('auditCurrency')
    choices(select,units.map(k=>[k,money[k]||db.currencies.get(k)||k]),fixed||currency||units[0])
    select.disabled=units.length===1
    const target=job.body.query
    const scope=target.type||sheet.category
    $('auditTitle').textContent=[target.name||sheet.name,scope].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ')||sheet.base
    $('auditLeague').textContent=job.league+(job.trial?' · 試查 '+job.trial.label:'')
    select.onchange=()=>this.prepare(sheet)
    this.prepare(sheet)
    showDialog('audit')
    $('audit').scrollTop=0
  }
  label(row){
    if(row.title)return row.title
    const names=row.filters.map(f=>{
      const stat=this.index.byId.get(f.id)
      return stat?affixKinds[stat.kind]+' · '+stat.label:f.id
    })
    const labels=[...new Set(names)]
    return '移除 '+labels.slice(0,2).join('／')+(labels.length>2?' 等 '+labels.length+' 項':'')+
      (row.logic==='count'?'（整組）':'')
  }
  prepare(sheet){
    this.cancel()
    this.next=0
    this.currency=$('auditCurrency').value
    this.rows=comparison(this.job,this.currency,sheet.source?.base||(sheet.finder?null:sheet.base))
    this.unit=$('auditCurrency').selectedOptions[0]?.textContent
    $('auditStatus').textContent=!this.rows.length?'尚無可比較的詞綴條件。':native?
      '將依序查詢 '+this.rows.length+' 組，每組讀取首批 10 筆。':'網頁版可逐組開啟台服查詢，Windows 版可自動比較。'
    $('auditStart').hidden=!native||!this.rows.length
    $('auditStart').textContent='開始分析'
    $('auditRows').replaceChildren()
    for(const row of this.rows){
      const label=this.label(row)
      const line=node('div','','auditRow')
      const text=node('div',label)
      if(row.filters){
        text.title=row.filters.map(f=>f.id).join('、')
        const v=row.filters[0].value
        if(v&&row.logic!=='not'&&row.filters.every(f=>JSON.stringify(f.value)===JSON.stringify(v))){
          const bounds=[v.min!=null?'≥ '+amount(v.min):'',v.max!=null?'≤ '+amount(v.max):''].filter(Boolean)
          if(bounds.length)text.append(node('small',bounds.join(' · ')))
        }
      }
      const link=button('交易站 ↗',()=>{
        try{this.owner.open({...this.job,body:row.body})}catch(e){toast(e.message)}
      },'link')
      link.setAttribute('aria-label',label+'，前往交易站')
      row.value=node('strong','—')
      row.count=node('small','')
      row.gap=node('span','—')
      const price=node('div')
      price.append(row.value,row.count)
      text.append(link)
      line.append(text,price,row.gap)
      $('auditRows').append(line)
    }
  }
  start(){
    if(!native||this.running||!this.rows?.length||!$('audit').open)return
    this.running=true
    this.next=0
    $('auditStart').disabled=true
    $('auditCurrency').disabled=true
    $('auditCancel').hidden=false
    for(const row of this.rows){
      row.result=null
      row.value.textContent=row.gap.textContent='—'
      row.count.textContent=''
      row.gap.className=''
    }
    this.schedule()
  }
  schedule(){
    $('auditStatus').textContent='準備查詢 '+(this.next+1)+' / '+this.rows.length+' · '+this.label(this.rows[this.next])
    this.timer=setTimeout(()=>{
      if(!this.running||!$('audit').open)return
      const {game,league}=this.job
      const state=this.owner.getState()
      if(state.game!==game||state.league!==league||this.owner.pending){this.cancel();return}
      this.expected=++sequence
      this.timeout=setTimeout(()=>this.finish('本次查詢逾時，已停止。'),30000)
      send({action:'price',id:this.expected,op:'search',sampleOnly:true,game,league,body:JSON.stringify(this.rows[this.next].body)})
    },waitMs(this.buffer))
  }
  finish(text){
    this.cancel()
    $('auditStart').textContent='重新分析'
    $('auditStatus').textContent=text
  }
  accept(msg){
    if(!this.running||this.expected==null||msg.id!==this.expected)return
    clearTimeout(this.timeout)
    this.expected=null
    if(msg.error||msg.retry){
      this.finish(msg.retry?'交易站限制頻率，已停止。請等 '+msg.retry+' 秒再試。':msg.error)
      return
    }
    const row=this.rows[this.next]
    try{row.result=sample(row.body,msg,this.currency,this.job.finder)}catch(e){this.finish(e.message);return}
    const {count,median,total}=row.result
    row.value.textContent=count?amount(median):total?'無樣本':'無掛單'
    row.count.textContent=count+' 位賣家'
    const gap=difference(this.rows[0].result,row.result)
    if(this.next===0)row.gap.textContent='基準'
    else if(row.reference)row.gap.textContent='參考'
    else if(gap==null)row.gap.textContent='樣本不足'
    else{
      row.gap.textContent=(gap>0?'+':'')+amount(gap)
      row.gap.className=gap>0?'gain':gap<0?'loss':''
    }
    if(++this.next===this.rows.length)this.finish('已比較 '+this.next+' 組 · '+this.unit+' · '+new Date().toLocaleTimeString('zh-TW',{hour12:false}))
    else this.schedule()
  }
}
