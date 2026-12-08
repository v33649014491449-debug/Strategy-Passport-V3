import {archives} from './combo-archives.mjs';
import {COMBOS,capitalOK,loadComboBars} from './combo-strategies.mjs';
import study from './combo-study.json' with {type:'json'};
const recording=archives.at(-1);
let archiveIndex=archives.length-1,capital=40,roundPicks={};
import {simulateCombo,completedTrades,COMBO_NAMES as NAMES,ROUND_MS,comboRule} from './combo-engine.mjs';
import {REGISTRY,comboSigningText} from './combo-holder.mjs';
import {hexlify,toUtf8Bytes} from 'ethers';
import {listenMarket,collectFrame} from './v2-feed.mjs';
import {createComboPass} from './combo-pass.mjs';
import {comboPayload,digestOf,verifyComboEvidence} from './combo-proof.mjs';
import {drawDie,drawPrice} from './v2-art.mjs';

const $=id=>document.getElementById(id);
const num=(n,d=4)=>Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const signed=(n,d=4)=>(n>0?'+':'')+num(n,d);
const time=(t)=>new Date(t).toISOString().slice(11,19);
const date=t=>new Date(t).toISOString().slice(0,10);
const safe=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const COLORS=['#f4c34e','#6dd4af','#a6a7f1','#f4bc76','#68ccd9','#c7abfc','#e9a3ae','#94b9fc','#c6d889'],SYMBOLS=['⚄','≋','⌁','⚀','⚁','⚂','⚃','⚄','⚅'];
const ERR={'missing-freeze-book':'封盘时缺少盘口','stale-freeze-book':'封盘盘口已过期','beacon-unavailable-or-invalid':'公共信标未按时通过验证','missing-execution-book':'执行时缺少有效盘口','collector-unavailable':'公共采集窗口错过或行情中断'};
const BROWSER_KEY='strategy-combo-session-1';
let mode='archive',count=1,selected=1,tape=recording,role='holder',policy=1,entry=null,pass=null,passPromise=null,sealPromise=null,sealed=null;
let feed=null,ticker=null,playback=null,streamState='',latest=null,chart=[],generation=0,busy=false,liveOffset=0,shared=false,fetching=false,requested=new Set(),tab='price',message='',restoreMsg='';
let run=simulateCombo({...recording,capital,frames:recording.frames.slice(0,1)});
function visibleTape(){return {...tape,capital,frames:tape.frames.slice(0,count)}}
function persist(){try{sessionStorage.setItem(BROWSER_KEY,JSON.stringify({mode,capital,archiveIndex,roundPicks,count,selected,entry,role,policy,tape:mode==='live'?tape:null,shared,chart:mode==='live'?chart:null}))}catch{}}
function resetRuntime(){
 roundPicks={};generation++;clearInterval(ticker);clearInterval(playback);ticker=null;playback=null;feed?.();feed=null;
 pass=null;passPromise=null;sealPromise=null;sealed=null;busy=false;latest=null;streamState='';message='';requested=new Set();fetching=false;chart=[];restoreMsg='';
 $('proof-msg').textContent='';
}
function ensurePass(){
 if(pass)return Promise.resolve(pass);
 const token=generation,registered=entry;
 return passPromise??=createComboPass(tape.wave,tape.start,capital).then(async p=>{
  if(registered&&registered.type!=='bsc-signature'){const restored=await p.enter('holder',registered.policy,registered.time);if(digestOf(restored)!==digestOf(registered))throw new Error('报名回执与本场不符')}
  if(token!==generation)throw new Error('已切换比赛');return pass=p;
 });
}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,3200)}
function show(title,html){$('dtitle').textContent=title;$('dbody').innerHTML=html;if(!$('dialog').open)$('dialog').showModal()}
function route(){
 const results=location.hash==='#results';$('arena').hidden=results;$('results').hidden=!results;
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash===(results?'#results':'#arena')));
 if(results)renderResult();else requestAnimationFrame(renderMarket);
}
function currentRound(){return run.rounds.find(r=>r.index===selected)??run.rounds.at(-1)}
function currentFrame(){return tape.frames.slice(0,count).find(f=>f.index===selected)??tape.frames[count-1]}
function prices(){
 if(mode==='live')return chart.slice(-250);
 const f=currentFrame();const end=f?.execution?.t??f?.at??(tape.start-1);
 return tape.chart.filter(v=>v[0]<=end).slice(-210);
}
function renderMarket(){
 if($('arena').hidden)return;
 const points=prices(),frame=currentFrame(),live=mode==='live',book=live?latest:(frame?.execution??frame?.book);
 const midpoint=book?(Number(book.asks[0][0])+Number(book.bids[0][0]))/2:points.at(-1)?.[1];
 $('market-price').textContent=midpoint!=null?num(midpoint,2):'—';
 const delta=midpoint==null||!points.length?0:midpoint-points[0][1];
 $('market-change').textContent=points.length?signed(delta,2)+' USDT · 图内涨跌':'等待真实行情';
 $('market-change').className=delta<0?'neg':'pos';
 $('spread').textContent=book?num(book.asks[0][0]-book.bids[0][0],2)+' USDT':'—';
 $('feed-state').textContent=live?(book&&Date.now()-book.t<3000?'实时盘口':'行情连接中 / 过期'):'真实录带';
 $('feed-state').className='pill '+(live&&book&&Date.now()-book.t<3000?'green':'amber');
 $('market-clock').textContent=live?'UTC · 实时显示':'UTC · 逐秒回放';
 $('market-time').textContent=points.length?date(points.at(-1)[0])+' '+time(points.at(-1)[0])+' UTC':'—';
 $('plot').hidden=tab!=='price';$('depth').hidden=tab!=='depth';
 if(tab==='price'){drawPrice($('price-chart'),points);$('no-plot').textContent=points.length?'':'等待有效报价'}
 else $('depth').innerHTML=book?'<div class="depthrow"><span>买量 BTC</span><span>买价 USDT</span><span>卖价 USDT</span><span>卖量 BTC</span></div>'+book.bids.slice(0,5).map((b,i)=>'<div class="depthrow"><span>'+num(b[1],5)+'</span><span class="pos">'+num(b[0],2)+'</span><span class="neg">'+num(book.asks[i]?.[0]??0,2)+'</span><span>'+num(book.asks[i]?.[1]??0,5)+'</span></div>').join(''):'<div class="empty">等待五档快照</div>';
}
function spark(i){
 const nums=[capital,...run.rounds.map(r=>r.decisions[i].net)],lo=Math.min(...nums),hi=Math.max(...nums),span=Math.max(.001,hi-lo);
 return '<svg class="spark" viewBox="0 0 90 30" aria-hidden="true"><path fill="none" stroke="'+COLORS[i]+'" stroke-width="2" d="'+nums.map((v,k)=>(k?'L':'M')+(k*88/Math.max(1,nums.length-1)+1)+' '+(26-(v-lo)/span*21)).join(' ')+'"/></svg>';
}
function rank(a){return 1+run.accounts.filter(b=>b.net>a.net).length}
function renderCards(){
 const cards=run.accounts.map(a=>{const i=a.policy;return '<article class="scard '+(entry?.policy===i?'mine':'')+'" style="--accent:'+COLORS[i]+'"><div class="cardtop"><div class="strategy-name"><span class="glyph">'+SYMBOLS[i]+'</span>'+NAMES[i]+'</div><span class="rank">'+(entry?.policy===i?'我的策略 · ':'')+COMBOS[i].group+' · '+(run.status==='void'?'作废':'#'+rank(a))+'</span></div><div class="card-rule">'+safe(COMBOS[i].description)+'</div><div class="frequency">BTC 后段 · 月均 '+num(study.results[1].rows[i].perMonth,1)+' 笔 · 净收益 '+signed(study.results[1].rows[i].ret,1)+'%</div><div class="metric"><div><span class="money">'+num(a.net)+'</span> <span class="unit">USDT</span></div>'+spark(i)+'</div><div class="card-foot"><span>净损益 <b class="'+(a.net<capital?'neg':'pos')+'">'+signed(a.net-capital)+'</b></span><span>手续费 <b>'+num(a.fees)+'</b></span></div><button class="trace-link" data-practice="'+i+'">逐笔推演</button></article>'});
 const open=$('cards').querySelector('details')?.open??false;
 $('cards').innerHTML=cards.slice(0,3).join('')+'<details class="alternates" '+(open?'open':'')+'><summary>备选组合 · 2 套</summary><div class="cards">'+cards.slice(3).join('')+'</div></details>';
}
function renderRounds(){
 const r=currentRound();$('round-num').textContent=r?'第 '+r.index+' / 6 轮':'等待开场';
 $('roll').textContent=r?.face??'—';$('beacon-state').textContent=r?.face?'drand · 已验签':r?'本轮跳过':'等待公共信标';
 drawDie($('die'),r?.face);
 $('rounds').innerHTML=Array.from({length:6},(_,i)=>'<button data-round="'+(i+1)+'" class="'+(selected===i+1?'on':'')+'" '+(i>=count?'disabled':'')+'>R'+(i+1)+'</button>').join('');
 $('reason-list').innerHTML=r?r.decisions.map((d,i)=>'<div class="detailrow"><strong style="color:'+COLORS[i]+'">'+NAMES[i]+'</strong><span class="action-tag '+(d.action==='卖出'?'neg':d.action==='买入'?'pos':'')+'">'+d.action+'</span><p>'+safe(ERR[d.why]??d.reason)+(d.volume?'<small>成交 '+num(d.qty,5)+' BTC × '+num(d.price,2)+' USDT · 费用 '+num(d.fee,6)+' USDT</small>':'<small>无成交 · 本轮费用 0 USDT</small>')+'</p></div>').join(''):'<div class="empty">封盘后，这里逐项解释各策略的仓位、成交和费用。</div>';
 $('wave-label').textContent='本轮理由 · '+(r?time(r.at)+' UTC':'等待第一轮');
}
function renderControls(){
 document.querySelector('[data-act="archive"]').classList.toggle('on',mode==='archive');document.querySelector('[data-act="live"]').classList.toggle('on',mode==='live');
 $('wallet-name').textContent=entry?'已报 · '+NAMES[entry.policy]:'Agent ID 报名';
 $('round-entry').hidden=mode!=='archive';
 const pickButton=$('round-entry').querySelector('button');pickButton.hidden=count>=6;pickButton.textContent='参与第 '+Math.min(count+1,6)+' 轮';
 const priorPick=roundPicks[selected],shown=run.rounds[selected-1];
 if(priorPick!==undefined&&shown){
  const before=run.rounds[selected-2],deltas=shown.decisions.map((d,i)=>Math.round((d.net-(before?.decisions[i].net??capital))*1e7));
  const best=Math.max(...deltas);$('pick-result').textContent=shown.skip?'本轮数据缺失，练习不计分。':'你选择了'+NAMES[priorPick]+'，本轮净损益 '+signed(deltas[priorPick]/1e7,5)+' U。'+(deltas[priorPick]===best?(deltas.filter(v=>v===best).length>1?'并列本轮第一。':'本轮第一。'):'本轮最高 '+signed(best/1e7,5)+' U。');
 }else $('pick-result').textContent='';
 $('stake-label').textContent=num(capital,2)+' USDT';
 document.querySelectorAll('[data-act=replay]').forEach(b=>b.hidden=mode==='live');
 $('step').hidden=mode==='live'||count===6;
 $('step').textContent=count===6?(mode==='live'?'下一场':'重播本场'):'下一轮';
 $('play').textContent=count===6?'查看最终成绩':mode==='live'?'查看报名':playback?'暂停回放':'▶ 播放回放';
 if(mode==='archive')$('race-status').textContent=restoreMsg||('历史场 '+(archiveIndex+1)+' / '+archives.length+' · 每轮 30 秒，回放 10×'+(count===6?' · 已结束':''));
 if(mode==='archive'&&tape.wave===recording.wave&&currentRound()){
  const round=currentRound(),orders=round.decisions.filter(d=>d.action==='买入'||d.action==='卖出');
  if(orders.length)$('race-status').textContent+=' · '+orders.map(d=>NAMES[d.policy]+d.action).join('、');
 }
 else if(mode==='live'){
  const remaining=Math.ceil((tape.start+count*ROUND_MS-(Date.now()+liveOffset))/1000);
  $('race-status').textContent=(shared?'共享实时场':'本机实时场')+' · '+(count>=6?(run.status==='void'?'本场作废':'已结算'):remaining>0?'距第 '+(count+1)+' 轮 '+remaining+' 秒':'等待封盘与验签')+(message?' · '+message:'');
 }
}
function refresh(){
 run=simulateCombo(visibleTape());selected=Math.min(Math.max(1,selected),Math.max(1,count));renderMarket();renderCards();renderRounds();renderControls();renderResult();persist();
}
function renderResult(){
 const end=count===6,sorted=run.status==='void'?[...run.accounts]:[...run.accounts].sort((a,b)=>b.net-a.net),winners=sorted.filter(a=>a.net===sorted[0].net).map(a=>NAMES[a.policy]);
 $('score-status').textContent=run.status==='settled'?'清算完成':run.status==='void'?'本场作废':'进行中';
 $('winner').textContent=run.status==='settled'?winners.join('、')+(winners.length>1?' 并列第一':' 获胜'):run.status==='void'?'终局数据不完整，无法判定赢家':'本场已完成 '+count+' / 6 轮';
 $('result-summary').textContent=(end?'最终':'当前')+'净值已计入每次实际成交的手续费。'+(end?'':'第六轮按买档卖出持仓。')+(entry?'你的报名策略为'+NAMES[entry.policy]+'。':'当前为旁观账户。');
 $('score-table').innerHTML=sorted.map(a=>'<tr><td>'+NAMES[a.policy]+'</td><td>'+num(a.net,6)+'</td><td class="'+(a.net<capital?'neg':'pos')+'">'+signed(a.net-capital,6)+'</td><td>'+num(a.fees,6)+'</td><td>'+completedTrades(run.rounds,a.policy)+'</td><td>'+num(a.drawdown*100,3)+'%</td></tr>').join('');
 if(run.status==='void')$('result-summary').textContent='本场无有效排名。以下为最后可用报价计算的暂估余额，未清算的持仓仍有价格风险。';
 $('verify').disabled=!end;$('export').disabled=!end;
 $('proof-meta').innerHTML='<p class="source">波次 <code>'+safe(tape.wave)+'</code> · '+safe(mode==='archive'?'真实行情回放':shared?'共享实时场':'本机实时场')+'</p><p class="source">'+(entry?(entry.type==='bsc-signature'?'BSC 持证核验 · 钱包签名 · ':'本地 EVM · Registered · ')+safe(entry.account)+' · '+NAMES[entry.policy]:'旁观 · 无报名回执')+'</p><code>'+safe(sealed?.digest??'赛后复算或导出时生成封存摘要')+'</code>';
}
function advance(){if(mode!=='archive'||count>=6)return;count++;selected=count;if(count===6){clearInterval(playback);playback=null}refresh()}
function archive(reset=true){
 resetRuntime();mode='archive';tape=archives[archiveIndex];count=reset?1:0;selected=count||1;entry=null;shared=false;refresh();route();
}
function recordBook(b){
 latest=b;const last=chart.at(-1),v=(b.bids[0][0]+b.asks[0][0])/2;
 if(!last||Math.floor(last[0]/1000)!==Math.floor(b.t/1000)){chart.push([b.t,v]);if(chart.length>360)chart.shift()}
}
async function api(path,opts={}){
 const r=await fetch('/api/'+path,{cache:'no-store',signal:AbortSignal.timeout(25000),...opts});if(!r.ok)throw new Error('服务 HTTP '+r.status);
 return r.json();
}
async function live(restore,device=false){
 resetRuntime();const token=generation;mode='live';entry=restore?.entry??null;count=restore?.tape?.frames.length??0;selected=restore?.selected??(count||1);
 let lobby;
 if(!device&&location.protocol!=='file:'){try{lobby=await api('lobby',{signal:AbortSignal.timeout(3500)})}catch{}}
 if(token!==generation)return;
 shared=restore?restore.shared:!!lobby?.serverTime;
 liveOffset=lobby?.serverTime?lobby.serverTime-Date.now():0;
 const start=restore?.tape?.start??lobby?.start??Math.ceil((Date.now()+24000)/30000)*30000;
 tape=restore?.tape??{wave:(shared?'BTC-':'DEVICE-')+start,start,source:shared?'binance-depth5-server':'binance-depth5-device',frames:[]};
 chart=restore?.chart??[];
 if(count<6){
  try{feed=listenMarket({onBook:b=>{if(token===generation)recordBook(b)},onStatus:s=>streamState=s})}catch{streamState='disconnected'}
 }
 async function update(){
  if(token!==generation||count>=6)return;
  const index=count+1,at=start+count*ROUND_MS,now=Date.now()+liveOffset;
  if(shared){
   if(at-now<=6800&&at-now>100&&!requested.has(index)){requested.add(index);void api('capture?start='+start+'&index='+index,{method:'POST'}).catch(()=>{})}
   if(now>=at&&!fetching){
    fetching=true;try{
     const remote=await api('wave?start='+start);
     if(token===generation&&remote.wave===tape.wave&&remote.frames.length>count){
      if(remote.frames.length>6)throw new Error('波次长度异常');
      for(const f of remote.frames.slice(count)){if(f.beacon&&!verifyDrand(f))throw new Error('信标签名无效')}
      tape.frames=remote.frames;count=tape.frames.length;selected=count;message='';
      if(!latest){const b=tape.frames.at(-1).execution??tape.frames.at(-1).book;if(b)recordBook(b)}refresh();
     }
    }catch{if(token===generation)message='公共场数据暂未同步'}finally{if(token===generation)fetching=false}
   }
  }else if(!requested.has(index)){
   requested.add(index);
   const dayBars=new Promise(resolve=>setTimeout(resolve,Math.max(0,at-Date.now()-3500))).then(()=>loadComboBars(at)).catch(()=>null);
   const f=now>at+2000?{index,at,book:null,execution:null,beacon:null,skip:'collector-unavailable'}:
    await collectFrame({index,at,getBook:params=>feed?.getBook(params)}).catch(()=>({index,at,book:null,execution:null,beacon:null,skip:'collector-unavailable'}));
   const bars=await dayBars;if(token!==generation)return;tape.frames.push({...f,bars});count=tape.frames.length;selected=count;refresh();
  }
  if(token===generation&&count>=6){feed?.();feed=null;clearInterval(ticker)}
 }
 refresh();route();if(count<6){ticker=setInterval(()=>{renderControls();renderMarket();void update()},750);void update()}
}
import {verifyBeacon} from './v2-beacon.mjs';
const verifyDrand=f=>verifyBeacon(f.beacon,f.at);
function entryDialog(nextIndex=null){
 const upcoming=Number.isInteger(nextIndex),target=upcoming?archives[nextIndex]:tape;
 const locked=upcoming?null:entry;
 if(busy)return;
 show(upcoming?'报名下一场回放':'Agent ID 报名','<p>'+ (upcoming?'历史场 '+(nextIndex+1)+' / '+archives.length+' · '+time(target.start)+' UTC。报名成功后切换到该场；可逐轮揭晓或播放。':'选择身份、策略和入金。所有策略按同样本金公平计分。')+'</p><label>身份<select id="role"><option value="holder">持证地址 · Agent ID × 1</option><option value="guest">普通地址 · Agent ID × 0</option></select></label><label>登记策略<select id="policy">'+NAMES.map((n,i)=>'<option value="'+i+'">'+COMBOS[i].group+' · '+n+'</option>').join('')+'</select></label><p>'+ (mode==='archive'?'报名成功后从第 1 轮开始重播录制场。':'仅在本波次第一轮封盘前接受报名。')+'</p><label>模拟入金 · 上限 40 USDT<input id="capital-input" type="number" inputmode="decimal" min="0.01" max="40" step="0.01" required></label><small>每笔模拟最小成交额 5 U，更低金额可体验持币等待。</small><div id="regmsg" role="status"></div><button class="primary" data-act="submit">确认报名 · 模拟调用</button>');
 $('role').value=role==='bsc'?'holder':role;$('policy').value=locked?.policy??policy;
 $('capital-input').value=capital.toFixed(2);$('capital-input').disabled=!!locked;
 if(upcoming)$('capital-input').dataset.next=String(nextIndex);
 if(mode==='live'&&shared){
  $('role').add(new Option('真实持证钱包 · BSC 签名报名','bsc'));
  if(role==='bsc')$('role').value=role;
  const tip=document.createElement('p');tip.className='source';tip.textContent='真实钱包选项需要兼容的 BSC 注入钱包。服务端核对官方注册表并验证本人签名，报名记录保存在此 Demo；主办方按参赛合约的实际链上交易计数。';
  $('dbody').append(tip);
  const updateIdentityCopy=()=>{
   const real=$('role').value==='bsc';
   $('dbody').querySelector('p').textContent=real?'用持有 Agent ID 的 BSC 钱包签名，登记本场支持的策略。各策略使用相同本金。':'用演示地址向本地 EVM 合约登记一条策略。各策略使用相同本金。';
   $('dbody').querySelector('[data-act=submit]').textContent=real?'签名报名 · BSC 持证核验':'确认报名 · 模拟调用';
  };
  $('role').addEventListener('change',updateIdentityCopy);updateIdentityCopy();
 }
 if(locked)$('regmsg').textContent='已登记 '+NAMES[locked.policy]+(locked.type==='bsc-signature'?' · 签名报名':' · Registered');
}
async function submit(){
 if(busy)return;const token=generation;busy=true;role=$('role').value;policy=Number($('policy').value);const btn=document.querySelector('[data-act=submit]');btn.disabled=true;
 try{
  const field=$('capital-input'),amount=capitalOK(field.valueAsNumber);
  const upcoming=field.dataset.next!==undefined,idx=upcoming?Number(field.dataset.next):archiveIndex;
  const target=upcoming?archives[idx]:tape;
  if(!upcoming&&entry&&amount!==capital)throw new Error('报名后本金锁定');
  const p=(upcoming||amount!==capital||(!entry&&sealed))?await createComboPass(target.wave,target.start,amount):await ensurePass();
  const timeOfCall=mode==='archive'?target.start-1000:Date.now()+liveOffset;
  let e;
  if(role==='bsc'){
   if(mode!=='live'||!shared||Date.now()+liveOffset>=tape.start)throw new Error('RegistrationClosed');
   if(entry&&entry.type!=='bsc-signature')throw new Error('本场已绑定演示地址，请在下一波使用真实钱包');
   const wallet=window.ethereum;if(!wallet?.request)throw new Error('未发现兼容钱包，请在支持 BSC 的钱包浏览器打开本站');
   const [account]=await wallet.request({method:'eth_requestAccounts'});
   if(Number(await wallet.request({method:'eth_chainId'}))!==56)throw new Error('请在钱包中切换至 BNB Smart Chain 主网');
   const input={type:'bsc-signature',wave:tape.wave,start:tape.start,registry:REGISTRY,rules:comboRule(amount),account,policy,capital:amount};
   input.signature=await wallet.request({method:'personal_sign',params:[hexlify(toUtf8Bytes(comboSigningText(input))),account]});
   const r=await fetch('/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(12000)});
   const response=await r.json();if(!r.ok)throw new Error(response.error||'真实报名失败');e=response.entry;
  }else{
   if(!upcoming&&entry?.type==='bsc-signature')throw new Error('此场已绑定真实钱包');
   e=await p.enter(role,policy,Math.floor(timeOfCall));
  }
  if(token!==generation)return;
  if(upcoming){resetRuntime();archiveIndex=idx;tape=target;shared=false}
  capital=amount;pass=p;passPromise=null;entry=e;sealed=null;sealPromise=null;
  if(mode==='archive'){roundPicks={};clearInterval(playback);playback=null;count=0;selected=1}
  $('proof-msg').textContent='';location.hash='arena';$('dialog').close();refresh();toast((role==='bsc'?'BSC 持证签名':'Registered')+' · '+NAMES[policy]+' 报名成功');
 }catch(e){
  const errors={AgentIdRequired:'普通地址持证余额为 0，合约拒绝报名。',AlreadyRegistered:'同一地址已报名，本场策略已锁定。',RegistrationClosed:'本场报名已截止。可以旁观，或开启下一场。'};
  if($('regmsg'))$('regmsg').textContent=(errors[e.message]??'报名失败')+' · '+e.message;
 }finally{busy=false;btn.disabled=false}
}
async function seal(){
 if(sealed)return sealed;
 const token=generation;
 return sealPromise??=(async()=>{
  const data=comboPayload(visibleTape(),entry),digest=digestOf(data),p=await ensurePass();
  if(await p.seal(digest)!==digest)throw new Error('合约摘要不符');
  if(token!==generation)throw new Error('已切换赛场');
  sealed={digest,data};renderResult();return sealed;
 })().catch(e=>{if(token===generation)sealPromise=null;throw e});
}
function confirmSwitch(next){
 if(mode===next){if(mode==='live'&&count===6)void live();return}
 if(entry||mode==='live'&&count<6){show('切换赛场','<p>将离开本次体验并进入'+(next==='live'?'实时赛场':'行情回放')+'。若需保留成绩，请先在已结束的比赛中导出证据。</p><button class="primary" data-act="switch-'+next+'">确认切换赛场</button>');return}
 if(next==='live')void live();else archive();
}
function practice(initial=0){
 show('组合成交 · 逐笔推演','<label>交易组合<select id="trace-policy">'+COMBOS.map((d,k)=>'<option value="'+k+'">'+d.name+'</option>').join('')+'</select></label><label>币种与区间<select id="trace-period">'+study.results.map((s,i)=>'<option value="'+i+'">'+s.symbol+' · '+s.period+' · '+s.from+' 至 '+s.to+'</option>').join('')+'</select></label><div id="trace-body"></div>');
 const policySelect=$('trace-policy'),periodSelect=$('trace-period');policySelect.value=String(initial);periodSelect.value='1';
 let index=0,revealed=false;
 function paint(){
  const data=study.results[Number(periodSelect.value)],row=data.rows[Number(policySelect.value)],trades=row.examples??[];
  if(!trades.length){$('trace-body').innerHTML='<div class="empty">此区间没有完成的买卖。现金等待同样是规则的结果。</div>';return}
  const x=trades[index],bar=x.pattern;
  $('trace-body').innerHTML='<small>示例 '+(index+1)+' / '+trades.length+' · 取本段最早成交 · 初始 40 U 连续复投</small><h3>'+date(x.enter)+' '+time(x.enter)+' UTC 模拟买入</h3><p>'+safe(x.reason)+'。入场仓位 '+num(x.weight*100,0)+'%，回测共用骰点 '+x.face+'。</p><div class="minirow"><span>信号 K 线 · '+time(bar[0])+' UTC'+'</span><b>收 '+num(bar[4],2)+'</b></div><small>开 '+num(bar[1],2)+'　高 '+num(bar[2],2)+'　低 '+num(bar[3],2)+'　量 '+num(bar[5],1)+'</small><div class="minirow"><span>下一根开盘模拟买入金额</span><b>'+num(x.volume,3)+' USDT</b></div>'+(revealed?'<div class="outcome"><strong class="'+(x.pnl<0?'neg':'pos')+'">'+signed(x.pnl,4)+' USDT</strong><p>'+date(x.exit)+' '+time(x.exit)+' UTC · '+x.exitKind+'。买卖共付手续费 '+num(x.fees,4)+' U；继续持现金的损益为 0 U。</p></div>':'<button class="primary" id="trace-reveal">揭晓扣费结果</button>')+'<div class="race-actions"><button class="minor" id="trace-prev" '+(index===0?'disabled':'')+'>上一笔</button><button class="minor" id="trace-next" '+(index===trades.length-1||!revealed?'disabled':'')+'>下一笔成交</button></div>';
  if(!revealed)$('trace-reveal').onclick=()=>{revealed=true;paint()};$('trace-prev').onclick=()=>{index--;revealed=false;paint()};$('trace-next').onclick=()=>{index++;revealed=false;paint()};
 }
 policySelect.onchange=periodSelect.onchange=()=>{index=0;revealed=false;paint()};paint();
}
function showStudy(){
 const options=study.results.map((set,i)=>'<option value="'+i+'">'+set.symbol+' · '+set.period+' · '+set.from+' 至 '+set.to+'</option>').join('');
 show('组合策略历史回测','<p>使用 Binance BTCUSDT、ETHUSDT 5 分钟 K 线。三种常用组合与两种备选组合共享同一套特征、手续费和 40 U 本金。月均交易量少于 20 笔的组合会标成未达短线门槛。</p><label>数据区间<select id="study-period">'+options+'</select></label><div id="study-rows"></div><p class="source">成交按下一根 5 分钟 K 线开盘，单边手续费 0.05%，滑点 0.02%，含 5 U 最小成交额。BTC 两段数据参与过频率比较；ETH 用于固定规则后的跨币种复核。两个半年段分别以 40 U 起步。</p><p class="source"><a href="https://github.com/binance/binance-public-data" target="_blank" rel="noreferrer">Binance 公开数据</a> · <a href="https://github.com/freqtrade/freqtrade" target="_blank" rel="noreferrer">Freqtrade 回测与偏差检查</a></p>');
 const select=$('study-period');select.value='1';
 function renderStudy(){const set=study.results[Number(select.value)],rows=set.rows;$('study-rows').innerHTML='<h3>'+set.symbol+' · '+set.period+' · 月均交易门槛 '+(rows.every(r=>r.perMonth>=20)?'通过':'部分未通过')+'</h3><div class="tablebox"><table><thead><tr><th>组合</th><th>组别</th><th>净收益</th><th>最大回撤</th><th>完整买卖</th><th>月均笔数</th><th>每笔期望 U</th><th>零成本收益</th><th>成本压力</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.name+'</td><td>'+r.group+'</td><td class="'+(r.ret<0?'neg':'pos')+'">'+signed(r.ret,2)+'%</td><td>'+num(r.dd,1)+'%</td><td>'+r.roundTrips+'</td><td class="'+(r.perMonth<20?'neg':'pos')+'">'+num(r.perMonth,1)+'</td><td>'+signed(r.expectU,3)+'</td><td>'+signed(r.grossRet,2)+'%</td><td>'+signed(r.stressRet,2)+'%</td></tr>').join('')+'</tbody></table></div><small>成本压力为每侧手续费 0.10%、滑点 0.05%。月均按完整买入—卖出计算，本版以月均至少 20 笔完整买卖为频率门槛。</small>'}
 const renderWithMonths=()=>{renderStudy();const d=study.results[Number(select.value)];$('study-rows').insertAdjacentHTML('beforeend','<h3>逐月完整买卖与净收益</h3><div class="tablebox"><table><thead><tr><th>组合</th>'+d.months.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+d.rows.map(r=>'<tr><td>'+r.name+'</td>'+r.monthly.map((n,i)=>'<td>'+n+' 笔<br><small>'+signed(r.monthlyRet[i],1)+'%</small></td>').join('')+'</tr>').join('')+'</tbody></table></div><p>同期买入持有 '+signed(d.holdRet,2)+'%，持现 0%。各组合均从 40 U 起步。</p><details><summary>成本过滤实验 · 减少低波动时交易</summary><p>只增加一个条件：前 12 根的平均真实波幅须覆盖一次买卖的手续费与滑点，合计 0.14%。其余条件相同。此对照使用已观察的历史区间。</p><div class="tablebox"><table><thead><tr><th>组合</th><th>过滤后月均</th><th>过滤后净收益</th><th>原净收益</th></tr></thead><tbody>'+d.rows.map(r=>'<tr><td>'+r.name+'</td><td>'+num(r.costFilter.perMonth,1)+'</td><td>'+signed(r.costFilter.ret,2)+'%</td><td>'+signed(r.ret,2)+'%</td></tr>').join('')+'</tbody></table></div></details>')}; select.onchange=renderWithMonths;renderWithMonths();
}
function candleReplay(){
 clearInterval(playback);playback=null;renderControls();
 let index=0;
 function draw(){
  const f=study.replay[index],last=index===study.replay.length-1;
  const best=Math.max(...f.decisions.map(d=>d.net));
  const leaders=NAMES.filter((_,i)=>Math.abs(f.decisions[i].net-best)<1e-8);
  show('有成交的历史回放','<p>BTCUSDT · 2026 年 6 月回测从第一笔买入至首次全部清仓。五套组合各用 40 模拟 USDT，按同一根真实五分钟 K 线的下一根开盘成交。</p><div class="minirow"><b>'+date(f.at)+' '+time(f.at)+' UTC</b><span>'+(index+1)+' / '+study.replay.length+'</span></div><p>BTC 开盘 '+num(f.open,2)+' USDT · 回测模拟骰点 '+f.face+'</p>'+f.decisions.map((d,i)=>'<div class="detailrow"><strong>'+NAMES[i]+'</strong><span class="action-tag">'+d.action+'</span><p>'+safe(d.reason)+'<small>净值 '+num(d.net,4)+' U · 本次费用 '+num(d.fee,4)+' U · 已完成 '+d.roundTrips+' 笔</small></p></div>').join('')+(last?'<p class="outcome">本段最高净值 '+num(best,4)+' U · '+leaders.join('、')+'。全段收益请查看历史回测。</p>':'')+'<div class="race-actions"><button class="minor" id="candle-restart">从头重播</button><button class="primary" id="candle-next" '+(last?'disabled':'')+'>揭晓下一次成交</button></div><small>本例沿用连续回测账本，单边手续费 0.05%、滑点 0.02%。比赛报名与公共骰点见六轮盘口赛。</small>');
  $('candle-restart').onclick=()=>{index=0;draw()};
  $('candle-next').onclick=()=>{if(!last){index++;draw()}};
 }
 draw();
}
function rules(){show('组合规则与计分','<h3>如何确认一次入场</h3><p>使用最近 48 根已收盘的五分钟 K 线。UTC 整点、半点检查入场。每套组合的价格位置、触发形态和相对成交量需要同时满足。共享骰点 1–2、3–4、5–6 对应 50%、75%、95% 的仓位。</p><h3>所有组合使用相同退出规则</h3><p>每五分钟收盘检查止损、止盈或持仓满四小时。止损距离取 2.2 倍入场 ATR 和入场价 0.6% 中的较大值；止盈取 4.5 倍 ATR 和 1.2% 中的较大值。</p><h3>竞赛与回测</h3><p>六轮赛场每 30 秒揭晓一次，使用五档盘口，单边费用 0.05%，第六轮统一清仓。长区间回测连续持仓，在下一根开盘计入滑点。月均笔数按卖出月份统计，每笔须完成一次买入和一次卖出。报名回执绑定组合和模拟本金。</p>')}
async function action(a){
 if(a==='close')return $('dialog').close();
 if(a==='rules'){rules();if(mode==='live'&&shared)$('dbody').insertAdjacentHTML('beforeend','<button class="minor" data-act="device-confirm">改用本机实时行情</button>');return}
 if(a==='device-confirm'){show('切换为本机实时场','<p>会离开当前公共波次，并由本机直接连接 Binance 和 drand 开启新的一场比赛。</p><button class="primary" data-act="device">开启本机实时场</button>');return}
 if(a==='device'){$('dialog').close();return live(null,true)}
 if(a==='round-entry'&&mode==='archive'&&count<6){
  clearInterval(playback);playback=null;renderControls();
  show('参与第 '+(count+1)+' 轮','<p>揭晓前选一套你看好的组合，按本轮扣费净损益比较。这是回放练习，本场 Agent ID 报名仍按原策略计分。</p><label>本轮支持的策略<select id="pick-policy">'+NAMES.map((n,i)=>'<option value="'+i+'">'+COMBOS[i].group+' · '+n+'</option>').join('')+'</select></label><button class="primary" data-act="reveal-pick">锁定选择并揭晓下一轮</button>');
  $('pick-policy').value=String(entry?.policy??0);return;
 }
 if(a==='reveal-pick'&&mode==='archive'&&count<6){
  roundPicks[count+1]=Number($('pick-policy').value);$('dialog').close();advance();return;
 }
 if(a==='candle-replay')return candleReplay();
 if(a==='practice')return practice();
 if(a==='study')return showStudy();
 if(a==='replay'){
  roundPicks={};clearInterval(playback);playback=null;count=0;selected=1;sealed=null;sealPromise=null;pass=null;passPromise=null;$('proof-msg').textContent='';location.hash='arena';advance();if(count<6)playback=setInterval(advance,3000);renderControls();return;
 }
 if(a==='join-next'){
  if(mode==='archive')return entryDialog((archiveIndex+1)%archives.length);
  if(count===0&&Date.now()+liveOffset<tape.start)return entryDialog();
  show('报名下一场实时赛','<p>将切换到下一个可报名的实时波次。可先导出已结束比赛的成绩。</p><button class="primary" data-act="live-next">进入下一场并报名</button>');return;
 }
 if(a==='live-next'){$('dialog').close();await live();location.hash='arena';return entryDialog()}
 if(a==='entry')return entryDialog();if(a==='submit')return submit();
 if(a==='archive'||a==='live'){if(a===mode){location.hash='arena';return}return confirmSwitch(a);}
 if(a.startsWith('switch-')){$('dialog').close();location.hash='arena';return a==='switch-live'?live():archive()}
 if(a==='step'){
  if(count===6){if(mode==='live')return live();count=0;selected=1;$('proof-msg').textContent='';refresh();return}
  return advance();
 }
 if(a==='play'){
  if(count===6){location.hash='results';return}if(mode==='live')return entryDialog();
  if(playback){clearInterval(playback);playback=null}else{advance();if(count<6)playback=setInterval(advance,3000)}renderControls();return;
 }
 if(a==='import'){return $('file').click()}
 if(a==='verify'||a==='export'){
  const f=await seal();
  if(a==='verify'){await verifyComboEvidence(f,f.digest);const extra=await independent(f);$('proof-msg').textContent='✓ 复算通过 · 盘口、信标、账本与封存摘要一致。'+extra;return}
  const url=URL.createObjectURL(new Blob([JSON.stringify(f,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='strategy-passport-'+tape.wave+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
 }
}
async function independent(f){
 if(archives.some(t=>t.wave===f.data.wave)&&f.data.entry?.type!=='bsc-signature')return '已比对内置原始录带。';
 if(f.data.source!=='binance-depth5-server'||location.protocol==='file:')return '本机采集，外部行情与报名时间需另核。';
 const remote=await api('wave?start='+f.data.start);
 const frames=f.data.format==='strategy-passport-v2.1'?remote.frames.map(({bars,...frame})=>frame):remote.frames;
 if(remote.wave!==f.data.wave||digestOf(frames)!==digestOf(f.data.frames))throw new Error('共享赛场原始记录不一致');
 if(f.data.entry?.type==='bsc-signature'){
  const receipt=await api('entry?start='+f.data.start+'&account='+encodeURIComponent(f.data.entry.account));
  if(digestOf(receipt.entry)!==digestOf(f.data.entry))throw new Error('服务端赛前报名回执不符');
  return '已核对公共波次原始记录与服务端赛前报名。';
 }
 return '已比对公共波次原始记录；演示报名仅在本机执行。';
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.act)void action(b.dataset.act).catch(err=>{toast('操作失败 · '+err.message);$('proof-msg').textContent=err.message});
 if(b.dataset.practice!==undefined)practice(Number(b.dataset.practice));
 if(b.dataset.round){selected=Number(b.dataset.round);renderControls();renderRounds();renderMarket();persist()}
 if(b.dataset.chart){tab=b.dataset.chart;document.querySelectorAll('[data-chart]').forEach(x=>x.classList.toggle('on',x===b));renderMarket()}
});
$('file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{if(file.size>2e6)throw new Error('文件过大');const f=JSON.parse(await file.text());
  const anchor=sealed&&f.data?.rules===sealed.data.rules&&f.data?.wave===tape.wave&&digestOf(f.data.entry)===digestOf(entry)?sealed.digest:null;
  await verifyComboEvidence(f,anchor);const extra=await independent(f);$('proof-msg').textContent='✓ 文件复算通过 · '+extra+' '+f.digest;
 }catch(err){$('proof-msg').textContent='验证失败 · '+err.message}
 e.target.value='';
};
window.addEventListener('hashchange',route);
new ResizeObserver(()=>{renderMarket();drawDie($('die'),currentRound()?.face)}).observe($('arena'));
async function boot(){
 if(recording.frames.some(f=>f.beacon&&!verifyDrand(f)))throw new Error('内置录带信标校验失败');
 let saved;try{saved=JSON.parse(sessionStorage.getItem(BROWSER_KEY))}catch{}
 if(saved){roundPicks=saved.roundPicks??{};capital=capitalOK(saved.capital);archiveIndex=Number.isInteger(saved.archiveIndex)&&archives[saved.archiveIndex]?saved.archiveIndex:0;tape=archives[archiveIndex]}
 if(saved?.mode==='live'&&saved.tape?.start&&Array.isArray(saved.tape.frames)){role=saved.role;policy=saved.policy;await live(saved);return}
 if(saved?.mode==='archive'&&Number.isInteger(saved.count)&&saved.count>=0&&saved.count<=6){count=saved.count;selected=saved.selected;entry=saved.entry;role=saved.role;policy=saved.policy}
 refresh();route();
}
boot().catch(err=>{$('race-status').textContent='无法恢复比赛 · '+err.message;toast('重新进入默认回放');archive()});
