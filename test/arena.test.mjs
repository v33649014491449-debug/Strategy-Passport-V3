import test from 'node:test';
import assert from 'node:assert/strict';
import { createArena } from '../src/arena.mjs';

test('持证地址锁定顺势，合约拒绝普通地址与同地址第二次提交', async () => {
  const arena = await createArena();
  const receipt = await arena.enter('holder', 1);
  assert.equal(receipt.event, 'Entered');
  assert.equal(receipt.strategy, 1);
  assert.equal(await arena.choice('holder'), 1);
  await assert.rejects(arena.enter('guest', 2), /AgentIdRequired/);
  await assert.rejects(arena.enter('holder', 2), /AlreadyEntered/);
  assert.equal(await arena.choice('guest'), 0);
});

