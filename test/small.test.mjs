import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../src/v2-engine.mjs';
import {archives} from '../src/small-archives.mjs';
import {payload,digestOf,verifyEvidence} from '../src/v2-proof.mjs';
import {createPass} from '../src/v2-pass.mjs';
import {signals,DAY} from '../src/small-strategies.mjs';
import tape from '../src/v2-recording.json' with {type:'json'};
test('小额赛初始化九份等额净值且严格拒绝超过 40 U 或无效精度',()=>{
 const sample={...tape,frames:[],capital:25.5};
 assert.deepEqual(simulate(sample).accounts.map(a=>a.net),Array(9).fill(25.5));
 for(const capital of [0,-1,40.01,40.001,NaN,'25',null])assert.throws(()=>simulate({...sample,capital}));
});
test('连续趋势不因早期突破走出回看窗口而平仓',()=>{
 const rows=Array.from({length:140},(_,i)=>{const p=i<45?100:110;return [i*DAY,p,p+1,p-1,p,100]});
 let state;
 for(let end=64;end<=rows.length;end++){
  state=signals(rows.slice(end-64,end),end*DAY+10000,state);
  assert.equal(state[0].on,true);
 }
});
test('最高编号持证策略绑定金额，换金额不能沿用回执，旧版成绩仍可复算',async()=>{
 const tape=archives[1],p=await createPass(tape.wave,tape.start,32.75);
 const entry=await p.enter('holder',8,tape.start-1000);
 const data=payload({...tape,capital:32.75},entry);
 assert.equal((await verifyEvidence({data,digest:digestOf(data)})).length,9);
 const mismatch=payload({...tape,capital:35},entry);
 await assert.rejects(verifyEvidence({data:mismatch,digest:digestOf(mismatch)}),/报名金额/);
 const legacy=structuredClone(payload({...tape,frames:tape.frames.map(({bars,...f})=>f)},null));
 assert.equal((await verifyEvidence({data:legacy,digest:digestOf(legacy)})).length,3);
 legacy.frames[0].book.bids[0][1]*=1.1;
 await assert.rejects(verifyEvidence({data:legacy,digest:digestOf(legacy)}),/录带/);
});
