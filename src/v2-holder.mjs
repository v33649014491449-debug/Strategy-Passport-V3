import {Interface,getAddress,verifyMessage} from 'ethers';
import {RULE_ID,smallRule,SMALL_NAMES} from './v2-engine.mjs';
export const REGISTRY='0x60b9262456de011f7d15a54cdd8c48baaa8b022f';
const iface=new Interface(['function balanceOf(address) view returns(uint256)']);
export function signingText({account,policy,wave,start,capital}){
 return ['Strategy Passport V2 · Paper competition','Chain: BSC (56)','Registry: '+REGISTRY,'Wave: '+wave,'Cutoff UTC ms: '+start,...(capital===undefined?['Policy (0/1/2): '+policy,'Rules: '+RULE_ID]:['Policy: '+policy,'Paper capital (USDT): '+capital.toFixed(2),'Rules: '+smallRule(capital)]),'Account: '+getAddress(account),'Registration only. No transaction or token approval.'].join('\n');
}
export function checkSignedEntry(e,start,wave){
 if(!e||e.type!=='bsc-signature'||e.start!==start||e.wave!==wave||!Number.isInteger(e.policy)||e.policy<0||e.policy>=(e.capital===undefined?3:SMALL_NAMES.length)||e.registry!==REGISTRY||e.rules!==(e.capital===undefined?RULE_ID:smallRule(e.capital)))throw new Error('签名报名信息不匹配');
 if(getAddress(verifyMessage(signingText(e),e.signature))!==getAddress(e.account))throw new Error('钱包签名不匹配');
}
async function rpc(method,params){
 const endpoints=['https://bsc-dataseed.bnbchain.org','https://bsc-rpc.publicnode.com'];
 return Promise.any(endpoints.map(async url=>{
  const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(4500)});
  const data=await r.json();if(!r.ok||data.error||data.result==null)throw new Error('BSC RPC 暂不可用');return data.result;
 })).catch(()=>{throw new Error('BSC 持证状态暂时无法核实')});
}
export async function verifyHolder(account,blockNumber=null){
 const block=await rpc('eth_getBlockByNumber',[blockNumber??'latest',false]);
 const encoded=iface.encodeFunctionData('balanceOf',[account]);
 const hex=await rpc('eth_call',[{to:REGISTRY,data:encoded},block.number]);
 if(BigInt(hex)===0n)throw new Error('AgentIdRequired');
 return {blockNumber:block.number,blockHash:block.hash,blockTime:Number(BigInt(block.timestamp))*1000};
}

