import {createEVM} from '@ethereumjs/evm';
import {createCustomCommon,Mainnet} from '@ethereumjs/common';
import {createAddressFromString} from '@ethereumjs/util';
import {Interface,getBytes,hexlify,id} from 'ethers';
import artifacts from './contracts.json' with {type:'json'};
import {ACCOUNTS} from './rules.mjs';
import {RULE_ID,smallRule,SMALL_NAMES} from './v2-engine.mjs';
export {ACCOUNTS};
export async function createPass(wave,start,capital,comboRules=null){
 const evm=await createEVM({common:createCustomCommon({chainId:31337},Mainnet,{hardfork:'shanghai'})});
 const address=createAddressFromString,api=new Interface(artifacts.DiceWave.abi);
 const opens=Math.floor(start/1000);
 const block={header:{number:1n,timestamp:BigInt(opens-60),coinbase:address(ACCOUNTS.publisher),difficulty:0n,prevRandao:new Uint8Array(32),gasLimit:30_000_000n,baseFeePerGas:0n,getBlobGasPrice:()=>undefined}};
 async function call(data,role,to,staticCall=false){
  const r=await evm.runCall({block,caller:address(ACCOUNTS[role]),to:to?address(to):undefined,data:getBytes(data),gasLimit:8_000_000n,isStatic:staticCall});
  if(r.execResult.exceptionError){const hex=hexlify(r.execResult.returnValue);throw new Error(hex==='0x'?'EVM revert':api.parseError(hex)?.name||'EVM revert')}
  return r;
 }
 async function deploy(artifact,args){const init=new Interface(artifact.abi).encodeDeploy(args);return (await call(artifact.bytecode+init.slice(2),'publisher')).createdAddress.toString()}
 const registry=await deploy(artifacts.DemoAgentId,[ACCOUNTS.holder]);
 const small=capital!==undefined;
 const contract=await deploy(comboRules?artifacts.ComboDiceWave:small?artifacts.SmallDiceWave:artifacts.DiceWave,[registry,id(wave),comboRules??(small?smallRule(capital):RULE_ID),opens]);
 return {contract,registry,async enter(role,policy,time){
   if(!['holder','guest'].includes(role)||!Number.isInteger(policy)||policy<0||policy>=(comboRules?5:small?SMALL_NAMES.length:3)||!Number.isSafeInteger(time))throw new Error('报名字段无效');
   block.header.timestamp=BigInt(Math.floor(time/1000));
   const r=await call(api.encodeFunctionData('register',[policy+1]),role,contract);
   const [,topics,data]=r.execResult.logs[0];const e=api.parseLog({topics:topics.map(v=>hexlify(v)),data:hexlify(data)});
   return {event:e.name,chainId:31337,contract,wave,account:e.args.account.toLowerCase(),policy:Number(e.args.policy)-1,time,rules:e.args.rules};
  },async seal(digest){
   block.header.timestamp=BigInt(opens+180);
   await call(api.encodeFunctionData('seal',[digest]),'publisher',contract);
   const r=await call(api.encodeFunctionData('result',[]),'publisher',contract,true);
   return api.decodeFunctionResult('result',r.execResult.returnValue)[0];
  }};
}

