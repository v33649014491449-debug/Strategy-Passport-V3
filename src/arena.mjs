import { createEVM } from '@ethereumjs/evm';
import { createCustomCommon, Mainnet } from '@ethereumjs/common';
import { createAddressFromString } from '@ethereumjs/util';
import { Interface, getBytes, hexlify } from 'ethers';
import artifacts from './contracts.json' with {type:'json'};
import { ACCOUNTS, CHAIN, START, CUTOFF, EXPIRY, SALT, WINDOWS, commitment } from './rules.mjs';

export async function createArena() {
  const common = createCustomCommon({chainId:CHAIN},Mainnet,{hardfork:'shanghai'});
  const evm = await createEVM({common});
  const address = createAddressFromString;
  const iface = new Interface(artifacts.StrategyPassport.abi);
  let now = START;
  const block = {header:{number:1n,timestamp:BigInt(now),coinbase:address(ACCOUNTS.publisher),
    difficulty:0n,prevRandao:new Uint8Array(32),gasLimit:30000000n,baseFeePerGas:0n,getBlobGasPrice:()=>undefined}};
  async function call(data, role, to, isStatic=false) {
    block.header.timestamp=BigInt(now);
    const result=await evm.runCall({block,caller:address(ACCOUNTS[role]),to:to?address(to):undefined,
      data:getBytes(data),gasLimit:10000000n,isStatic});
    const {exceptionError,returnValue}=result.execResult;
    if (exceptionError) {
      const reason=returnValue.length ? iface.parseError(hexlify(returnValue))?.name : exceptionError.error;
      throw new Error(reason || 'EVM revert');
    }
    return result;
  }
  async function deploy(artifact,args) {
    const init=new Interface(artifact.abi).encodeDeploy(args);
    const result=await call(artifact.bytecode+init.slice(2),'publisher');
    return result.createdAddress.toString();
  }
  const registry=await deploy(artifacts.DemoAgentId,[ACCOUNTS.holder]);
  const contract=await deploy(artifacts.StrategyPassport,[registry,CUTOFF,EXPIRY]);
  const digest=commitment(contract);
  async function invoke(method,args,role='publisher',read=false) {
    return call(iface.encodeFunctionData(method,args),role,contract,read);
  }
  async function read(method,args) {
    const result=await invoke(method,args,'publisher',true);
    return iface.decodeFunctionResult(method,result.execResult.returnValue)[0];
  }
  await invoke('open',[digest]);
  return {contract,registry,digest,
    setTime(time) { if (time<now) throw new Error('演示时钟只能前进'); now=time; },
    choice:async role=>Number(await read('choice',[ACCOUNTS[role]])),
    async enter(role,strategy) {
      const result=await invoke('enterSeason',[1,strategy],role);
      const [,topics,data]=result.execResult.logs[0];
      const parsed=iface.parseLog({topics:topics.map(value=>hexlify(value)),data:hexlify(data)});
      return {event:parsed.name,account:parsed.args.account.toLowerCase(),strategy:Number(parsed.args.strategy),gas:Number(result.execResult.executionGasUsed)};
    },
    async reveal(windows=WINDOWS,salt=SALT) {
      const result=await invoke('reveal',[windows,salt],'guest');
      const totals=[];
      for (const i of [0,1,2]) totals.push(Number(await read('totals',[i])));
      return {event:'Revealed',totals,gas:Number(result.execResult.executionGasUsed)};
    }
  };
}

