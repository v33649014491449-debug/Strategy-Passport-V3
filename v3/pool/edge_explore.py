import csv,gzip,statistics,collections
from pathlib import Path
root=Path(__file__).parent
rows=[]
with gzip.open(root/'rounds.csv.gz','rt') as f:
 for x in csv.DictReader(f):
  if x['oracleCalled'].lower()!='true': continue
  lock=float(x['lockPrice']);close=float(x['closePrice']);bull=float(x['bullAmount']);bear=float(x['bearAmount']);reward=float(x['rewardAmount'])
  if close==lock:continue
  side='bull' if bull<bear else 'bear';pool=bull if side=='bull' else bear
  if pool<=0:continue
  x['_out']='bull' if close>lock else 'bear';x['_side']=side;x['_ratio']=reward/pool;x['_ts']=int(x['lockTimestamp']);rows.append(x)
def run(start,end,min_ratio=1.8,gas=.01,stake=.5):
 cash=40;wins=trades=0;gross=fees=gas_total=0;points=[]
 for x in rows:
  if not start<=x['_ts']<end:continue
  ratio=x['_ratio']
  if ratio<min_ratio:points.append((x['_ts'],cash,'skip'));continue
  if cash<stake+gas:points.append((x['_ts'],cash,'blocked'));continue
  cash-=stake+gas;gas_total+=gas;trades+=1
  if x['_side']==x['_out']:
   payout=stake*ratio;cash+=payout;gross+=payout-stake;wins+=1
  else:gross-=stake
  points.append((x['_ts'],cash,'win' if x['_side']==x['_out'] else 'loss'))
 return dict(net=cash-40,cash=cash,trades=trades,wins=wins,winRate=wins/trades if trades else None,gross=gross,gas=gas_total,points=points)
periods=[('2021-08-26',1629936000,1638316800),('2021-12-01',1638316800,1646092800),('2022-H1',1640995200,1656633600),('2022-H2',1656633600,1672531200),('full',0,9999999999),('last30',1670198400,1672531200),('last7',1671926400,1672531200)]
for ratio in [1.5,1.8,2,2.2,2.5,3,4]:
 print('ratio',ratio)
 for label,start,end in periods:
  a=run(start,end,ratio,.01,.5);print(label,round(a['net'],2),a['trades'],round(a['winRate']*100,1) if a['winRate'] else None)

