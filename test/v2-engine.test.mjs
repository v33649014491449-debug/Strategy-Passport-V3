import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,faceFor, bookOK} from '../src/v2-engine.mjs';

const start=1796200000000;
const wave='TEST-'+start;
const price=60000;
function frame(index) {
 const at=start+(index-1)*30000;
 const book={t:at-100,id:10*index,bids:[[price,1]],asks:[[price+.01,.1]]};
 const beacon={randomness:'12'.repeat(32),round:index,signature:'test'};
 return {at,index,book,execution:{...book,id:10*index+1,t:at+400},beacon,verifiedAt:at+100};
}
test('同一轮共用骰点，三账本各有 100，买卖均扣费，清算后可并列',()=>{
 const tape={wave,start,frames:Array.from({length:6},(_,i)=>frame(i+1))};
 const run=simulate(tape);
 assert.equal(run.rounds.length,6);
 assert.equal(run.rounds[0].face,faceFor(wave,1,tape.frames[0].beacon.randomness));
 for(const a of run.accounts){assert.equal(a.qty,0);assert.ok(a.net<=100);assert.ok(a.fees>=0)}
 assert.equal(run.status,'settled');
 assert.ok(run.accounts.some(a=>a.fees>0));
 assert.deepEqual(simulate(tape),run);
});
test('缺失执行盘抑制成交，跨价或负深度快照无效',()=>{
 const f=frame(1);f.execution=null;f.skip='执行盘缺失';
 const run=simulate({wave,start,frames:[f]});
 assert.ok(run.rounds[0].decisions.every(d=>d.action==='跳过'&&d.fee===0));
 assert.equal(bookOK({...f.book,asks:[[59000,1]]}),false);
});
