import {createArena} from './arena.mjs';
import {ACCOUNTS,CHAIN,CUTOFF,EXPIRY,FEE,RULE,SALT,STRATEGIES,WINDOWS,score} from './rules.mjs';
import {verifyProof} from './proof.mjs';
import {drawPassport} from './art.mjs';
import {createMarket,money} from './market.mjs';
import {mountIcons,icon} from './icons.mjs';

const $=id=>document.getElementById(id);
const key='strategy-passport-demo.1';
const roles={holder:'持证地址',guest:'普通地址'};
const notes=['跟随观察期涨跌方向','持有与观察期相反的方向','保持现金，不开仓'];
const signed=n=>n>0?'+'+n:String(n||0);
const tone=n=>n>0?'positive':n<0?'negative':'';
const short=addr=>addr.slice(0,6)+'…'+addr.slice(-4);
const session=()=>({role:'holder',strategy:1,actions:[]});
let state=session(),arena,chosen=0,result=null,busy=true,market,verified=false,notice='',storageNote='',period=1,windowIndex=0;
let records=[];
const errorText={AgentIdRequired:'该地址没有 Agent ID，合约已拒绝本次提交。',AlreadyEntered:'这个地址已锁定本赛季策略。',SeasonClosed:'本赛季已截止。',BadCommitment:'揭晓数据与赛前承诺不符。'};
const dialog=$('dialog');
function save(){try{sessionStorage.setItem(key,JSON.stringify(state))}catch{storageNote='当前浏览器仅在本页保留演示进度。'}}
function showDialog(title,html){$('dialog-title').textContent=title;$('dialog-body').innerHTML=html;mountIcons($('dialog-body'));if(!dialog.open)dialog.showModal()}
function currentView(){return ['scores','history'].includes(location.hash.slice(1))?location.hash.slice(1):'arena'}
function route(){
 const view=currentView(),labels={arena:['擂台终端','ARENA TERMINAL'],scores:['赛季成绩','SEASON RESULTS'],history:['执行回执','EXECUTION LOG']};
 for(const name of ['arena','scores','history'])$(name+'-view').hidden=name!==view;
 document.querySelectorAll('nav a').forEach(a=>{a.classList.toggle('active',a.hash==='#'+view);if(a.hash==='#'+view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 $('view-title').textContent=labels[view][0];$('view-en').textContent=labels[view][1];
 if(arena){if(view==='scores')renderScores();if(view==='history')renderLog();if(view==='arena')requestAnimationFrame(drawMarket)}
}
function drawMarket(){
 if($('arena-view').hidden)return;
 const [start,entry,exit]=WINDOWS[windowIndex];
 market??=createMarket($('chart'));
 const high=market(windowIndex,period,!!result);
 const quote=result?exit:entry,move=(quote-start)/start*100;
 $('price').textContent=money(quote);$('open-price').textContent=money(start);$('high-price').textContent=money(high);
 $('quote-change').textContent=(move>=0?'+':'')+move.toFixed(2)+'% · '+(result?'全窗涨跌':'观察期涨跌');
 $('quote-change').className='move '+tone(move);
 $('sealed').hidden=!!result;
 $('chart-caption').textContent=result?'观察 60 分钟 + 已揭晓 15 分钟 · UTC':'观察 60 分钟 · 验证段尚未揭晓 · UTC';
}
function paintTicket(){
 $('log-count').textContent=records.length;
 const own=state.role==='holder'?chosen:0,selected=own||state.strategy;
 document.querySelector('.choices').innerHTML=STRATEGIES.slice(1).map((label,i)=>'<button class="choice" data-strategy="'+(i+1)+'" aria-pressed="'+(selected===i+1)+'" '+(own||result||busy?'disabled':'')+'><span class="sig '+['','reverse','flat'][i]+'">'+icon(['trend','reverse','flat'][i])+'</span><span><strong>'+label+'</strong><small>'+notes[i]+'</small></span><i class="radio"></i></button>').join('');
 $('lock').disabled=busy||!!own||!!result;
 $('lock').innerHTML=icon('lock')+(busy?'合约执行中':result?'本赛季已揭晓':own?'已锁定 · '+STRATEGIES[own]:'锁定'+STRATEGIES[selected]+'策略');
 $('identity-name').textContent=roles[state.role];$('who').textContent=roles[state.role]+' · '+short(ACCOUNTS[state.role]);
 $('ticket-status').textContent=result?'已揭晓':own?'已锁定':'开放选择';
 $('feedback').textContent=[notice,storageNote].filter(Boolean).join(' ');
 $('phase-title').textContent=result?'赛季已结算':'赛季进度 · 选择阶段';
 $('phase-text').textContent=result?'三条策略的合约成绩与原始报价已公布。':'可先锁定策略，再切换普通地址验证准入规则。';
 $('phase-button').textContent=result?'查看赛季成绩':'结束选择并揭晓';
 $('phase-button').disabled=busy;
}
function makeProof(){
 return {format:'strategy-passport-demo-v1',season:1,chainId:CHAIN,rule:RULE,cutoff:CUTOFF,expires:EXPIRY,contract:arena.contract,feeBp:FEE,priceUnit:'USDT cents',windows:WINDOWS,salt:SALT,commitment:arena.digest,scores:result.totals};
}
function proofDetails(){
 return '<details><summary>赛前承诺与合约信息</summary><dl class="info-list"><div><dt>网络</dt><dd>本地 EVM · 31337</dd></div><div><dt>合约</dt><dd><code>'+arena.contract+'</code></dd></div><div><dt>赛前 Keccak-256</dt><dd><code>'+arena.digest+'</code></dd></div></dl></details>';
}
function renderScores(){
 const el=$('scores-view');
 if(!result){el.innerHTML='<h3>赛季 01 · 成绩</h3><p>本季统一使用三个样本，截止后公开验证段和三条策略的净分。</p><div class="empty">成绩待揭晓<button class="secondary" data-action="reveal">结束选择并揭晓</button></div>'+proofDetails();return}
 const sorted=result.totals.map((value,i)=>({value,i})).sort((a,b)=>b.value-a.value);
 let html='<h3>赛季 01 · 最终排名</h3><p>等额仓位，按净基点累加。1 bp = 0.01%。'+(chosen?'持证地址锁定了「'+STRATEGIES[chosen]+'」，本季 '+signed(result.totals[chosen-1])+' bp。':'本场为旁观演示。')+'</p>';
 const trades=WINDOWS.filter(([open,entry])=>open!==entry).length;
 html+='<div class="leader-grid">'+sorted.map(({value,i},rank)=>'<div class="leader"><small>第 '+(rank+1)+' 名 · '+STRATEGIES[i+1]+'</small><strong class="'+tone(value)+'">'+signed(value)+'</strong> bp<small>出手 '+(i===2?0:trades)+' 次 · 成本 '+(i===2?0:trades*FEE)+' bp</small></div>').join('')+'</div>';
 html+='<div class="table-wrap"><table class="price-table"><thead><tr>'+['样本','观察期开盘','入场价','揭晓价'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+WINDOWS.map((row,i)=>'<tr><td>窗口 '+'ABC'[i]+'</td>'+row.map(p=>'<td>'+money(p)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 html+='<div class="result-actions"><button class="primary" data-action="verify">独立复算成绩</button><button class="secondary" data-action="export">导出证据 JSON</button></div>';
 if(verified){
 const {rows}=verifyProof(makeProof());
 html+='<p class="check" role="status">✓ 赛前承诺匹配，三项净分与合约读数一致。</p><div class="table-wrap"><table class="price-table"><thead><tr>'+['样本','验证涨跌','顺势仓位','出手成本','顺势','反转','空仓'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr><td>'+'ABC'[i]+'</td><td>'+signed(r.move)+' bp</td><td>'+({'1':'做多','-1':'做空','0':'空仓'}[r.side])+'</td><td>'+r.cost+' bp</td>'+r.net.map(v=>'<td class="'+tone(v)+'">'+signed(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p>窗口 B 中，反转策略做多猜对了方向。涨幅只有 5 bp，扣除 10 bp 的往返成本，净分为 −5 bp。</p>';
 }
 el.innerHTML=html+proofDetails();
}
function renderLog(){
 let html='<h3>本地合约执行记录</h3><p>显示本次演示的 EVM 调用、事件和回滚原因。主网持证参与数尚未核验。</p>';
 html+=records.length?records.slice().reverse().map((r,i)=>'<div class="evidence"><strong class="'+(r.ok?'positive':'negative')+'">'+(r.ok?'已执行':'已回滚')+'</strong><div>'+r.title+'<small>'+r.detail+'</small></div><small class="mono">CALL #'+String(records.length-i).padStart(2,'0')+'</small></div>').join(''):'<div class="empty">暂无提交或揭晓记录。<a class="secondary" href="#arena">前往擂台</a></div>';
 $('history-view').innerHTML=html+proofDetails();
}
async function execute(action) {
 if(action.kind==='enter'){
  try{
   const r=await arena.enter(action.role,action.strategy);
   if(r.account!==ACCOUNTS[action.role])throw new Error('回执地址不符');
   chosen=await arena.choice('holder');
   records.push({ok:true,title:roles[action.role]+'锁定'+STRATEGIES[r.strategy],detail:'Entered · '+r.account+' · '+r.gas+' execution gas'});
   return '锁定成功 · 已记录 Entered 事件。';
  }catch(e){if(!errorText[e.message])throw e;records.push({ok:false,title:roles[action.role]+'提交'+STRATEGIES[action.strategy],detail:e.message+' · '+ACCOUNTS[action.role]});return errorText[e.message]+' '+e.message}
 }
 arena.setTime(CUTOFF);result=await arena.reveal();
 records.push({ok:true,title:'三个窗口已揭晓',detail:'Revealed · 数据承诺已通过合约校验'});
 return '赛季已揭晓。';
}
async function perform(action){
 if(busy||!arena)return;
 busy=true;if(dialog.open)dialog.close();paintTicket();
 try{
  notice=await execute(action);state.actions.push(action);save();
  if(action.kind==='reveal')location.hash='scores';
 }catch(e){notice='执行失败 · '+e.message}
 finally{busy=false;paintTicket();route()}
}
function identity(){
 showDialog('切换演示身份','<p>两个本地地址调用同一份合约。持证地址在模拟注册表中的余额为 1，普通地址为 0。</p>'+
 Object.keys(roles).map(r=>'<button data-role="'+r+'" class="choice" aria-pressed="'+(state.role===r)+'"><span class="sig">'+icon(r==='holder'?'shield':'user')+'</span><span><strong>'+roles[r]+'</strong><small>'+short(ACCOUNTS[r])+' · Agent ID × '+(r==='holder'?1:0)+'</small></span><i class="radio"></i></button>').join(''));
}
function rules(){
 showDialog('赛制与计分','<h3>锁定身份和规则</h3><p>每个持证地址每季选一次。观察期上涨，顺势做多、反转做空；下跌时相反；持平时三者都空仓。</p><h3>怎么算分</h3><p>验证段涨跌 =（揭晓价 − 入场价）× 10,000 ÷ 入场价，向零取整。单窗净分 = 仓位方向 × 涨跌基点 − 成本。每次出手扣 10 bp，空仓成本为 0。</p><h3>正式参赛</h3><p>截止为 2026 年 12 月 9 日 16:00（香港时间）。按至少 30 个真实持证地址排期。此 Demo 在本地执行合约，报价、钱包和时钟用于演练。</p><p><a target="_blank" rel="noreferrer" href="https://www.binance.com/zh-CN/support/announcement/detail/95f5dbe0ea674a48a739b59e046648bf">查看币安官方比赛公告</a></p>');
}
function download(){
 const blob=new Blob([JSON.stringify(makeProof(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='strategy-passport-season01.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function handle(action){
 if(action==='close'){dialog.close();return}
 if(action==='rules'){rules();return}
 if(action==='practice'){
  const points=score([[5900000,6000000,6012000]]).totals;
  showDialog('游客试算 · 独立练习窗','<p>观察期从 59,000 涨至 60,000 USDT，随后收于 60,120。验证段上涨 20 bp，每次出手扣 10 bp。</p><dl class="info-list">'+points.map((n,i)=>'<div><dt>'+STRATEGIES[i+1]+'</dt><dd class="'+tone(n)+'">'+signed(n)+' bp</dd></div>').join('')+'</dl><p>练习窗单独计分，你仍可在赛季 01 选择策略。</p><button class="primary" data-action="close">返回擂台</button>');return;
 }
 if(!arena||busy)return;
 if(action==='identity')identity();
 if(action==='lock')showDialog('确认锁定策略','<p>'+roles[state.role]+'将向本地合约提交「'+STRATEGIES[state.strategy]+'」。合约执行身份校验，成功后本季只能使用这一条规则。</p><dl class="info-list"><div><dt>调用地址</dt><dd><code>'+ACCOUNTS[state.role]+'</code></dd></div><div><dt>转账金额</dt><dd>0 BNB · 模拟调用</dd></div></dl><button class="primary" data-action="confirm-lock">确认提交'+STRATEGIES[state.strategy]+'</button>');
 if(action==='confirm-lock')void perform({kind:'enter',role:state.role,strategy:state.strategy});
 if(action==='reveal'){
  if(result){location.hash='scores';return}
  showDialog('结束选择并揭晓','<p>演示时钟将推进到截止点。合约随即停止接收策略，校验样本承诺并结算三个窗口。</p><button class="primary" data-action="confirm-reveal">推进时钟并揭晓</button>');
 }
 if(action==='confirm-reveal')void perform({kind:'reveal'});
 if(action==='verify'){try{verifyProof(makeProof());verified=true;renderScores()}catch(e){showDialog('校验未通过','<p>'+e.message+'</p>')}}
 if(action==='export')download();
 if(action==='reset')showDialog('重开本地演示','<p>这会清空本标签页的模拟回执和选择。已导出的证据可继续复算。</p><button class="primary" data-action="confirm-reset">清空本轮并重开</button>');
 if(action==='confirm-reset'){dialog.close();state=session();save();location.hash='arena';location.reload()}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.action){handle(b.dataset.action);return}
 if(b.dataset.role in roles){state.role=b.dataset.role;notice='';save();dialog.close();paintTicket();return}
 if(b.dataset.strategy){state.strategy=Number(b.dataset.strategy);notice='';save();paintTicket();document.querySelector('[data-strategy="'+state.strategy+'"]').focus()}
 if(b.dataset.period){period=Number(b.dataset.period);document.querySelectorAll('[data-period]').forEach(x=>x.classList.toggle('on',x===b));drawMarket()}
});
$('window').onchange=e=>{windowIndex=Number(e.target.value);drawMarket()};
window.addEventListener('hashchange',()=>{route();document.querySelector('.section-heading').scrollIntoView({block:'start'})});
function validAction(a){return a && (a.kind==='reveal'||(a.kind==='enter'&&Object.hasOwn(roles,a.role)&&[1,2,3].includes(a.strategy)))}
async function boot(){
 mountIcons();drawPassport($('art'));route();drawMarket();
 try{
  let previous=null;
  try{previous=JSON.parse(sessionStorage.getItem(key)||'null')}catch{storageNote='历史演示无法读取，本次从新赛季开始。'}
  if(previous && Object.hasOwn(roles,previous.role)&&[1,2,3].includes(previous.strategy)&&Array.isArray(previous.actions)&&previous.actions.every(validAction))state=previous;
  arena=await createArena();
  for(const action of state.actions)notice=await execute(action);
  busy=false;paintTicket();route();
 }catch(e){$('feedback').textContent='演示初始化失败 · '+e.message;$('lock').textContent='合约初始化失败';$('phase-button').disabled=true}
}
void boot();

