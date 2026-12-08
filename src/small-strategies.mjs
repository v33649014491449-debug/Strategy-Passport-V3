export const DAY=86400000, WINDOW=64;
export const DICE=[
 ['通道突破','收盘突破前 20 日最高价入场，跌破前 10 日最低价退出。'],
 ['放量突破','突破前 10 日高点且成交量达到前 20 日均量的 1.5 倍入场，收于 10 日均线下退出。'],
 ['斐波那契回踩','前 20 日先低后高，回踩 38.2%–61.8% 区域后阳线收复中点入场，失守区间低点或 10 日均线退出。'],
 ['SMC 扫低收回','盘中跌破前 10 日最低价，收盘回到支撑上方且位于当日振幅上半区入场，10 天或失守信号低点退出。'],
 ['裸 K 二探不破','至少隔两根日线后二次测试前低，误差 1% 以内，低点守住且收盘突破前一日高点入场，10 天或失守信号低点退出。'],
 ['均线顺势','10 日均线高于 30 日均线且收盘在 30 日均线上入场，任一条件失效退出。']
];
export function capitalOK(n){
 if(typeof n!=='number'||!Number.isFinite(n)||n<=0||n>40||Math.round(n*100)/100!==n)throw new Error('模拟入金须为 0.01–40.00 USDT，最多两位小数');
 return n;
}
export const sizeFor=face=>face<=2?50:face<=4?75:95;
export const barsEnd=at=>Math.floor((at-10000)/DAY)*DAY;
export function validBars(bars,at){
 const end=barsEnd(at);
 return Array.isArray(bars)&&bars.length===WINDOW&&bars.every((r,i)=>Array.isArray(r)&&r.length===6&&r[0]===end-(WINDOW-i)*DAY&&r.slice(1).every(Number.isFinite)&&Math.min(r[1],r[4])>=r[3]&&Math.max(r[1],r[4])<=r[2]&&r[3]>0&&r[5]>=0);
}
const mean=(rows,col)=>rows.reduce((sum,r)=>sum+r[col],0)/rows.length;
const extreme=(rows,col,fn)=>fn(...rows.map(r=>r[col]));
const cache=new WeakMap();
export function signals(bars,at,previous=null){
 if(!validBars(bars,at))return null;
 const lastDay=bars.at(-1)[0];
 if(previous?.[0]?.day===lastDay)return previous;
 const continuous=previous?.[0]?.day===lastDay-DAY;
 if(!continuous&&cache.has(bars))return cache.get(bars);
 const active=continuous?previous.map(d=>d.on):Array(6).fill(false);
 const since=continuous?previous.map(d=>d.since):Array(6).fill(0),stop=continuous?previous.map(d=>d.stop):Array(6).fill(0);
 let descriptions=[];
 for(let i=continuous?bars.length-1:30;i<bars.length;i++){
  const [,open,high,low,close,vol]=bars[i],prior=bars.slice(i-20,i),ten=prior.slice(-10);
  const max=extreme(prior,2,Math.max),min=extreme(prior,3,Math.min),lo10=extreme(ten,3,Math.min),hi10=extreme(ten,2,Math.max);
  const ma10=mean(bars.slice(i-9,i+1),4),ma30=mean(bars.slice(i-29,i+1),4),avgVol=mean(prior,5);
  const support=extreme(prior.slice(0,-2),3,Math.min);
  const fibTop=max-.382*(max-min),fibBottom=max-.618*(max-min);
  const upLeg=prior.findIndex(r=>r[3]===min)<prior.findIndex(r=>r[2]===max);
  const trend=ma10>ma30&&close>ma30;
  const buys=[close>max,close>hi10&&vol>=1.5*avgVol,
   upLeg&&low>=fibBottom&&low<=fibTop&&close>(max+min)/2&&close>open,
   low<lo10&&close>lo10&&close>(low+high)/2,
   prior.slice(-2).every(r=>r[3]>=support)&&low>=support&&low<=support*1.01&&close>bars[i-1][2],trend];
  const exits=[close<lo10,close<ma10,close<ma10||close<min,
   bars[i][0]-since[3]>=10*DAY||close<stop[3],bars[i][0]-since[4]>=10*DAY||close<stop[4],!trend];
  descriptions=['前 20 日高点 '+max.toFixed(2),'成交量为前 20 日均量的 '+(avgVol?vol/avgVol:0).toFixed(2)+' 倍',
   '回踩区 '+fibBottom.toFixed(2)+'–'+fibTop.toFixed(2),'前 10 日支撑 '+lo10.toFixed(2),
   '第一次测试低点 '+support.toFixed(2),'10 / 30 日均线 '+ma10.toFixed(2)+' / '+ma30.toFixed(2)];
  for(let k=0;k<6;k++){
   if(active[k]){if(exits[k])active[k]=false}
   else if(buys[k]){active[k]=true;since[k]=bars[i][0];stop[k]=low}
  }
 }
 const result=active.map((on,i)=>({on,day:lastDay,since:since[i],stop:stop[i],why:descriptions[i]+'，'+(on?'持仓条件有效':'当前没有持仓信号')}));
 if(!continuous)cache.set(bars,result);return result;
}
let candleCache;
export async function loadDaily(at){
 const end=barsEnd(at);
 if(candleCache?.end===end)return candleCache.rows;
 const u=new URL('https://data-api.binance.vision/api/v3/klines');
 u.search=new URLSearchParams({symbol:'BTCUSDT',interval:'1d',endTime:end-1,limit:WINDOW});
 const r=await fetch(u,{signal:AbortSignal.timeout(4500)});
 if(!r.ok)throw new Error('日线行情不可用');
 const rows=(await r.json()).map(row=>row.slice(0,6).map(Number));
 if(!validBars(rows,at))throw new Error('日线缺失或未收盘');
 candleCache={end,rows};return rows;
}
