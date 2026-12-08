import csv,gzip,hashlib,json,math,random
from collections import defaultdict
from datetime import datetime,timezone
from pathlib import Path
ROOT=Path(__file__).parent
STAKE=.5; GAS=.01; MIN_PAYOUT=2.2; CAPITAL=40
rows=[]
with gzip.open(ROOT/'rounds.csv.gz','rt') as f:
 for x in csv.DictReader(f):
  if x['oracleCalled'].lower()!='true':continue
  lock=float(x['lockPrice']);close=float(x['closePrice']);bull=float(x['bullAmount']);bear=float(x['bearAmount']);reward=float(x['rewardAmount'])
  if close<=lock or bull<=0 or bear<=0: outcome='bear'
  else: outcome='bull'
  side='bull' if bull<bear else 'bear';pool=bull if side=='bull' else bear; ratio=reward/pool
  ts=int(x['lockTimestamp']);rows.append(dict(epoch=int(x['epoch']),ts=ts,day=datetime.fromtimestamp(ts,timezone.utc).date().isoformat(),side=side,outcome=outcome,ratio=ratio,bull=bull,bear=bear))
rows.sort(key=lambda x:(x['ts'],x['epoch']))
def fair(i):
 return 'bull' if int(hashlib.sha256(f'passport-fair-1|{rows[i]["epoch"]}'.encode()).hexdigest()[:8],16)%2 else 'bear'
def run(start,end,rule='minority'):
 cash=CAPITAL; peak=cash;dd=0; trades=wins=0;gross=gas=0;points=[];ledger=[];days=defaultdict(lambda:dict(nav=cash,trades=0,net=0,wins=0))
 for i,x in enumerate(rows):
  if not start<=x['ts']<end:continue
  side=x['side'] if rule=='minority' else fair(i)
  eligible=x['ratio']>=MIN_PAYOUT if rule=='minority' else True
  if eligible and cash>=STAKE+GAS:
   before=cash;cash-=STAKE+GAS;gas+=GAS;trades+=1
   if side==x['outcome']:
    payout=STAKE*x['ratio'];cash+=payout;gross+=payout-STAKE;wins+=1;action='赢'
   else:gross-=STAKE;action='输'
   ledger.append(dict(epoch=x['epoch'],time=datetime.fromtimestamp(x['ts'],timezone.utc).isoformat(),side=side,outcome=x['outcome'],ratio=round(x['ratio'],6),stake=STAKE,gas=GAS,net=round(cash-before,8),action=action,reason='押入池资金较少的一侧且返奖倍数达到 2.2' if rule=='minority' else '固定种子公平基线'))
  peak=max(peak,cash);dd=max(dd,(peak-cash)/peak)
  day=days[x['day']];day.update(nav=cash);day['trades']+=int(eligible and cash>=0);day['net']=cash-CAPITAL;day['wins']+=int(eligible and ledger and ledger[-1]['epoch']==x['epoch'] and ledger[-1]['action']=='赢')
  points.append(dict(t=x['ts']*1000,nav=round(cash,8),hold=None,action=action if eligible else '跳过',reason='返奖倍数不足，保留现金' if rule=='minority' and not eligible else ('押入池资金较少的一侧' if rule=='minority' else '固定种子公平基线'),fees=0,income=round(gross,8),basis=None,slip=round(gas,8),roundTrips=trades))
 for day,v in days.items():v['date']=day
 return dict(start=datetime.fromtimestamp(start,timezone.utc).date().isoformat(),end=datetime.fromtimestamp(end-1,timezone.utc).date().isoformat(),capital=CAPITAL,net=round(cash,8),netProfit=round(cash-CAPITAL,8),fees=0,slip=round(gas,8),funding=round(gross,8),basis=None,roundTrips=trades,wins=wins,winRate=round(wins/trades,6) if trades else None,drawdown=round(dd*100,6),hold=None,points=points,ledger=ledger,daily=list(days.values()),rule=rule,minPayout=MIN_PAYOUT,stake=STAKE,gasPerRound=GAS)
def sec(s):return int(datetime.strptime(s,'%Y-%m-%d').replace(tzinfo=timezone.utc).timestamp())
periods=[('最近完整月（2023-01）',sec('2023-01-01'),sec('2023-02-01')),('最近30日',sec('2023-01-07'),sec('2023-02-06')),('最近7日',sec('2023-01-30'),sec('2023-02-06')),('2022下半年',sec('2022-07-01'),sec('2023-01-01')),('全样本',rows[0]['ts'],rows[-1]['ts']+1)]
out={'schemaVersion':'3.0','strategy':{'id':'pool-minority-2.2','name':'少数池返奖门槛','venue':'PancakeSwap Prediction V2 on BNB Chain','dataStart':datetime.fromtimestamp(rows[0]['ts'],timezone.utc).isoformat(),'dataEnd':datetime.fromtimestamp(rows[-1]['ts'],timezone.utc).isoformat(),'rule':'锁定前选择当前资金池较少的一侧，返奖倍数低于 2.2 则跳过，每次下注 0.50 U，每局预留 0.01 U gas 与 claim 成本，余额不足停止。','source':'source-rounds-README.md / public rounds() export','limitations':['这是真实 BNB 预测池历史，不是 Monad 主网数据。','返奖数据已包含合约分配费用，0.01 U 是保守的 gas 与领取成本假设，不是交易回执逐局复原。','策略使用锁定前的两侧金额，未使用收盘结果或未来赔率。']},'periods':[]}
for label,a,b in periods:
 s=run(a,b,'minority');f=run(a,b,'fair');s['fair']=dict(net=f['net'],netProfit=f['netProfit'],roundTrips=f['roundTrips'],wins=f['wins']);s['label']=label;out['periods'].append(s)
print([(p['label'],p['net'],p['roundTrips'],p['wins'],p['fair']['net']) for p in out['periods']])
(ROOT/'report.json').write_text(json.dumps(out,ensure_ascii=False),encoding='utf8')
