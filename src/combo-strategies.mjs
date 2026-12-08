export {capitalOK,sizeFor} from './small-strategies.mjs';
export const BAR_MS = 300000;
export const WINDOW = 48;
export const COMBO_FORMAT = 'strategy-passport-combo-1';
export const COMBOS = [
  {name:'顺势量价突破',group:'常用',description:'价格在两小时成交量加权均价之上，收盘突破前六根高点，成交量达到近一小时均量。'},
  {name:'趋势回踩承接',group:'常用',description:'一小时均价高于三小时均价，近三根回踩短均线后收阳，成交量达到常态的 70%。'},
  {name:'区间扫低收回',group:'常用',description:'近三根触及此前一小时低点，收盘回到支撑上方和当根振幅上半区，成交量达到常态的 80%。'},
  {name:'波动扩张突破',group:'备选',description:'收盘越过前一根高点，波幅超过近两小时常态，价格站上加权均价且量能确认。'},
  {name:'折价反弹确认',group:'备选',description:'近三根低点偏离两小时加权均价至少一个 ATR，收盘高于前收并收在振幅上半区，量能确认。'}
];
export function features(bars,index=bars.length-1){
  if(index<WINDOW-1||index>=bars.length)return null;
  const [at,open,high,low,close,volume]=bars[index];
  let sum12=0,sum36=0,volume12=0,weighted=0,weights=0,atrSum=0,rangeSum=0;
  let high6=-Infinity,lowPrior=Infinity,low3=Infinity;
  for(let k=index-35;k<=index;k++){
    const [, ,h,l,c,v]=bars[k],age=index-k;
    sum36+=c;
    if(age<12)sum12+=c;
    if(age>0&&age<=12)volume12+=v;
    if(age<24){weighted+=(h+l+c)/3*v;weights+=v}
    const tr=Math.max(h-l,Math.abs(h-bars[k-1][4]),Math.abs(l-bars[k-1][4]));
    if(age>0&&age<=12)atrSum+=tr;
    if(age>0&&age<=24)rangeSum+=tr;
    if(age>0&&age<=6)high6=Math.max(high6,h);
    if(age>=3&&age<15)lowPrior=Math.min(lowPrior,l);
    if(age<3)low3=Math.min(low3,l);
  }
  return {at,open,high,low,close,previousClose:bars[index-1][4],previousHigh:bars[index-1][2],
    ma12:sum12/12,ma36:sum36/36,vwap:weights?weighted/weights:close,
    ratio:volume12?volume/(volume12/12):0,atr:atrSum/12,averageRange:rangeSum/24,high6,lowPrior,low3};
}
export function decide(policy,f,position=null){
  if(!f||!COMBOS[policy])throw new RangeError('组合或 K 线无效');
  if(position){
    const stop=position.entry-Math.max(2.2*position.atr,.006*position.entry);
    const target=position.entry+Math.max(4.5*position.atr,.012*position.entry);
    const expired=f.at+BAR_MS-position.at>=48*BAR_MS;
    const exit=f.close<=stop||f.close>=target||expired;
    return {buy:false,exit,why:exit?(expired?'持仓达到 4 小时':f.close<=stop?'收盘触发止损':'收盘触发止盈'):'持仓中，等待收盘止损、止盈或四小时时限'};
  }
  if((f.at+BAR_MS)%(6*BAR_MS)!==0)return {buy:false,exit:false,why:'等待下一个 UTC 整点或半点收盘确认'};
  const aboveMid=f.close>(f.high+f.low)/2;
  const gates=[
    [f.close>f.vwap,f.close>f.high6,f.ratio>=1],
    [f.ma12>f.ma36,f.low3<=f.ma12&&f.close>f.ma12&&f.close>f.open,f.ratio>=.7],
    [f.low3<=f.lowPrior,f.close>f.lowPrior&&aboveMid,f.ratio>=.8],
    [f.close>f.vwap,f.high-f.low>f.averageRange&&f.close>f.previousHigh,f.ratio>=.9],
    [f.low3<=f.vwap-f.atr,f.close>f.previousClose&&aboveMid,f.ratio>=.8]
  ][policy];
  const buy=gates.every(Boolean)&&f.atr>0;
  const labels=[['加权均价','六根突破'],['均线方向','回踩收阳'],['支撑测试','收回支撑'],['加权均价','波幅扩张突破'],['偏离均价','反弹确认']][policy];
  const why=labels.concat('量能 '+f.ratio.toFixed(2)+' 倍').map((label,i)=>label+(gates[i]?' ✓':' ×')).join(' · ');
  return {buy,exit:false,why};
}
export const cut5=at=>Math.floor((at-5000)/BAR_MS)*BAR_MS;
export function validComboBars(bars,at){
  const end=cut5(at);
  return Array.isArray(bars)&&bars.length===WINDOW&&bars.every((r,i)=>Array.isArray(r)&&r.length===6&&r.every(Number.isFinite)&&r[0]===end-(WINDOW-i)*BAR_MS&&r[3]>0&&r[2]>=Math.max(r[1],r[4])&&r[3]<=Math.min(r[1],r[4])&&r[5]>=0);
}
let cache;
export async function loadComboBars(at){
  const end=cut5(at);
  if(cache?.end===end)return cache.bars;
  const url=new URL('https://data-api.binance.vision/api/v3/klines');
  url.search=new URLSearchParams({symbol:'BTCUSDT',interval:'5m',endTime:end-1,limit:WINDOW});
  const response=await fetch(url,{signal:AbortSignal.timeout(4500)});
  if(!response.ok)throw new Error('五分钟行情不可用');
  const bars=(await response.json()).map(row=>row.slice(0,6).map(Number));
  if(!validComboBars(bars,at))throw new Error('五分钟行情不完整');
  cache={end,bars};return bars;
}
