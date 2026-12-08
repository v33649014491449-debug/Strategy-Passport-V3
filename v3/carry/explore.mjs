import {readFileSync} from 'node:fs';
import {simulateCarry,periods} from './ledger.mjs';
const data=JSON.parse(readFileSync(new URL('./data/DOGEUSDT.json',import.meta.url)));
const rows=[];
for(const exposure of [.35,.6,.9]){
 for(const minRate of [.0001,.0002,.0003,.0005,.0008]){
  for(const payments of [1,2,3,4,6,8]){
   const opts={exposure,minRate,payments};
   const a=simulateCarry(data,Date.UTC(2026,5,1),Date.UTC(2026,8,1),opts);
   const b=simulateCarry(data,Date.UTC(2026,8,1),Date.UTC(2026,10,1),opts);
   const c=simulateCarry(data,Date.UTC(2026,10,1),Date.UTC(2026,11,1),opts);
   rows.push({exposure,minRate,payments,train:+(a.net-40).toFixed(5),validate:+(b.net-40).toFixed(5),holdout:+(c.net-40).toFixed(5),trades:[a.roundTrips,b.roundTrips,c.roundTrips]});
  }
 }
}
console.table(rows.filter(r=>r.train>0).sort((a,b)=>b.train-a.train).slice(0,20));
console.table(rows.filter(r=>r.train>0&&r.validate>0).sort((a,b)=>b.holdout-a.holdout).slice(0,20));
