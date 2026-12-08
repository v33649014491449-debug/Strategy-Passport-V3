import {readFileSync} from 'node:fs';
import {verifyProof} from './src/proof.mjs';
if(!process.argv[2]) throw new Error('用法：node verify.mjs 导出的证据.json');
const {rows,totals}=verifyProof(JSON.parse(readFileSync(process.argv[2],'utf8')));
console.table(rows.map(({move,cost,net},i)=>({window:'ABC'[i],move,cost,trend:net[0],reversal:net[1],flat:net[2]})));
console.log('赛前承诺与成绩匹配，顺势 / 反转 / 空仓：',totals);

