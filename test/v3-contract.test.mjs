import test from 'node:test';
import assert from 'node:assert/strict';
import { createEVM } from '@ethereumjs/evm';
import { createCustomCommon, Mainnet } from '@ethereumjs/common';
import { createAddressFromString } from '@ethereumjs/util';
import { Interface, getBytes, hexlify, keccak256, toUtf8Bytes } from 'ethers';
import artifacts from '../src/contracts.json' with { type: 'json' };

const ACCOUNTS = {
  publisher: '0x1111111111111111111111111111111111111111',
  holder: '0x2222222222222222222222222222222222222222',
  guest: '0x3333333333333333333333333333333333333333',
};

async function createV3Sandbox() {
  const common = createCustomCommon({ chainId: 56 }, Mainnet, { hardfork: 'shanghai' });
  const evm = await createEVM({ common });
  const addr = createAddressFromString;
  const iface = new Interface(artifacts.StrategyPassportV3.abi);
  let now = 1796727600n;
  const block = {
    header: {
      number: 138134900n,
      timestamp: now,
      coinbase: addr(ACCOUNTS.publisher),
      difficulty: 0n,
      prevRandao: new Uint8Array(32),
      gasLimit: 30000000n,
      baseFeePerGas: 0n,
      getBlobGasPrice: () => undefined,
    },
  };

  async function run(data, role, to, isStatic = false) {
    block.header.timestamp = now;
    const res = await evm.runCall({
      block,
      caller: addr(ACCOUNTS[role]),
      to: to ? addr(to) : undefined,
      data: getBytes(data),
      gasLimit: 10000000n,
      isStatic,
    });
    const { exceptionError, returnValue } = res.execResult;
    if (exceptionError) {
      const parsed = returnValue.length ? iface.parseError(hexlify(returnValue))?.name : exceptionError.error;
      throw new Error(parsed || 'EVM revert');
    }
    return res;
  }

  async function deploy(artifact, args) {
    const init = new Interface(artifact.abi).encodeDeploy(args);
    const res = await run(artifact.bytecode + init.slice(2), 'publisher');
    return res.createdAddress.toString();
  }

  const registry = await deploy(artifacts.DemoAgentId, [ACCOUNTS.holder]);
  const contract = await deploy(artifacts.StrategyPassportV3, [registry]);

  async function invoke(method, args, role = 'publisher', isStatic = false) {
    return run(iface.encodeFunctionData(method, args), role, contract, isStatic);
  }
  async function read(method, args = []) {
    const res = await invoke(method, args, 'publisher', true);
    return iface.decodeFunctionResult(method, res.execResult.returnValue);
  }

  return { registry, contract, iface, invoke, read, deploy, tick(sec = 60n) { now += sec; } };
}

test('StrategyPassportV3: 持证地址注册成功、普通地址被 AgentIdRequired 拒绝', async () => {
  const sb = await createV3Sandbox();
  assert.equal((await sb.read('isEligible', [ACCOUNTS.holder]))[0], true);
  assert.equal((await sb.read('isEligible', [ACCOUNTS.guest]))[0], false);

  const digest = keccak256(toUtf8Bytes('lane0-period0-real-ledger'));
  const res = await sb.invoke('registerStrategy', [20261208, 0, 40, digest], 'holder');
  const [, topics, data] = res.execResult.logs[0];
  const log = sb.iface.parseLog({ topics: topics.map(t => hexlify(t)), data: hexlify(data) });
  assert.equal(log.name, 'StrategyRegistered');
  assert.equal(Number(log.args.laneId), 0);
  assert.equal(Number(log.args.capitalUsdt), 40);

  await assert.rejects(
    sb.invoke('registerStrategy', [20261208, 0, 40, digest], 'guest'),
    /AgentIdRequired/
  );

  const stats = await sb.read('getArenaStats');
  assert.equal(Number(stats[0]), 1); // uniqueAgentIds
  assert.equal(Number(stats[1]), 1); // registrations
  assert.equal(Number(stats[2]), 0); // audits
});

test('StrategyPassportV3: 强制 1-40 U 本金上限、赛道边界、同轮防重、支持多轮参与', async () => {
  const sb = await createV3Sandbox();
  const digest = keccak256(toUtf8Bytes('lane3-doge-carry'));

  await assert.rejects(sb.invoke('registerStrategy', [1, 0, 41, digest], 'holder'), /CapitalOutOfBounds/);
  await assert.rejects(sb.invoke('registerStrategy', [1, 0, 0, digest], 'holder'), /CapitalOutOfBounds/);
  await assert.rejects(sb.invoke('registerStrategy', [1, 6, 40, digest], 'holder'), /InvalidLane/);
  await assert.rejects(
    sb.invoke('registerStrategy', [1, 0, 40, '0x' + '00'.repeat(32)], 'holder'),
    /InvalidDigest/
  );

  await sb.invoke('registerStrategy', [1, 3, 25, digest], 'holder');
  await assert.rejects(sb.invoke('registerStrategy', [1, 4, 25, digest], 'holder'), /AlreadyRegisteredInRound/);

  // Same holder can enter Round 2 without incrementing uniqueParticipants twice
  sb.tick(120n);
  await sb.invoke('registerStrategy', [2, 5, 40, digest], 'holder');
  const stats = await sb.read('getArenaStats');
  assert.equal(Number(stats[0]), 1);
  assert.equal(Number(stats[1]), 2);

  const passport = (await sb.read('getPassport', [ACCOUNTS.holder]))[0];
  assert.equal(Number(passport.registrationCount), 2);
  assert.equal(Number(passport.lastLaneId), 5);
  assert.equal(Number(passport.lastCapitalUsdt), 40);
});

test('StrategyPassportV3: 持证地址链上锚定复算回执 + 发布者不可篡改封存轮次摘要', async () => {
  const sb = await createV3Sandbox();
  const proofHash = keccak256(toUtf8Bytes('verified-json-proof-v3'));

  await assert.rejects(sb.invoke('recordAuditReceipt', [0, 0, proofHash], 'guest'), /AgentIdRequired/);
  await sb.invoke('recordAuditReceipt', [0, 0, proofHash], 'holder');
  await assert.rejects(sb.invoke('recordAuditReceipt', [0, 0, proofHash], 'holder'), /AlreadyAudited/);

  const root = keccak256(toUtf8Bytes('round-20261208-root'));
  await assert.rejects(sb.invoke('sealRoundDigest', [20261208, root], 'holder'), /Unauthorized/);
  await sb.invoke('sealRoundDigest', [20261208, root], 'publisher');
  await assert.rejects(sb.invoke('sealRoundDigest', [20261208, root], 'publisher'), /RoundAlreadySealed/);

  const stats = await sb.read('getArenaStats');
  assert.equal(Number(stats[0]), 1);
  assert.equal(Number(stats[2]), 1);
});
