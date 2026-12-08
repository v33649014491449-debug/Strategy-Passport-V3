import {readFileSync,writeFileSync} from 'node:fs';
import {simulateCarry,periods} from './ledger.mjs';
const get=name=>JSON.parse(readFileSync(new URL('./data/'+name+'.json',import.meta.url)));
const all={};
for(const name of ['DOGEUSDT','XRPUSDT']){
 const d=get(name);
 all[name]=periods.map(([label,start,end])=>{
  const result=simulateCarry(d,start,end),costly=simulateCarry(d,start,end,{stress:2}),fast=simulateCarry(d,start,end,{daily:true});
  console.log(name,label,[result.net,costly.net,fast.net,result.hold].map(n=>n.toFixed(4)),result.roundTrips,fast.roundTrips);
  return {...result,label,stressNet:costly.net,fastNet:fast.net,fastTrips:fast.roundTrips};
 });
}
writeFileSync(new URL('./report.json',import.meta.url),JSON.stringify(all));
