import {commitment,score,RULE,CHAIN,CUTOFF,EXPIRY,FEE} from './rules.mjs';
// Published before reveal in the season specification. Anchor offline exports
// independently of the digest supplied by the file being verified.
export const SEASON_DIGEST='0x6094de83b5bb5df16c01660311ac0d01ef54de095b1d1c276e02d325279fa2f2';
export function verifyProof(proof) {
  if(proof.format!=='strategy-passport-demo-v1' || proof.rule!==RULE || proof.chainId!==CHAIN || proof.cutoff!==CUTOFF || proof.expires!==EXPIRY || proof.feeBp!==FEE || proof.season!==1) throw new Error('规则参数不匹配');
  if(!Array.isArray(proof.windows)||proof.windows.length!==3||proof.windows.some(x=>!Array.isArray(x)||x.length!==3))throw new Error('样本格式错误');
  if(proof.commitment!==SEASON_DIGEST || commitment(proof.contract,proof.windows,proof.salt)!==SEASON_DIGEST)throw new Error('赛前承诺校验失败');
  const result=score(proof.windows);
  if(!Array.isArray(proof.scores)||proof.scores.length!==3||result.totals.some((n,i)=>n!==proof.scores[i]))throw new Error('合约与本地分数不符');
  return result;
}

