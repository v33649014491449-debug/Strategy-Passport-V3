import {id} from 'ethers';
import {archives} from './small-archives.mjs';
import {RULE_ID,simulate,smallRule} from './v2-engine.mjs';
import {createPass,ACCOUNTS} from './v2-pass.mjs';
import {verifyBeacon,roundTime} from './v2-beacon.mjs';
import {checkSignedEntry,verifyHolder} from './v2-holder.mjs';
export function stable(x){
 if(Array.isArray(x))return '['+x.map(stable).join(',')+']';
 if(x && typeof x==='object')return '{'+Object.keys(x).filter(k=>x[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
 return JSON.stringify(x);
}
export const digestOf=x=>id(stable(x));
export function payload(tape,entry){
 const {wave,start,frames,source}=tape;
 const {rounds,accounts,status}=simulate(tape);
 if(status==='open')throw new Error('比赛尚未结束');
 const model=tape.capital===undefined?{format:'strategy-passport-v2.1',rules:RULE_ID}:{format:'strategy-passport-small-1',capital:tape.capital,rules:smallRule(tape.capital)};
 return {...model,wave,start,source,frames,entry:entry??null,status,accounts,decisions:rounds.map(r=>({index:r.index,face:r.face,decisions:r.decisions}))};
}
export async function verifyEvidence(file,trustedDigest){
 const {digest,data}=file;
 const small=data?.format==='strategy-passport-small-1';
 if(!data||(!small&&(data.format!=='strategy-passport-v2.1'||data.capital!==undefined))||data.rules!==(small?smallRule(data.capital):RULE_ID)||digestOf(data)!==digest)throw new Error('证据摘要不匹配');
 if(trustedDigest&&digest!==trustedDigest)throw new Error('与本场已封存摘要不符');
 const match=archives.find(t=>t.wave===data.wave);
 const anchor=small?match:match?{...match,frames:match.frames.map(({bars,...f})=>f)}:null;
 if(anchor && (data.start!==anchor.start||data.source!==anchor.source||digestOf(data.frames)!==digestOf(anchor.frames)))throw new Error('与原始录带摘要不符');
 for(const frame of data.frames){
  if(frame.beacon && (await verifyBeacon(frame.beacon,frame.at))===false)throw new Error('信标签名未通过');
  if(frame.beacon&&(!Number.isSafeInteger(frame.verifiedAt)||frame.verifiedAt<roundTime(frame.beacon.round)||frame.verifiedAt>roundTime(frame.beacon.round)+12000))throw new Error('信标接收时间无效');
  if(frame.skip && frame.execution)throw new Error('跳过的轮次含有执行盘');
  if(!frame.skip && (!frame.book||frame.book.t>frame.at||frame.at-frame.book.t>2000||!frame.beacon||!frame.execution||frame.execution.t<frame.verifiedAt+250||frame.execution.t>frame.verifiedAt+2250))throw new Error('盘口或执行时序不符');
 }
 if(digestOf(payload(data,data.entry))!==digest)throw new Error('重新执行的分数或交易明细不一致');
 const pass=await createPass(data.wave,data.start,data.capital);
 if(data.entry&&data.entry.rules!==data.rules)throw new Error('报名金额或规则不匹配');
 if(data.entry?.type==='bsc-signature'){
  const e=data.entry;checkSignedEntry(e,data.start,data.wave);
  if(!Number.isSafeInteger(e.time)||e.time>=data.start||e.blockTime>=data.start||!/^0x[0-9a-f]+$/i.test(e.blockNumber))throw new Error('链上核验区块无效');
  const historical=await verifyHolder(e.account,e.blockNumber);
  if(historical.blockHash!==e.blockHash||historical.blockTime!==e.blockTime)throw new Error('BSC 历史区块核验失败');
 }else if(data.entry){
  if(data.entry.account!==ACCOUNTS.holder)throw new Error('报名地址不匹配');
  const replay=await pass.enter('holder',data.entry.policy,data.entry.time);
  if(stable(replay)!==stable(data.entry))throw new Error('报名回执不匹配');
 }
 if(await pass.seal(digest)!==digest)throw new Error('本地合约封存失败');
 return data.accounts;
}

