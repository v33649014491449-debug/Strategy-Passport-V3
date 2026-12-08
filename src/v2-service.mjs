import {capitalOK,loadComboBars} from './combo-strategies.mjs';
import {collectFrame} from './v2-feed.mjs';
import {ROUND_MS,ROUNDS} from './combo-engine.mjs';
import {bookOK} from './v2-engine.mjs';
import {checkComboEntry,verifyComboHolder} from './combo-holder.mjs';
const step=ROUND_MS;
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export const newStart=(now)=>Math.ceil((now+24000)/step)*step;
export const liveId=start=>'BTC-'+start;

async function capture(index,at){
 const history=[];let active=true;
 async function sample(){
  const requestAt=Date.now();
  const res=await fetch('https://data-api.binance.vision/api/v3/depth?symbol=BTCUSDT&limit=5',{signal:AbortSignal.timeout(3200),cache:'no-store'});
  if(!res.ok)throw new Error('行情源 HTTP '+res.status);
  const data=await res.json();
  const book={t:Date.now(),requestAt,id:data.lastUpdateId,bids:data.bids.map(l=>l.map(Number)),asks:data.asks.map(l=>l.map(Number))};
  if(bookOK(book)&&book.id>=(history.at(-1)?.id??0))history.push(book);
 }
 const sampling=(async()=>{while(active){try{await sample()}catch{}if(active)await pause(160)}})();
 function getBook({atOrBefore,atOrAfter}={}){
  if(atOrBefore!=null)return history.findLast(x=>x.t<=atOrBefore);
  if(atOrAfter!=null)return history.find(x=>x.requestAt>=atOrAfter);
  return history.at(-1);
 }
 try{const [frame,bars]=await Promise.all([collectFrame({index,at,getBook}),loadComboBars(at).catch(()=>null)]);return {...frame,bars}}
 finally{active=false;await sampling}
}
const noFrame=(index,at,skip)=>({index,at,skip,beacon:null,book:null,execution:null});
export async function serveAPI(request,db){
 const u=new URL(request.url),now=Date.now();
 if(u.pathname==='/api/lobby')return json({start:newStart(now),serverTime:now,mode:'shared'});
 if(u.pathname==='/api/register'){
  if(request.method!=='POST')return json({error:'POST required'},405);
  let input;
  try{
   const raw=await request.text();if(raw.length>2500)throw new Error('报名数据过长');
   input=JSON.parse(raw);
   if(!Number.isSafeInteger(input.start)||input.start%step||input.start<=now||input.start>now+60000)throw new Error('RegistrationClosed');
   capitalOK(input.capital);
   checkComboEntry(input,input.start,liveId(input.start));
  }catch(e){return json({error:e.message},400)}
  let proof;
  try{proof=await verifyComboHolder(input.account)}catch(e){return json({error:e.message},e.message==='AgentIdRequired'?403:503)}
  const time=Date.now();
  if(time>=input.start||proof.blockTime>=input.start||time-proof.blockTime>120000)return json({error:'报名已截止或 BSC 数据过期'},409);
  const entry={type:input.type,account:input.account.toLowerCase(),start:input.start,wave:input.wave,rules:input.rules,registry:input.registry,policy:input.policy,capital:input.capital,signature:input.signature,...proof,time};
  const receipt=await db.prepare('INSERT OR IGNORE INTO wave_entries(start,account,data) VALUES(?,?,?)').bind(entry.start,entry.account,JSON.stringify(entry)).run();
  const row=await db.prepare('SELECT data FROM wave_entries WHERE start=? AND account=?').bind(entry.start,entry.account).all();
  const recorded=JSON.parse(row.results[0].data);
  if(!receipt.meta.changes&&(recorded.policy!==entry.policy||recorded.capital!==entry.capital))return json({error:'AlreadyRegistered'},409);
  return json({entry:recorded});
 }
 if(!['/api/wave','/api/capture','/api/entry'].includes(u.pathname))return json({error:'unknown route'},404);
 const start=Number(u.searchParams.get('start'));
 if(!Number.isSafeInteger(start)||start%step!==0||start>now+60000||start<now-7*86400000)return json({error:'无效波次'},400);
 if(u.pathname==='/api/entry'){
  const account=(u.searchParams.get('account')||'').toLowerCase();
  if(!/^0x[0-9a-f]{40}$/.test(account))return json({error:'无效地址'},400);
  const rows=await db.prepare('SELECT data FROM wave_entries WHERE start=? AND account=?').bind(start,account).all();
  return json({entry:rows.results.length?JSON.parse(rows.results[0].data):null});
 }
 if(u.pathname==='/api/capture'){
  if(request.method!=='POST')return json({error:'POST required'},405);
  const index=Number(u.searchParams.get('index'));
  if(!Number.isInteger(index)||index<1||index>ROUNDS)return json({error:'无效轮次'},400);
  const at=start+(index-1)*step;
  if(now<at-7500||now>at-100)return json({accepted:false});
  const inserted=await db.prepare('INSERT OR IGNORE INTO wave_frames (start, idx, data) VALUES (?, ?, NULL)').bind(start,index).run();
  if(!inserted.meta.changes)return json({accepted:false});
  let frame;
  try{frame=await capture(index,at)}catch{frame=noFrame(index,at,'collector-unavailable')}
  await db.prepare("UPDATE wave_frames SET data=? WHERE start=? AND idx=? AND data IS NULL AND (unixepoch('subsec')*1000) < ?").bind(JSON.stringify(frame),start,index,at+24000).run();
  return json({accepted:true});
 }
 const {results}=await db.prepare('SELECT idx,data FROM wave_frames WHERE start=? ORDER BY idx').bind(start).all();
 const frames=[];
 for(let i=1;i<=ROUNDS;i++){
  const row=results.find(x=>x.idx===i),at=start+(i-1)*step;
  if(row?.data)frames.push(JSON.parse(row.data));
  else if(now>at+24000){
   const expired=JSON.stringify(noFrame(i,at,'collector-unavailable'));
   await db.prepare('INSERT INTO wave_frames(start,idx,data) VALUES(?,?,?) ON CONFLICT(start,idx) DO UPDATE SET data=excluded.data WHERE wave_frames.data IS NULL').bind(start,i,expired).run();
   const done=await db.prepare('SELECT data FROM wave_frames WHERE start=? AND idx=?').bind(start,i).all();
   frames.push(JSON.parse(done.results[0].data));
  }
  else break;
 }
 return json({wave:liveId(start),start,source:'binance-depth5-server',frames,serverTime:Date.now()});
}

