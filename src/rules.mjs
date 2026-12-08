import { AbiCoder, id, keccak256 } from 'ethers';
export const CHAIN = 31337;
export const START = 1796176800;
export const CUTOFF = START + 3600;
export const EXPIRY = CUTOFF + 86400;
export const RULE = id('SP/BTCUSDT/1h-observe/15m-validate/v1');
export const FEE = 10;
export const WINDOWS = [[5964000,6000000,6018000],[6042000,6000000,6003000],[6000000,6000000,5976000]];
// Public fixtures allow offline replay. The demo salt provides no secrecy.
export const SALT = id('strategy-passport:demo-season-01:fixture');
export const STRATEGIES = ['','顺势','反转','空仓'];
export const ACCOUNTS = {holder:'0x000000000000000000000000000000000000a017',guest:'0x000000000000000000000000000000000000b024',publisher:'0x000000000000000000000000000000000000c001'};

export function commitment(contract, windows = WINDOWS, salt = SALT) {
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ['uint256','address','uint256','bytes32','uint256','uint256','uint256','uint64[3][3]','bytes32'],
    [CHAIN,contract,1,RULE,FEE,CUTOFF,EXPIRY,windows,salt]));
}
export function score(windows) {
  const rows = windows.map(([open, entry, exit]) => {
    if (![open,entry,exit].every(price=>Number.isSafeInteger(price) && price>0 && price<=1_000_000_000)) throw new Error('价格必须为 1 至 10 亿之间的整数分');
    const move = Number((BigInt(exit)-BigInt(entry))*10000n / BigInt(entry));
    const side = Math.sign(entry-open);
    const cost = side === 0 ? 0 : FEE;
    return {move,side,cost,net:[side*move-cost,-side*move-cost,0]};
  });
  return {rows, totals:[0,1,2].map(i=>rows.reduce((sum,row)=>sum+row.net[i],0))};
}

