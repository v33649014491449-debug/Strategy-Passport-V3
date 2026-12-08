import {id} from 'ethers';
import {bookOK,applyOrder,ROUND_MS,ROUNDS} from './v2-engine.mjs';
import {COMBOS,features,decide,validComboBars,sizeFor,capitalOK} from './combo-strategies.mjs';

export {COMBO_FORMAT} from './combo-strategies.mjs';
export const COMBO_NAMES=COMBOS.map(combo=>combo.name);
export {ROUND_MS,ROUNDS};
const UNIT=10_000_000;
const quote=value=>Math.round(Number(value)*100);
const amount=value=>value/UNIT;

export const comboRule=capital=>id('SP-COMBO/1;BTCUSDT;5m;5combo;3common-2alt;6x30s;capital-cents='+Math.round(capitalOK(capital)*100)+';fee5bp;entry30m;ATR2.2-4.5;stop60bp;target120bp;max48bars;min5;lot1e-5');

export function faceFor(wave,index,randomness){
 if(!/^[0-9a-f]{64}$/i.test(randomness))throw new Error('无效信标随机数');
 for(let pass=0;;pass++){
  const hash=id([comboRule(40),wave,index,randomness,pass].join('|')).slice(2);
  for(let i=0;i<hash.length;i+=2){const byte=parseInt(hash.slice(i,i+2),16);if(byte<252)return byte%6+1}
 }
}

function market(book){
 const [bid,bidQty]=book.bids[0].map(Number),[ask,askQty]=book.asks[0].map(Number);
 return {mid:(bid+ask)/2,imbalance:(bidQty-askQty)/(bidQty+askQty),spread:(ask-bid)*10000/((bid+ask)/2)};
}

function empty(why){return {action:'不动',qty:0,price:0,volume:0,fee:0,why};}

export function completedTrades(rounds,policy){
 let previous=0,closed=0;
 for(const round of rounds){
  const remaining=round.decisions[policy].btc;
  if(previous>0&&remaining===0)closed++;
  previous=remaining;
 }
 return closed;
}

export function simulateCombo(tape){
 if(!tape||typeof tape.wave!=='string'||!Number.isSafeInteger(tape.start)||!Array.isArray(tape.frames)||tape.frames.length>ROUNDS)throw new Error('赛场输入无效');
 const capital=capitalOK(tape.capital);
 const accounts=COMBOS.map(()=>({cash:Math.round(capital*UNIT),lots:0,fees:0,trades:0,turnover:0,peak:Math.round(capital*UNIT),drawdown:0,position:null,decisionBar:null,target:0}));
 let mark=0,lastBookId=0;
 const rounds=tape.frames.map((frame,index)=>{
  const expectedAt=tape.start+index*ROUND_MS;
  if(frame.index!==index+1||frame.at!==expectedAt)throw new Error('回合时序不匹配');
  const valid=bookOK(frame.book)&&frame.book.t<=frame.at&&frame.at-frame.book.t<=2000&&frame.book.id>=lastBookId;
  const verified=Number.isSafeInteger(frame.verifiedAt)&&frame.verifiedAt>=frame.at&&frame.verifiedAt<=frame.at+15000;
  const executable=verified&&bookOK(frame.execution)&&frame.execution.t>=frame.verifiedAt+250&&frame.execution.t<=frame.verifiedAt+2250&&valid&&frame.execution.id>=frame.book.id&&(frame.execution.requestAt===undefined||frame.execution.requestAt>=frame.verifiedAt+250);
  const beaconFace=frame.beacon?faceFor(tape.wave,frame.index,frame.beacon.randomness):null;
  const final=frame.index===ROUNDS;
  const hasBars=validComboBars(frame.bars,frame.at);
  const failure=frame.skip||(!valid?'封盘报价缺失或超龄':!beaconFace?'预定信标缺失':!executable?'执行盘口缺失或超龄':!final&&!hasBars?'5 分钟历史不足 48 根':'');
  if(valid)mark=quote(frame.book.bids[0][0]);
  if(executable&&!frame.skip)mark=quote(frame.execution.bids[0][0]);
  if(valid)lastBookId=executable&&!frame.skip?frame.execution.id:frame.book.id;
  const signal=hasBars?features(frame.bars):null;
  const decisions=accounts.map((account,policy)=>{
   const position=account.position;
   const intent=final?{buy:false,exit:Boolean(position),why:'最后一轮统一卖出持仓，按扣费后净值排名'}:signal?decide(policy,signal,position):{buy:false,exit:false,why:'没有足够的已收盘 5 分钟 K 线'};
   let decision;
   if(failure)decision={...empty(failure),action:'跳过'};
   else if(!final&&market(frame.book).spread>2)decision=empty('点差超过 2 bp');
   else if(!final&&account.decisionBar===signal.at)decision=empty('同一根已收盘 K 线已判断，等待下一根');
   else if(position&&intent.exit){decision=applyOrder(account,0,frame.execution,final);if(account.lots===0){account.position=null;account.target=0}}
   else if(!position&&intent.buy){const pct=sizeFor(beaconFace);decision=applyOrder(account,pct,frame.execution,false);if(decision.action==='买入'){account.target=pct;account.position={entry:decision.price,at:frame.at,atr:signal.atr}}}
   else decision=empty(intent.why);
   if(!failure&&signal)account.decisionBar=signal.at;
   const value=account.cash+account.lots*mark;account.peak=Math.max(account.peak,value);account.drawdown=Math.max(account.drawdown,(account.peak-value)/account.peak);
   return {...decision,policy,reason:[...new Set([intent.why,decision.why])].filter(Boolean).join('。'),target:account.target,net:amount(value),cash:amount(account.cash),btc:account.lots/100000,fees:amount(account.fees),trades:account.trades,drawdown:account.drawdown};
  });
  return {index:frame.index,at:frame.at,face:beaconFace,market:valid?market(frame.book):null,signal,decisions,skip:failure};
 });
 const results=accounts.map((account,policy)=>({policy,qty:account.lots/100000,net:amount(account.cash+account.lots*mark),cash:amount(account.cash),fees:amount(account.fees),trades:account.trades,turnover:amount(account.turnover),drawdown:account.drawdown}));
 const status=rounds.length<ROUNDS?'open':rounds.at(-1).skip||rounds.slice(0,-1).every(r=>r.skip)||accounts.some(account=>account.lots!==0)?'void':'settled';
 return {rounds,accounts:results,status};
}
