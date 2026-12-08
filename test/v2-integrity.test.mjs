import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet} from 'ethers';
import tape from '../src/v2-recording.json' with {type:'json'};
import {comboRule} from '../src/combo-engine.mjs';
import {simulate,bookOK} from '../src/v2-engine.mjs';
import {serveAPI} from '../src/v2-service.mjs';
import {REGISTRY,comboSigningText} from '../src/combo-holder.mjs';
import {digestOf,payload,verifyEvidence} from '../src/v2-proof.mjs';
test('成交必须晚于信标验签，深度最多五档，无有效决策轮则作废',()=>{
 const f=structuredClone(tape.frames[0]);f.execution.t=f.verifiedAt+100;
 assert.equal(simulate({...tape,frames:[f]}).rounds[0].decisions[0].action,'跳过');
 f.book.asks.push([f.book.asks.at(-1)[0]+1,1]);assert.equal(bookOK(f.book),false);
 const frames=tape.frames.map((f,i)=>i<5?{...f,execution:null,skip:'test'}:f);
 assert.equal(simulate({...tape,frames}).status,'void');
});
test('真实盘口录带锚定原始内容，重新生成自洽的假成绩也会被拒绝',async()=>{
 const altered=structuredClone(tape);altered.frames[0].execution.asks[0][1]*=.9;
 const data=payload(altered,null);await assert.rejects(verifyEvidence({data,digest:digestOf(data)}),/录带/);
});
test('真实钱包签名路径校验注册表余额、波次截止和不可替换的策略（RPC 夹具）',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE wave_entries(start INTEGER,account TEXT,data TEXT,PRIMARY KEY(start,account))');
 const db={prepare(query){const s=sql.prepare(query);return {bind(...args){return {run:()=>({meta:{changes:s.run(...args).changes}}),all:()=>({results:s.all(...args)})}}}}};
 const wallet=Wallet.createRandom();let balance=0;
 t.mock.method(globalThis,'fetch',async(_url,opts)=>{const {method}=JSON.parse(opts.body);return Response.json({result:method==='eth_getBlockByNumber'?{number:'0x42',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16),hash:'0x'+'55'.repeat(32)}:'0x'+balance.toString(16).padStart(64,'0')})});
 const start=Math.ceil((Date.now()+10000)/30000)*30000;
 const e={registry:REGISTRY,type:'bsc-signature',wave:'BTC-'+start,account:wallet.address,start,policy:4,capital:40,rules:comboRule(40)};
 async function submit(){e.signature=await wallet.signMessage(comboSigningText(e));return serveAPI(new Request('http://local/api/register',{method:'POST',body:JSON.stringify(e)}),db)}
 assert.equal((await submit()).status,403);balance=1;const response=await submit();assert.equal(response.status,200);
 assert.equal((await response.json()).entry.policy,4);assert.equal((await submit()).status,200);e.policy=0;assert.equal((await submit()).status,409);sql.close();
});
