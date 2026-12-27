import {factorOf} from './board.mjs'

export const scaleCoins=['divine','chaos','exalted']
export const limits={divine:[0.01,1000,1],chaos:[0.1,10000,3]}
export function scaleSettings(raw){
  const coins=scaleCoins.filter(c=>Array.isArray(raw?.coins)&&raw.coins.includes(c))
  const settings={coins:coins.length?coins:[...scaleCoins]}
  for(const [c,[min,max,fallback]] of Object.entries(limits)){
    const n=raw?.[c]
    settings[c]=Number.isFinite(n)&&n>=min&&n<=max?n:fallback
  }
  return settings
}

// 降序比對已開啟的檔位，最後一檔接收其餘金額。缺少必要匯率時不猜檔位。
export function priceTier(price,coin,rates,settings=scaleSettings()){
  const original={price,coin,level:null}
  if((!scaleCoins.includes(coin)&&coin!=='chance')||!Number.isFinite(price)||price<=0)return original
  for(const target of settings.coins){
    const factor=factorOf(coin,target,rates||new Map())
    const n=price*factor
    if(!Number.isFinite(n)||n<=0)return original
    if(target===settings.coins.at(-1)||n>=settings[target]*(1-1e-12))
      return {price:n,coin:target,level:target}
  }
  return original
}
