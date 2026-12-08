import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena} from '../src/arena.mjs';
import {CUTOFF,EXPIRY,SALT,WINDOWS,score,CHAIN,RULE,FEE} from '../src/rules.mjs';
import {verifyProof} from '../src/proof.mjs';
test('截止边界、承诺、重复揭晓与过期均由 EVM 判定',async()=>{
 const arena=await createArena();
 await assert.rejects(arena.enter('holder',4),/InvalidStrategy/);
 await assert.rejects(arena.reveal(),/TooEarly/);
 arena.setTime(CUTOFF);
 await assert.rejects(arena.enter('holder',3),/SeasonClosed/);
 const wrong=structuredClone(WINDOWS);wrong[1][2]++;
 await assert.rejects(arena.reveal(wrong),/BadCommitment/);
 assert.deepEqual((await arena.reveal()).totals,[5,-45,0]);
 await assert.rejects(arena.reveal(),/AlreadyRevealed/);
 const late=await createArena();late.setTime(EXPIRY+1);
 await assert.rejects(late.reveal(),/RevealExpired/);
});
test('独立复算证实方向、成本和平盘；被修改的证据不能通过',async()=>{
 const arena=await createArena();arena.setTime(CUTOFF);
 const proof={format:'strategy-passport-demo-v1',season:1,chainId:CHAIN,contract:arena.contract,rule:RULE,cutoff:CUTOFF,expires:EXPIRY,feeBp:FEE,windows:WINDOWS,salt:SALT,commitment:arena.digest,scores:(await arena.reveal()).totals};
 assert.deepEqual(verifyProof(proof).rows.map(row=>row.net.map(n=>n||0)),[[20,-40,0],[-15,-5,0],[0,0,0]]);
 assert.deepEqual(score([[1,3,2]]).totals,[-3343,3323,0]);
 assert.throws(()=>score([[6000000,6000000,1_000_000_001]]),/整数分/);
 assert.throws(()=>verifyProof({...proof,scores:[6,-45,0]}),/分数/);
 assert.throws(()=>verifyProof({...proof,salt:'0x'+'00'.repeat(32)}),/承诺/);
});

