export const HOUR=3600000;
const DAY=24*HOUR;
export function simulateCarry(data,start,end,{capital=40,stress=1,daily=false,gate=false}={}){
 if(!(capital>0&&capital<=40)||end<=start||start%HOUR||end%HOUR)throw Error('无效的本金或时间窗口');
 const bars=data.bars.filter(row=>row[0]>=start&&row[0]<end);
 if(bars.length!==(end-start)/HOUR||bars.some((row,i)=>row[0]!==start+i*HOUR))throw Error('缺少连续行情');
 const spotFee=.001*stress,perpFee=.0005*stress,slippage=.0002*stress;
 const points=[],events=[],payments=[];
 let pos=null,fees=0,slip=0,income=0,realizedBasis=0,roundTrips=0,peak=capital,dd=0;
 const holdQty=Math.floor(capital/(bars[0][1]*(1+slippage)*(1+spotFee)));
 const holdCash=capital-holdQty*bars[0][1]*(1+slippage)*(1+spotFee);
 const stream=data.funding.filter(r=>r[0]>=start&&r[0]<end);
 let nextPay=0;
 function cost(q,s,p,buySpot){
  slip+=q*(s+p)*slippage;
  fees+=q*(s*(buySpot?1+slippage:1-slippage)*spotFee+p*(buySpot?1-slippage:1+slippage)*perpFee);
 }
 function change(s,p){return pos?pos.q*((s-pos.s)-(p-pos.p)):0}
 function value(s,p){return capital+realizedBasis+income-fees-slip+change(s,p)}
 for(const [t,so,sc,fo,fc,markHigh] of bars){
  let action=pos?'继续对冲':'等待',reason=pos?'两腿数量相同，持有至退出':'等待已结算的三笔资金费之和转正';
  // Funding within this hour belongs to an existing hedge. Entry is permitted only
  // on a whole hour strictly apart from any scheduled payment (one hour after 8h boundary).
  const payHour=Math.floor((t%(8*HOUR))/HOUR)===1;
  const within=[];
  while(nextPay<stream.length&&stream[nextPay][0]<t+HOUR){within.push(stream[nextPay++])}
  function close(s,p,at,why){
   realizedBasis+=change(s,p);cost(pos.q,s,p,false);events.push({t:at,action:'平仓',q:pos.q,s,p,reason:why});
   pos=null;roundTrips++;action='平仓';reason=why;
  }
  if(daily&&pos&&t%DAY===2*HOUR){close(so,fo,t,'高换手对照每天平仓一次')}
  else if(!pos&&payHour&&t+HOUR<end){
   const previous=data.funding.filter(r=>r[0]<t&&r[0]<=t-HOUR+1000).slice(-3);
   const sum=previous.reduce((v,r)=>v+r[1],0);
   if(gate)reason='最近三个已结算费率推算的六次收入尚未覆盖四腿 0.38% 模型成本';
   if(previous.length===3&&(gate?2*sum>.0038:sum>0)){
    const q=Math.floor(.35*value(so,fo)/Math.max(so,fo));
    if(q*so>=5&&q*fo>=5){
     action='建仓';reason='最近三笔已结算费率之和为正，买现货并等量卖空永续';
     if(gate)reason='六次预估资金费高于四腿成本门槛，等量双腿模拟开仓';
     const collateral=value(so,fo)-q*so;pos={q,s:so,p:fo,collateral,incomeAtEntry:income,count:0};
     cost(q,so,fo,true);events.push({t,action,q,s:so,p:fo,reason});
    }
   }
  }
  for(const [time,rate, mark] of within)if(pos){
   const payment=pos.q*mark*rate;income+=payment;payments.push({t:time,rate,mark,q:pos.q,payment});
   pos.count++;
   action=payment<0?'支付资金费':'收到资金费';reason='空头按交易所该次实际标记价、数量与已结算费率收付';
  }
  if(pos&&pos.collateral+(income-pos.incomeAtEntry)-fees-slip+pos.q*(pos.p-markHigh)<=pos.q*markHigh*.025)throw Error('空头抵押不足；此窗口应改为清算审计');
  if(pos&&gate&&pos.count>=6)close(sc,fc,t+HOUR-1,'已满六次资金费结算，双腿同时平仓');
  if(pos&&t+HOUR===end)close(sc,fc,end-1,'期末按两腿收盘价与不利滑点清算');
  const nav=value(sc,fc),hold=holdCash+holdQty*sc*(1-slippage)*(1-spotFee);
  peak=Math.max(peak,nav);dd=Math.max(dd,(peak-nav)/peak);
  points.push({t:t+HOUR-1,nav,hold,action,reason,fees,income,basis:realizedBasis+change(sc,fc),slip,roundTrips});
 }
 const last=points.at(-1);
 return {start,end,capital,net:last.nav,hold:last.hold,fees,slip,funding:income,basis:realizedBasis,roundTrips,drawdown:dd*100,points,events,payments};
}
export const periods=[
 ['近30天',Date.UTC(2026,10,1),Date.UTC(2026,11,1)],
 ['近7天',Date.UTC(2026,10,24),Date.UTC(2026,11,1)],
 ['开发段 6–8月',Date.UTC(2026,5,1),Date.UTC(2026,8,1)],
 ['复核段 9–10月',Date.UTC(2026,8,1),Date.UTC(2026,10,1)],
 ...Array.from({length:5},(_,i)=>[(6+i)+'月',Date.UTC(2026,5+i,1),Date.UTC(2026,6+i,1)])
];

