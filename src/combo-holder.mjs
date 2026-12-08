import {getAddress,verifyMessage} from 'ethers';
import {COMBO_NAMES,comboRule} from './combo-engine.mjs';
import {REGISTRY} from './v2-holder.mjs';
export {REGISTRY,verifyHolder as verifyComboHolder} from './v2-holder.mjs';
export function comboSigningText({account,policy,wave,start,capital}){
 return ['Strategy Passport · Combo paper competition','Chain: BSC (56)','Registry: '+REGISTRY,'Wave: '+wave,'Cutoff UTC ms: '+start,'Strategy: '+COMBO_NAMES[policy],'Policy: '+policy,'Paper capital (USDT): '+capital.toFixed(2),'Rules: '+comboRule(capital),'Account: '+getAddress(account),'Registration only. No transaction or token approval.'].join('\n');
}
export function checkComboEntry(entry,start,wave){
 if(!entry||entry.type!=='bsc-signature'||entry.start!==start||entry.wave!==wave||!Number.isInteger(entry.policy)||entry.policy<0||entry.policy>=COMBO_NAMES.length||entry.registry!==REGISTRY||entry.rules!==comboRule(entry.capital))throw new Error('签名报名信息不匹配');
 if(getAddress(verifyMessage(comboSigningText(entry),entry.signature))!==getAddress(entry.account))throw new Error('钱包签名不匹配');
}
