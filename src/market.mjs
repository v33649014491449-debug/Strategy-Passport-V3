import { createChart, CandlestickSeries, HistogramSeries, ColorType } from 'lightweight-charts';
import { START, WINDOWS } from './rules.mjs';
export const money=cents=>(cents/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function series(count,start,end,time,seed) {
  let prev=start;
  return Array.from({length:count},(_,i)=>{
    const t=(i+1)/count;
    const wave=(Math.sin(t*11+seed)*65+Math.sin(t*25+seed*.7)*32+Math.sin(t*74+seed)*20)*Math.sin(Math.PI*t);
    const close=i===count-1?end:Math.round(start+(end-start)*t+wave*100);
    const item={time:time+i*60,open:prev/100,high:(Math.max(prev,close)+220+Math.abs(Math.sin(i*4+seed))*950)/100,
      low:(Math.min(prev,close)-180-Math.abs(Math.cos(i*3))*830)/100,close:close/100,value:Math.round(15+Math.abs(close-prev)/100+Math.abs(Math.sin(i*3.2))*24)};
    prev=close;return item;
  });
}
function group(rows,size) {
  return rows.reduce((bars,row,i)=>{
    if(i%size===0) bars.push({...row});
    else{const bar=bars.at(-1);bar.high=Math.max(bar.high,row.high);bar.low=Math.min(bar.low,row.low);bar.close=row.close;bar.value+=row.value}
    return bars;
  },[]);
}
export function createMarket(el) {
  const chart=createChart(el,{autoSize:true,layout:{background:{type:ColorType.Solid,color:'#15191f'},textColor:'#9ca6b5',fontSize:11,attributionLogo:false},
    grid:{vertLines:{color:'#22272d'},horzLines:{color:'#2a2f36'}},rightPriceScale:{borderVisible:false,minimumWidth:66,scaleMargins:{top:.1,bottom:.23}},
    timeScale:{borderVisible:false,timeVisible:true,secondsVisible:false,tickMarkFormatter:t=>new Date(t*1000).toISOString().slice(11,16)},
    localization:{locale:'en-US',timeFormatter:t=>new Date(t*1000).toISOString().slice(11,16)+' UTC'},handleScroll:false,handleScale:false});
  const bars=chart.addSeries(CandlestickSeries,{upColor:'#38c69d',downColor:'#ef7185',wickUpColor:'#38c69d',wickDownColor:'#ef7185',borderVisible:false,priceLineColor:'#7d8b88',priceLineWidth:1});
  const volumes=chart.addSeries(HistogramSeries,{priceScaleId:'vol',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});
  volumes.priceScale().applyOptions({scaleMargins:{top:.82,bottom:.025}});
  let range;
  new ResizeObserver(()=>{if(range && el.clientWidth)chart.timeScale().setVisibleLogicalRange(range)}).observe(el);
  return function update(i,period,revealed) {
    const [start,entry,exit]=WINDOWS[i],time=START-(3-i)*7200;
    const observations=series(60,start,entry,time,2+i);
    const rows=revealed?observations.concat(series(15,entry,exit,time+3600,7+i)):observations;
    const data=group(rows,period);
    bars.setData(data);volumes.setData(data.map(b=>({time:b.time,value:b.value,color:b.close>=b.open?'#285347':'#583b45'})));
    range={from:-1,to:75/period};chart.timeScale().setVisibleLogicalRange(range);
    return Math.round(Math.max(...observations.map(b=>b.high))*100);
  };
}

