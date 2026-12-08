import {stable,digestOf,verifyEvidence} from './v2-proof.mjs';
export {digestOf};
import {archives} from './combo-archives.mjs';
import {COMBO_FORMAT,comboRule,simulateCombo} from './combo-engine.mjs';
import {createComboPass,ACCOUNTS} from './combo-pass.mjs';
import {verifyBeacon,roundTime} from './v2-beacon.mjs';
import {checkComboEntry,verifyComboHolder} from './combo-holder.mjs';
export function comboPayload(tape,entry){
 const {rounds,accounts,status}=simulateCombo(tape);if(status==='open')throw new Error('比赛尚未结束');
 return {format:COMBO_FORMAT,capital:tape.capital,rules:comboRule(tape.capital),wave:tape.wave,start:tape.start,source:tape.source,frames:tape.frames,entry:entry??null,status,accounts,decisions:rounds.map(round=>({index:round.index,face:round.face,decisions:round.decisions}))};
}
export async function verifyComboEvidence(file,trustedDigest){
 const {digest,data}=file;if(data?.format!==COMBO_FORMAT)return verifyEvidence(file,trustedDigest);
 const anchor=archives.find(tape=>tape.wave===data?.wave);
 if(!data||data.format!==COMBO_FORMAT||data.rules!==comboRule(data.capital)||digestOf(data)!==digest)throw new Error('组合证据摘要不匹配');
 if(trustedDigest&&digest!==trustedDigest)throw new Error('与本场已封存摘要不符');
 if(anchor&&(data.start!==anchor.start||data.source!==anchor.source||digestOf(data.frames)!==digestOf(anchor.frames)))throw new Error('与组合原始录带摘要不符');
 for(const frame of data.frames){
  if(frame.beacon&&(await verifyBeacon(frame.beacon,frame.at))===false)throw new Error('信标签名未通过');
  if(frame.beacon&&(!Number.isSafeInteger(frame.verifiedAt)||frame.verifiedAt<roundTime(frame.beacon.round)||frame.verifiedAt>roundTime(frame.beacon.round)+12000))throw new Error('信标接收时间无效');
  if(frame.skip&&frame.execution)throw new Error('跳过的轮次含有执行盘');
  if(!frame.skip&&(!frame.book||frame.book.t>frame.at||frame.at-frame.book.t>2000||!frame.beacon||!frame.execution||frame.execution.t<frame.verifiedAt+250||frame.execution.t>frame.verifiedAt+2250))throw new Error('盘口或执行时序不符');
 }
 if(digestOf(comboPayload(data,data.entry))!==digest)throw new Error('重新执行的分数或交易明细不一致');
 const pass=await createComboPass(data.wave,data.start,data.capital);
 if(data.entry&&data.entry.rules!==data.rules)throw new Error('报名金额或组合规则不匹配');
 if(data.entry?.type==='bsc-signature'){
  const e=data.entry;
  if(!Number.isSafeInteger(e.time)||e.time>=data.start||e.blockTime>=data.start||!/^0x[0-9a-f]+$/i.test(e.blockNumber))throw new Error('报名时间或区块无效');
  checkComboEntry(data.entry,data.start,data.wave);const historical=await verifyComboHolder(data.entry.account,data.entry.blockNumber);
  if(historical.blockHash!==data.entry.blockHash||historical.blockTime!==data.entry.blockTime)throw new Error('BSC 历史区块核验失败');
 }else if(data.entry){
  if(data.entry.account!==ACCOUNTS.holder)throw new Error('报名地址不匹配');
  const replay=await pass.enter('holder',data.entry.policy,data.entry.time);if(stable(replay)!==stable(data.entry))throw new Error('报名回执不匹配');
 }
 if(await pass.seal(digest)!==digest)throw new Error('本地组合合约封存失败');
 return data.accounts;
}
