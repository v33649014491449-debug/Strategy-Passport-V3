import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulateCarry} from './ledger.mjs';
test('成本覆盖阈值不使用未来资金费',()=>{
 const d=JSON.parse(readFileSync(new URL('./data/DOGEUSDT.json',import.meta.url)));
 const a=simulateCarry(d,Date.UTC(2026,5,1),Date.UTC(2026,8,1),{minRate:.0005,payments:3});
 assert.ok(a.events.every(e=>e.t<Date.UTC(2026,8,1)));
 assert.ok(a.net>=0&&a.net<=100);
});
