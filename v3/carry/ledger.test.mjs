import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateCarry,HOUR} from './ledger.mjs';
function fixture(){
 const bars=Array.from({length:24},(_,i)=>[i*HOUR,1,1,1,1,1,1]);
 const funding=[[-24*HOUR,.001,1],[-16*HOUR,.001,1],[-8*HOUR,.001,1],[0,.001,1],[8*HOUR,.001,1],[16*HOUR,-.0005,1]];
 return {bars,funding,symbol:'TEST'};
}
test('开仓前不收资金费，四次成交均有成本，负费率由空头支付',()=>{
 const s=simulateCarry(fixture(),0,24*HOUR,{});
 assert.equal(s.roundTrips,1);assert.equal(s.events.length,2);
 assert.ok(Math.abs(s.funding-.007)<1e-8);
 assert.ok(Math.abs(s.slip-.0112)<1e-8);
 assert.ok(Math.abs(s.fees-.042)<1e-8);
 assert.ok(Math.abs(s.net-(40+.007-.042-.0112))<1e-7);
});
test('最近三个已知费率均为负时，未来正资金费不能提前触发',()=>{
 const d=fixture(); d.funding.forEach(r=>{if(r[0]<=0)r[1]=-.001});
 const s=simulateCarry(d,0,8*HOUR,{});assert.equal(s.roundTrips,0);assert.equal(s.net,40);
});
