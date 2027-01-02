export const defaults={quick:'Ctrl+D',locked:'Ctrl+Alt+D',menu:'Shift+Space',scan:'Ctrl+Shift+R',
  dbKey:'Ctrl+Alt+B',wikiKey:'Ctrl+Alt+W',journey:'Ctrl+Shift+J',pinRoute:'Ctrl+Shift+K',
  split:'Ctrl+Shift+S',pause:'Ctrl+Shift+Y',prev:'Ctrl+Shift+H',next:'Ctrl+Shift+N',board:'Ctrl+Shift+G',
  autoGame:true,overlay:true,tray:true,instant:true,releaseNotice:false,reuseRegion:false,
  buffer:0,tolerance:10,theme:'gilded',motion:'auto',font:'normal',opacity:100}
export const keyLabels={quick:'快速查價',locked:'鎖定查價',menu:'懸浮工具選單',scan:'單次畫面辨識',
  dbKey:'物品編年史',wikiKey:'物品 Wiki',journey:'章節助手',pinRoute:'釘選或收起旅程卡',
  split:'起跑或分段',pause:'暫停或繼續',prev:'旅程上一站',next:'旅程下一站',board:'二代整頁掃價'}
const chords=(prefix,letters)=>[...letters].map(c=>prefix+c)
const extras=chords('Ctrl+Shift+','ABEFGHIJKLNOQSUWXYZ')
const books=chords('Ctrl+Alt+','BILNOWXZ')
export const keysets={
  quick:chords('Ctrl+','DEFGHJKMPQRTUY'),locked:chords('Ctrl+Alt+','DEFGHJKMPQRTUY'),
  menu:['Shift+Space','Ctrl+Space','Ctrl+Shift+M','Ctrl+Shift+F'],scan:chords('Ctrl+Shift+','RDTP'),
  dbKey:books,wikiKey:books,journey:extras,pinRoute:extras,split:extras,pause:extras,prev:extras,next:extras,board:extras
}
export const booleans={autoGame:'依前景遊戲切換版本，保留編輯中的物品',overlay:'使用遊戲內懸浮面板',
  instant:'已鑑定傳奇、寶石、通貨、換界石與碑牌直接查價',tray:'顯示系統匣圖示',reuseRegion:'本次執行記住二代辨識框，視窗尺寸改變後重新框選',
  releaseNotice:'啟動時向 GitHub 檢查新版（每天至多一次，不會自動安裝）'}
export const themeOptions=[['gilded','黯金'],['night','星夜'],['jade','碧淵'],['iris','暮紫'],['amber','暖砂'],['artisan','琢玉'],['orbit','星軌'],['tide','澄潮'],['ember','燼紋']]
export const fontOptions=[['normal','標準'],['large','大字'],['xlarge','特大']]
export const motionOptions=[['auto','依系統設定'],['off','關閉動效']]
export const buffers=[0,1,2,3]
export const tolerances=[0,5,10,15,20,25,30,40,50]
export const opacitySteps=[100,95,90,80]
export function sanitizeOptions(data){
  const result={...defaults},used=new Set()
  for(const key of Object.keys(booleans))if(typeof data?.[key]==='boolean')result[key]=data[key]
  for(const [key,values] of Object.entries({theme:themeOptions.map(r=>r[0]),motion:motionOptions.map(r=>r[0]),font:fontOptions.map(r=>r[0]),opacity:opacitySteps,tolerance:tolerances,buffer:buffers})){
    if(values.includes(data?.[key]))result[key]=data[key]
  }
  for(const [key,choices] of Object.entries(keysets)){
    const value=data?.[key]===''||choices.includes(data?.[key])?data[key]:defaults[key]
    result[key]=used.has(value)?'':value
    if(value)used.add(value)
  }
  return result
}
export function conflict(values,key,chord){
  return chord&&Object.keys(keysets).find(other=>other!==key&&values[other]===chord)
}
