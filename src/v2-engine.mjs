import { id } from 'ethers';

export const RULE_ID=id('SP-DICE/v2.0.0;BTCUSDT;100USDT;30s;6rounds;fee5bp;qty-step1e-5;min5;deadband2%;imbalance=.12;spread<=2bp;depth5;fee-half-up;terminal-liquidation');
import {DICE,capitalOK,signals,sizeFor} from './small-strategies.mjs';
export const SMALL_NAMES=['公平骰子','条件骰子','确定性策略',...DICE.map(d=>d[0])];
export const smallRule=capital=>id('SP-SMALL/1;BTCUSDT;6x30s;daily64;6signals-v1;50/75/95;depth5;min5;5bp;capital-cents='+Math.round(capitalOK(capital)*100));
export const NAMES=['公平骰子','条件骰子','确定性策略'];
export const ROUND_MS=30000;
export const ROUNDS=6;
const UNIT=10_000_000, INITIAL=100*UNIT, MIN=5*UNIT;
const toLots=q=>Math.floor(Number(q)*100000+1e-8);
const quote=p=>Math.round(Number(p)*100);
const amount=n=>n/UNIT;
export function faceFor(wave,index,randomness){
 if(!/^[0-9a-f]{64}$/i.test(randomness))throw new Error('无效信标随机数');
 for(let pass=0;;pass++){
  const hash=id([RULE_ID,wave,index,randomness,pass].join('|')).slice(2);
  for(let i=0;i<hash.length;i+=2){const byte=parseInt(hash.slice(i,i+2),16);if(byte<252)return byte%6+1}
 }
}
export function bookOK(b){
 if(!b || !Number.isSafeInteger(b.t)||!Number.isSafeInteger(b.id))return false;
 for(const side of ['bids','asks']){
  const list=b[side];
  if(!Array.isArray(list)||!list.length||list.length>5)return false;
  for(let i=0;i<list.length;i++){
   const level=list[i];
   if(!Array.isArray(level)||level.length!==2)return false;
   const [p,q]=level.map(Number);
   if(!Number.isFinite(p)||p<=0||p>10_000_000||!Number.isFinite(q)||q<=0)return false;
   if(i && (side==='bids'?p>=Number(list[i-1][0]):p<=Number(list[i-1][0])))return false;
  }
 }
 return Number(b.bids[0][0])<Number(b.asks[0][0]);
}
function market(book){
 const [bp,bq]=book.bids[0].map(Number),[ap,aq]=book.asks[0].map(Number);
 return {mid:(bp+ap)/2,imbalance:(bq-aq)/(bq+aq),spread:(ap-bp)*10000/((bp+ap)/2)};
}
function propose(i,face,m,last){
 if(i===0)return {pct:face<=2?0:face<=4?20:40,why:'骰点 '+face+' 映射到 '+(face<=2?'现金':face<=4?'20% 仓位':'40% 仓位')};
 const bias=m.imbalance>=.12?1:m.imbalance<=-.12?-1:0;
 const label='盘口失衡 '+(m.imbalance>=0?'+':'')+(m.imbalance*100).toFixed(1)+'%';
 if(!bias)return {pct:last,why:label+'，处于中性区，保持原目标'};
 if(i===2)return {pct:bias>0?40:0,why:label+'，'+(bias>0?'买方占优，目标 40%':'卖方占优，目标现金')+'；此规则忽略骰点'};
 const trigger=bias>0?face>=5:face<=2;
 return {pct:trigger?(bias>0?20:0):last,why:label+'；'+(bias>0?'5–6 点加至 20%':'1–2 点回到现金')+'，本轮 '+face+' 点'+(trigger?'触发':'未触发')};
}
export function applyOrder(a,pct,book,lastRound){
 const bid=quote(book.bids[0][0]),ask=quote(book.asks[0][0]);
 const equity=a.cash+a.lots*bid;
 const targetLots=lastRound?0:Math.floor((equity*pct/100)/ask);
 const diff=targetLots-a.lots, buy=diff>0;
 const empty={action:'不动',fee:0,volume:0,price:0,qty:0};
 if(diff===0)return {...empty,why:a.lots===0?'当前已是现金':'仓位已达到目标'};
 if(!lastRound&&Math.abs(diff)*bid<equity*.02)return {...empty,why:'调整幅度不足净值的 2%'};
 const side=buy?book.asks:book.bids;
 let remaining=Math.abs(diff),units=0,lots=0;
 for(const [rawPrice,q] of side){
  const px=quote(rawPrice);
  let n=Math.min(remaining,toLots(q));
  if(buy)n=Math.min(n,Math.floor((a.cash-units-Math.ceil(units*.0005))/(px*1.0005)));
  if(n<=0)continue;
  units+=n*px;lots+=n;remaining-=n;if(!remaining)break;
 }
 if(!lots||units<MIN)return {...empty,why:!lots?'可用深度或余额不足':'取整后低于 5 USDT 模拟最小单'};
 const fee=Math.round(units*5/10000);
 a.cash+=buy?-units-fee:units-fee;a.lots+=buy?lots:-lots;
 if(a.cash<0||a.lots<0)throw new Error('账户余额无效');
 a.fees+=fee;a.trades++;a.turnover+=units;
 return {action:buy?'买入':'卖出',qty:lots/100000,price:amount(units)/(lots/100000),volume:amount(units),fee:amount(fee),why:remaining?'盘口仅支持部分成交，剩余数量取消':lastRound?'终局按买档清算':'按执行盘口成交，扣单边 5 bp'};
}
export function simulate(tape){
 if(!tape||typeof tape.wave!=='string'||!Number.isSafeInteger(tape.start)||!Array.isArray(tape.frames)||tape.frames.length>ROUNDS)throw new Error('赛场输入无效');
 const small=tape.capital!==undefined,initial=small?Math.round(capitalOK(tape.capital)*UNIT):INITIAL;
 const acc=(small?SMALL_NAMES:NAMES).map(()=>({cash:initial,lots:0,fees:0,trades:0,turnover:0,target:0,peak:initial,drawdown:0}));
 let mark=0,lastBookId=0,previousDaily=null;
 const rounds=tape.frames.map((f,k)=>{
  if(f.index!==k+1 || f.at!==tape.start+k*ROUND_MS)throw new Error('回合时序不匹配');
  const valid=bookOK(f.book)&&f.book.t<=f.at&&f.at-f.book.t<=2000&&f.book.id>=lastBookId;
  const verified=Number.isSafeInteger(f.verifiedAt)&&f.verifiedAt>=f.at&&f.verifiedAt<=f.at+15000;
  const executable=verified&&bookOK(f.execution)&&f.execution.t>=f.verifiedAt+250&&f.execution.t<=f.verifiedAt+2250&&valid&&f.execution.id>=f.book.id&&
   (f.execution.requestAt===undefined||f.execution.requestAt>=f.verifiedAt+250);
  const face=f.beacon?faceFor(tape.wave,f.index,f.beacon.randomness):null;
  const m=valid?market(f.book):null;
  const final=f.index===ROUNDS;
  const failure=f.skip || (!valid?'封盘报价缺失或超龄':!face?'预定信标缺失':!executable?'执行盘口缺失或超龄':'');
  if(valid)mark=quote(f.book.bids[0][0]);
  if(executable&&!f.skip)mark=quote(f.execution.bids[0][0]);
  if(valid)lastBookId=executable&&!f.skip?f.execution.id:f.book.id;
  const daily=small?signals(f.bars,f.at,previousDaily):null;
  if(daily)previousDaily=daily;
  const decisions=acc.map((a,i)=>{
   const indicator=i>=3?daily?.[i-3]:null;
   const proposal=final?{pct:0,why:'最后一轮统一卖出持仓，按现金净值排名'}:i>=3?{pct:indicator?.on?(a.target||sizeFor(face)):0,why:indicator?indicator.why+(indicator.on?'。入场骰点决定仓位，持仓中保留原目标':''):'缺少已收盘的 64 根日线，暂停该策略'}:face&&m?propose(i,face,m,a.target):{pct:a.target,why:''};
   let d;
   if(failure)d={action:'跳过',why:failure,fee:0,qty:0,volume:0,price:0};
   else if(!final&&i>=3&&!indicator)d={action:'跳过',why:'等待日线',fee:0,qty:0,volume:0,price:0};
   else if(!final&&m.spread>2)d={action:'不动',why:'点差超过 2 bp，暂停调仓',fee:0,qty:0,volume:0,price:0};
   else if(!final&&i>=3&&indicator.on&&a.lots>0)d={action:'不动',why:'持仓条件持续有效，等待退出信号',fee:0,qty:0,volume:0,price:0};
   else{a.target=proposal.pct;d=applyOrder(a,a.target,f.execution,final)}
   const value=a.cash+a.lots*mark;a.peak=Math.max(a.peak,value);a.drawdown=Math.max(a.drawdown,(a.peak-value)/a.peak);
   return {...d,policy:i,reason:[proposal.why,d.why].filter(Boolean).join('。'),target:a.target,net:amount(value),cash:amount(a.cash),btc:a.lots/100000,fees:amount(a.fees),trades:a.trades,drawdown:a.drawdown};
  });
  return {index:f.index,at:f.at,face,market:m,decisions,skip:failure};
 });
 const accounts=acc.map((a,i)=>({policy:i,qty:a.lots/100000,net:amount(a.cash+a.lots*mark),cash:amount(a.cash),fees:amount(a.fees),trades:a.trades,turnover:amount(a.turnover),drawdown:a.drawdown}));
 const status=rounds.length<ROUNDS?'open':rounds.at(-1).skip||acc.some(a=>a.lots!==0)||rounds.slice(0,-1).every(r=>r.skip)||small&&tape.frames.slice(0,-1).some(f=>!f.skip&&!signals(f.bars,f.at))?'void':'settled';
 return {rounds,accounts,status};
}
