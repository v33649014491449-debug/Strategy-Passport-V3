import test from 'node:test';
import assert from 'node:assert/strict';
import {id} from 'ethers';
import {createPass} from '../src/v2-pass.mjs';
test('本地 V2 准入拒绝无证、重复和迟到，规则和成绩绑定同一波次',async()=>{
 const start=1796200200000,pass=await createPass('test-wave',start);
 await assert.rejects(pass.enter('guest',1,start-1000),/AgentIdRequired/);
 assert.equal((await pass.enter('holder',1,start-1000)).policy,1);
 await assert.rejects(pass.enter('holder',0,start-1000),/AlreadyRegistered/);
 await assert.rejects(pass.enter('guest',2,start),/RegistrationClosed/);
 assert.equal(await pass.seal(id('score')),id('score'));
});

