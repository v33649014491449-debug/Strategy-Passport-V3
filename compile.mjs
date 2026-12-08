import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const compiler = process.env.SOLC || '../../solidity-compiler/solc.exe';
const result = JSON.parse(execFileSync(compiler, [
  '--evm-version', 'shanghai',
  '--optimize',
  '--optimize-runs', '200',
  '--combined-json', 'abi,bin',
  'contracts/StrategyPassport.sol',
  'contracts/DemoAgentId.sol',
  'contracts/DiceWave.sol',
  'contracts/StrategyPassportV3.sol'
], { encoding: 'utf8' }));
const artifacts = {};
for (const [path, output] of Object.entries(result.contracts)) {
  if (output.bin) artifacts[path.split(':').at(-1)] = { abi: output.abi, bytecode: '0x' + output.bin };
}
writeFileSync('src/contracts.json', JSON.stringify(artifacts, null, 2) + '\n');

const v3Source = readFileSync('contracts/StrategyPassportV3.sol', 'utf8');
const standardJsonInput = {
  language: 'Solidity',
  sources: {
    'contracts/StrategyPassportV3.sol': { content: v3Source }
  },
  settings: {
    evmVersion: 'shanghai',
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata'] } }
  }
};
writeFileSync('contracts/StrategyPassportV3.bscscan-standard-input.json', JSON.stringify(standardJsonInput, null, 2) + '\n');


