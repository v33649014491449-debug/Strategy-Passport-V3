import test from 'node:test';
import assert from 'node:assert/strict';
import {COMBOS,features,decide,BAR_MS,WINDOW} from '../src/combo-strategies.mjs';
test('五个组合共享因果特征，只有三常用两备选，退出不受整点入场限制',()=>{
 assert.deepEqual(COMBOS.map(x=>x.group),['常用','常用','常用','备选','备选']);
 const candles=Array.from({length:WINDOW+2},(_,i)=>[i*BAR_MS,100+i,102+i,99+i,101+i,20+i]);
 const f=features(candles,WINDOW-1),prefix=features(candles.slice(0,WINDOW));
 assert.deepEqual(f,prefix);
 for(let i=0;i<5;i++)assert.equal(decide(i,f,{entry:300,at:f.at-BAR_MS,atr:2}).exit,true);
});
test('跨币种统计按完整买卖归月，费用、期望与净值可对账',async()=>{
 const {default:study}=await import('../src/combo-study.json',{with:{type:'json'}});
 assert.equal(study.results.length,4);
 for(const set of study.results){
  assert.equal(set.months.length,6);
  for(const row of set.rows){
   assert.equal(row.roundTrips,row.monthly.reduce((total,n)=>total+n,0));
   assert.equal(row.perMonth,row.roundTrips/6);
   assert.ok(row.perMonth>=20);
   assert.ok(Math.abs(row.expectU*row.roundTrips-40*row.ret/100)<1e-6);
   assert.ok(Math.abs(row.monthlyRet.reduce((v,r)=>v*(1+r/100),1)-(1+row.ret/100))<1e-7);
   assert.ok(row.examples.every(x=>x.enter===x.pattern[0]+BAR_MS&&x.exit>=x.enter&&x.fees>0));
  }
 }
});
test('成绩按持仓从有到无计算完整买卖，分批卖出只计一笔',async()=>{
 const {completedTrades}=await import('../src/combo-engine.mjs');
 const rounds=[0,.0002,.0001,0,0,.0002].map(btc=>({decisions:[{btc},{btc:0}]}));
 assert.equal(completedTrades(rounds,0),1);
 assert.equal(completedTrades(rounds.slice(0,3),0),0);
 assert.equal(completedTrades(rounds,1),0);
});
test('最后一轮只用有效盘口清算，即使历史 K 线暂时缺失',async()=>{
 const {simulateCombo,completedTrades}=await import('../src/combo-engine.mjs');
 const start=Date.UTC(2026,5,1,17,0,10);
 const closeTime=start-10000;
 const bars=Array.from({length:48},(_,i)=>{
  const p=70000+i*10;
  return [closeTime-(48-i)*BAR_MS,p,p+8,p-2,p+7,10];
 });
 bars[47][5]=20;
 const frames=Array.from({length:6},(_,i)=>{
  const at=start+i*30000;
  const book={id:2*i+1,t:at-100,bids:[[70477,1]],asks:[[70477.01,1]]};
  return {index:i+1,at,book,beacon:{randomness:'01'.repeat(32)},verifiedAt:at+500,
   execution:{...book,id:book.id+1,t:at+900},bars:i<5?bars:null};
 });
 const run=simulateCombo({start,capital:40,wave:'terminal-fixture',frames});
 assert.equal(run.rounds[0].decisions[0].action,'买入');
 assert.equal(run.rounds[5].decisions[0].action,'卖出');
 assert.equal(completedTrades(run.rounds,0),1);
 assert.equal(run.status,'settled');
});
test('命令行独立复算真实录带并核对摘要',async()=>{
 const {archives}=await import('../src/combo-archives.mjs');
 const {comboPayload,digestOf}=await import('../src/combo-proof.mjs');
 const {execFileSync}=await import('node:child_process');
 const {mkdtempSync,writeFileSync,unlinkSync,rmdirSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'passport-proof-')),path=join(dir,'race.json');
 const data=comboPayload({...archives.at(-1),capital:40},null),digest=digestOf(data);
 try{
  assert.equal(data.accounts[4].trades,2);
  assert.equal(data.accounts[4].net,39.963711);
  writeFileSync(path,JSON.stringify({data,digest}));
  const result=execFileSync(process.execPath,['verify-v2.mjs',path,digest],{encoding:'utf8'});
  assert.ok(result.includes('通过 · '+digest));
 }finally{unlinkSync(path);rmdirSync(dir)}
});
