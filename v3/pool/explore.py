import csv,gzip,statistics,collections
from pathlib import Path
root=Path(__file__).parent
rows=[]
with gzip.open(root/'rounds.csv.gz','rt') as f:
 for x in csv.DictReader(f):
  if x['oracleCalled'].lower()!='true' or float(x['rewardBaseCalAmount'])<=0: continue
  lock=float(x['lockPrice']);close=float(x['closePrice'])
  if close==lock:continue
  x['_out']='bull' if close>lock else 'bear'
  x['_bull']=float(x['bullAmount']);x['_bear']=float(x['bearAmount']);x['_reward']=float(x['rewardAmount'])
  rows.append(x)
def run(name,choose,stake=.5):
 cash=40; equity=[]; wins=0
 for i,x in enumerate(rows):
  side=choose(i,x);pool=x['_bull'] if side=='bull' else x['_bear']
  if pool<=0 or cash<stake: equity.append(cash);continue
  cash-=stake
  if side==x['_out']: cash+=stake*x['_reward']/pool;wins+=1
  equity.append(cash)
 return name,round(cash-40,4),wins,len(rows)
strategies=[
 ('always-bull',lambda i,x:'bull'),
 ('always-bear',lambda i,x:'bear'),
 ('minority',lambda i,x:'bull' if x['_bull']<x['_bear'] else 'bear'),
 ('majority',lambda i,x:'bull' if x['_bull']>=x['_bear'] else 'bear'),
 ('reverse-last',lambda i,x:'bull' if i==0 or rows[i-1]['_out']=='bear' else 'bear'),
 ('follow-last',lambda i,x:'bull' if i>0 and rows[i-1]['_out']=='bull' else 'bear')]
for s in strategies:print(run(*s))

