import { chromium } from 'playwright-core';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {verifyProof} from '../src/proof.mjs';

const url=process.env.DEMO_URL || pathToFileURL(resolve('dist/index.html')).href;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-gpu']});
const errors=[];
await mkdir('.qa',{recursive:true});
try {
 for(const size of [{width:1440,height:950},{width:390,height:844}]) {
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(9000);
  await page.goto(url);
  try{await page.locator('#lock:not(:disabled)').waitFor()}catch(e){throw new Error('初始化失败：'+JSON.stringify(errors)+' '+await page.locator('#feedback').textContent())}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'.qa/terminal-'+size.width+'.png',fullPage:true});
  await page.locator('[data-action="practice"]').click();
  await page.locator('dialog').getByText('+10 bp').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#lock').isEnabled(),true);
  await page.selectOption('#window','1');
  assert.match(await page.locator('#quote-change').innerText(),/-0.70%/);
  await page.locator('[data-period="5"]').click();
  await page.locator('[data-strategy="2"]').click();
  await page.locator('#lock').click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog').isVisible(),false);
  await page.locator('[data-strategy="1"]').click();
  await page.locator('#lock').click();await page.locator('[data-action="confirm-lock"]').click();
  await page.getByText('锁定成功 · 已记录 Entered 事件。').waitFor();
  await page.locator('header [data-action="identity"]').click();
  await page.locator('[data-role="guest"]').click();
  await page.locator('#lock').click();await page.locator('[data-action="confirm-lock"]').click();
  await page.locator('#feedback').filter({hasText:'AgentIdRequired'}).waitFor();
  await page.reload();await page.locator('#feedback').filter({hasText:'AgentIdRequired'}).waitFor();
  await page.locator('#phase-button').click();await page.locator('[data-action="confirm-reveal"]').click();
  await page.locator('[data-action="verify"]').click();
  await page.locator('.check').waitFor();
  const downloadPromise=page.waitForEvent('download');
  await page.locator('[data-action="export"]').click();const download=await downloadPromise;
  assert.deepEqual(verifyProof(JSON.parse(await readFile(await download.path(),'utf8'))).totals,[5,-45,0]);
  await page.screenshot({path:'.qa/scores-'+size.width+'.png',fullPage:true});
  await page.locator('nav a[href="#history"]:visible').click();
  await page.locator('#history-view .evidence').first().waitFor();
  assert.equal(await page.locator('.evidence').count(),3);
  await page.reload();await page.locator('.evidence').first().waitFor();
  assert.equal(await page.locator('.evidence').count(),3);
  await page.locator('[data-action="reset"]').click();await page.locator('[data-action="confirm-reset"]').click();
  await page.locator('#lock:not(:disabled)').waitFor();assert.equal(await page.locator('#identity-name').innerText(),'持证地址');
  await context.close();
  console.log(size.width+'px: lock / reject / restore / reveal / verify / export / receipts / reset passed');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}

