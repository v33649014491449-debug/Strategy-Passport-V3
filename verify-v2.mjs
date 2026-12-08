import {readFileSync} from 'node:fs';
import {verifyComboEvidence} from './src/combo-proof.mjs';
if(!process.argv[2])throw new Error('node verify-v2.mjs evidence.json [独立保存的封存摘要]');
const file=JSON.parse(readFileSync(process.argv[2],'utf8'));
console.table(await verifyComboEvidence(file,process.argv[3]));
console.log('通过 · '+file.digest+' · '+(process.argv[3]?'已比对外部摘要':'已验内部一致性；行情出处需对照独立留存的摘要'));

