import {writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const fresh=process.argv.includes('--fresh');
const folder=new URL(fresh?'./fresh/':'./data/',import.meta.url);
await mkdir(folder,{recursive:true});
const start=fresh?Date.UTC(2026,10,28):Date.UTC(2026,4,29),end=fresh?Date.UTC(2026,11,4):Date.UTC(2026,11,1);
const hour=3600000,spot='https://data-api.binance.vision',future='https://fapi.binance.com';
async function api(host,path,query){
 const url=new URL(path,host);url.search=new URLSearchParams(query);
 for(let attempt=0;attempt<4;attempt++){
  try{const r=await fetch(url,{signal:AbortSignal.timeout(18000)});
   if(!r.ok)throw Error('HTTP '+r.status+' '+url.pathname);
   return await r.json();
  }catch(e){if(attempt===3)throw e;await new Promise(r=>setTimeout(r,600*(1+attempt)))}
 }
}
async function prices(host,path,symbol){
 const bars=[];
 for(let cursor=start;cursor<end;){
  const chunk=await api(host,path,{symbol,interval:'1h',startTime:cursor,endTime:end-1,limit:1000});
  if(!chunk.length)throw Error('empty '+symbol);
  for(const row of chunk){const bar=row.slice(0,5).map(Number);
   if(bar[0]!==cursor||!bar.every(Number.isFinite)||!(bar[3]>0&&bar[3]<=Math.min(bar[1],bar[4])&&bar[2]>=Math.max(bar[1],bar[4])))throw Error('bars '+symbol+' '+cursor);
   bars.push(bar);cursor+=hour;
  }
 }
 return bars;
}
const futuresInfo=await api(future,'/fapi/v1/exchangeInfo',{});
for(const symbol of ['DOGEUSDT','XRPUSDT']){
 const [s,f,m,spotInfo]=await Promise.all([prices(spot,'/api/v3/klines',symbol),prices(future,'/fapi/v1/klines',symbol),prices(future,'/fapi/v1/markPriceKlines',symbol),api(spot,'/api/v3/exchangeInfo',{symbol})]);
 const funding=[];let cursor=start;
 while(cursor<end){
  const page=await api(future,'/fapi/v1/fundingRate',{symbol,startTime:cursor,endTime:end-1,limit:1000});
  if(!page.length)break;
  for(const v of page){const entry=[+v.fundingTime,+v.fundingRate,+v.markPrice];if(!entry.every(Number.isFinite)||entry[2]<=0||entry[0]<(funding.at(-1)?.[0]??0)+1)throw Error('funding');funding.push(entry)}
  cursor=funding.at(-1)[0]+1;if(page.length<1000)break;
 }
 if(!funding.length||funding[0][0]-start>8*hour+1000||end-funding.at(-1)[0]>8*hour+1000||funding.some((v,i)=>i&&v[0]-funding[i-1][0]>8*hour+2000))throw Error('funding coverage '+symbol);
 const filters=[spotInfo.symbols[0].filters,futuresInfo.symbols.find(v=>v.symbol===symbol).filters].map(arr=>arr.filter(v=>['LOT_SIZE','NOTIONAL','MIN_NOTIONAL','MARKET_LOT_SIZE'].includes(v.filterType)));
 const bars=s.map(([t,o,h,l,c],i)=>[t,o,c,f[i][1],f[i][4],m[i][2],m[i][4]]);
 const data={symbol,start,end,columns:['UTC','spotOpen','spotClose','perpOpen','perpClose','markHigh','markClose'],sources:[spot+'/api/v3/klines',future+'/fapi/v1/klines',future+'/fapi/v1/markPriceKlines',future+'/fapi/v1/fundingRate'],filters,bars,funding};
 const bytes=JSON.stringify(data)+'\n';await writeFile(new URL(symbol+'.json',folder),bytes);
 console.log(symbol,bars.length,funding.length,createHash('sha256').update(bytes).digest('hex'));
}
