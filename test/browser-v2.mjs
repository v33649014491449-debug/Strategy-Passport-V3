import {chromium} from 'playwright-core';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {verifyComboEvidence as verifyEvidence} from '../src/combo-proof.mjs';
const url=process.env.DEMO_URL||pathToFileURL(resolve('dist/dice/Strategy-Passport-V2.html')).href;
const live=process.argv.includes('--live');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-gpu']});
await mkdir('.qa',{recursive:true});const errors=[];
try{
 for(const width of live?[1440]:[1440,390]){
 const p=await browser.newPage({viewport:{width,height:width===390?844:960}});
 p.on('pageerror',err=>errors.push(err.message));p.setDefaultTimeout(12000);await p.goto(url);
 await p.locator('#roll').filter({hasText:/[1-6]/}).waitFor();
 assert.equal(await p.locator('.scard').count(),5);
 await p.screenshot({path:'.qa/v2-arena-'+width+'.png',fullPage:true});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(live){
 await p.locator('[data-act=live]').click();await p.getByText('共享实时场',{exact:false}).first().waitFor();
 await p.locator('header [data-act=entry]').click();await p.locator('[data-act=submit]').click();await p.locator('dialog').waitFor({state:'hidden'});
 await p.locator('#rounds button').nth(0).filter({hasNot:p.locator('[disabled]')}).waitFor();
 await p.waitForFunction(()=>!document.querySelector('#rounds button:nth-child(2)').disabled,{},{timeout:120000});
 console.log('真实共享场已收到前两轮');
 await p.reload();await p.waitForFunction(()=>!document.querySelector('#rounds button:nth-child(6)').disabled,{},{timeout:170000});
 }else{
 assert.match(await p.locator('#race-status').innerText(),/折价反弹确认买入/);
 await p.locator('[data-act=candle-replay]').click();
 await p.locator('#dbody .action-tag').filter({hasText:'买入'}).first().waitFor();
 await p.locator('#candle-next').click();await p.locator('#dbody .outcome').waitFor();
 await p.locator('#candle-restart').click();assert.equal(await p.locator('#dbody .outcome').count(),0);
 await p.locator('[data-act=close]').click();
 await p.locator('[data-act=study]').click();await p.selectOption('#study-period','3');assert.equal(await p.locator('#study-rows tbody tr').count(),15);await p.locator('[data-act=close]').click();
 await p.locator('[data-practice="0"]').click();await p.locator('#trace-reveal').click();assert.ok(await p.locator('.outcome').isVisible());await p.locator('#trace-next').click();assert.equal(await p.locator('.outcome').count(),0);await p.locator('[data-act=close]').click();
 await p.locator('[data-act=round-entry]').click();await p.selectOption('#pick-policy','2');await p.locator('[data-act=reveal-pick]').click();assert.match(await p.locator('#pick-result').innerText(),/区间扫低收回/);
 await p.locator('#arena [data-act=replay]').click();await p.locator('#play').click();
 await p.locator('#arena [data-act=join-next]').click();await p.locator('[data-act=close]').click();assert.match(await p.locator('#race-status').innerText(),/4 \/ 4/);
 await p.locator('[data-chart=depth]').click();assert.equal(await p.locator('#depth .depthrow').count(),6);
 await p.locator('[data-chart=price]').click();
 await p.locator('#arena [data-act=join-next]').click();await p.locator('#capital-input').fill('40.01');await p.locator('[data-act=submit]').click();await p.locator('#regmsg').filter({hasText:'40.00'}).waitFor();
 await p.locator('#capital-input').fill('32.75');await p.selectOption('#role','guest');await p.locator('[data-act=submit]').click();
 await p.locator('#regmsg').filter({hasText:'AgentIdRequired'}).waitFor();
 await p.selectOption('#role','holder');await p.selectOption('#policy','4');await p.locator('[data-act=submit]').click();await p.locator('dialog').waitFor({state:'hidden'});
 await p.locator('#race-status').filter({hasText:'1 / 4'}).waitFor();await p.locator('#step').click();await p.locator('#step').click();await p.reload();await p.locator('#round-num').filter({hasText:'2 / 6'}).waitFor();
 for(let i=0;i<4;i++)await p.locator('#step').click();
 }
 await p.locator('#play').click();await p.locator('#verify').click();
 await p.locator('#proof-msg').filter({hasText:'复算通过'}).waitFor();
 const wait=p.waitForEvent('download');await p.locator('#export').click();const dl=await wait;
 const path=await dl.path(),proof=JSON.parse(await readFile(path,'utf8'));
 const scores=await verifyEvidence(proof,proof.digest);assert.equal(scores.length,5);assert.equal(proof.data.status,'settled');assert.equal(proof.data.entry.policy,live?1:4);assert.equal(proof.data.capital,live?40:32.75);
 assert.ok(proof.data.frames.filter(f=>f.beacon&&f.execution).length>=4);
 await p.locator('#file').setInputFiles(path);await p.locator('#proof-msg').filter({hasText:'文件复算通过'}).waitFor();
 await p.screenshot({path:'.qa/v2-results-'+width+'.png',fullPage:true});
 console.log(width,url.startsWith('file')?'file':'HTTP',proof.data.wave,proof.data.frames.map(f=>f.skip||'valid').join(','),scores.map(a=>a.net));
 if(!live){await p.locator('#results [data-act=replay]').click();await p.locator('#round-num').filter({hasText:'1 / 6'}).waitFor();assert.match(await p.locator('#wallet-name').innerText(),/折价反弹确认/);await p.locator('#play').click();await p.locator('#arena [data-act=join-next]').click();await p.locator('[data-act=submit]').click();await p.locator('#race-status').filter({hasText:'2 / 4'}).waitFor()}
 await p.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}

