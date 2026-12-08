/**
 * One-command deployment script for StrategyPassportV3 on BNB Smart Chain (Mainnet 56 / Testnet 97).
 *
 * Usage (BSC Mainnet — Official SPACE ID Agent ID Registry):
 *   $env:DEPLOYER_PRIVATE_KEY="0x..."
 *   node scripts/deploy-bsc.mjs
 *
 * Optional environment overrides:
 *   BSC_RPC_URL          (default: https://bsc-dataseed.bnbchain.org)
 *   AGENT_ID_REGISTRY    (default: 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F)
 *   SEAL_INITIAL_ROUND   (set "1" to also call sealRoundDigest for round 20261208)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { ContractFactory, JsonRpcProvider, Wallet, getAddress, keccak256, toUtf8Bytes } from 'ethers';

const OFFICIAL_BSC_REGISTRY = '0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F';
const rpcUrl = process.env.BSC_RPC_URL || 'https://bsc-dataseed.bnbchain.org';
const registry = getAddress(process.env.AGENT_ID_REGISTRY || OFFICIAL_BSC_REGISTRY);
const privateKey = process.env.DEPLOYER_PRIVATE_KEY;

if (!privateKey) {
  console.error('Missing DEPLOYER_PRIVATE_KEY environment variable.');
  console.error('Example (PowerShell):');
  console.error('  $env:DEPLOYER_PRIVATE_KEY="0xYOUR_PRIVATE_KEY"');
  console.error('  node scripts/deploy-bsc.mjs');
  process.exit(1);
}

const artifacts = JSON.parse(readFileSync('src/contracts.json', 'utf8'));
const v3 = artifacts.StrategyPassportV3;
if (!v3?.abi || !v3?.bytecode) {
  console.error('StrategyPassportV3 artifact not found. Run `node compile.mjs` first.');
  process.exit(1);
}

const provider = new JsonRpcProvider(rpcUrl);
const wallet = new Wallet(privateKey, provider);
const network = await provider.getNetwork();
const balance = await provider.getBalance(wallet.address);

console.log(`Network:  chainId=${network.chainId} (${rpcUrl})`);
console.log(`Deployer: ${wallet.address}`);
console.log(`Balance:  ${(Number(balance) / 1e18).toFixed(6)} BNB`);
console.log(`Registry: ${registry}`);

if (balance === 0n) {
  console.error('Deployer wallet has 0 BNB for gas. Please fund ~0.003 BNB first.');
  process.exit(1);
}

const factory = new ContractFactory(v3.abi, v3.bytecode, wallet);
console.log('Deploying StrategyPassportV3...');
const contract = await factory.deploy(registry);
const tx = contract.deploymentTransaction();
console.log(`Deployment tx: ${tx.hash}`);
await contract.waitForDeployment();

const address = await contract.getAddress();
const explorer = network.chainId === 97n ? 'https://testnet.bscscan.com' : 'https://bscscan.com';
const receipt = await provider.getTransactionReceipt(tx.hash);

const deploymentRecord = {
  contractName: 'StrategyPassportV3',
  chainId: Number(network.chainId),
  address,
  agentIdRegistry: registry,
  deployer: wallet.address,
  txHash: tx.hash,
  blockNumber: receipt?.blockNumber ?? null,
  bscscanUrl: `${explorer}/address/${address}`,
  compiler: {
    version: 'v0.8.37+commit.f401782d',
    evmVersion: 'shanghai',
    optimizer: true,
    runs: 200,
    license: 'MIT',
  },
  constructorArgsAbiEncoded: contract.interface.encodeDeploy([registry]).slice(2),
  deployedAtUTC: new Date().toISOString(),
};

if (process.env.SEAL_INITIAL_ROUND === '1') {
  const dataJs = readFileSync('v3/app/data.js', 'utf8');
  const rootDigest = keccak256(toUtf8Bytes(dataJs));
  const sealTx = await contract.sealRoundDigest(20261208, rootDigest);
  await sealTx.wait();
  deploymentRecord.initialSealedRound = { roundId: 20261208, rootDigest, txHash: sealTx.hash };
  console.log(`Sealed initial round 20261208: ${sealTx.hash}`);
}

writeFileSync('contracts/deployment-bsc.json', JSON.stringify(deploymentRecord, null, 2) + '\n');
console.log('\nDeployed successfully!');
console.log(`Contract Address: ${address}`);
console.log(`BscScan URL:      ${deploymentRecord.bscscanUrl}`);
console.log(`Constructor Args: ${deploymentRecord.constructorArgsAbiEncoded}`);
console.log('Saved record to:  contracts/deployment-bsc.json');
console.log('\nNext: Verify source on BscScan using contracts/StrategyPassportV3.sol (Single File, MIT, 0.8.37, shanghai, Optimizer 200)');
console.log(`Then open your live site with: https://strategy-passport-bnb.pages.dev/?contract=${address}`);
