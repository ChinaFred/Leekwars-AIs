import pickle, re, json
from collections import Counter, defaultdict
W=pickle.load(open('walk.pkl','rb'))
pubs=json.load(open('/home/user/Leekwars-AIs/LWGarden/Data/publications.json')); order=[p['id'] for p in pubs]
win=set(order[order.index('51a215f'):order.index('2f97ffa')+1])
CD={'protein':3,'motivation':6,'leather_boots':5}; COST={'protein':3,'motivation':4,'leather_boots':3}; EFF={'protein':(38,3),'motivation':(32,8),'leather_boots':(31,7)}
def plan_kind(t):
    for l in t['log']['lines']:
        if l.startswith('[Book] planning ops'):
            return 'found' if 'plan found' in l else 'none' if 'plan none' in l else 'passive' if 'passive approach' in l else 'leader'
    return '?'
byf=defaultdict(list)
for t in W:
    if t['name']=='Kassbi' and t['log'] and t['log']['hist'] and t['fight']!=55084887: byf[t['fight']].append(t)
def run(sel,label):
    tot=Counter(); fl={}
    chipnone=Counter()
    for f,ts in byf.items():
        if not sel(ts[0]): continue
        tot['fights']+=1
        ts.sort(key=lambda t:t['turn']); last={}
        for t in ts:
            h=t['log']['hist']; left=h['tp']-h['tp_used']; low=t['life0']<0.5*t['maxlife']; kind=plan_kind(t)
            act={e['eff'] for e in (t['eff0'] or [])}
            ready=[c for c in ('protein','motivation') if (last.get(c) is None or t['turn']-last[c]>=CD[c]) and c not in t['chips'] and not (act & set(EFF[c]))]
            payable=[c for c in ready if COST[c]<=left]
            if low:
                tot['low_turns']+=1; tot['low_tp_left']+=left; tot['low:'+kind]+=1
                if payable:
                    tot['low_payable']+=1; tot['low_payable_tp']+=left; fl[f]=t['winner']
                    tot['low_payable:'+kind]+=1
                    if left>=3 and h['dealt']>0: tot['low_payable_shooting']+=1; tot['low_payable_shooting_tp']+=left
                if kind=='none':
                    for c in t['chips']:
                        chipnone[c]+=1
            else:
                tot['high_turns']+=1; tot['high:'+kind]+=1
            for c in t['chips']:
                if c in CD: last[c]=t['turn']
    print(label,dict(sorted(tot.items())))
    print('   combats avec boost payable sous 50 %:',len(fl),'issues',Counter(fl.values()))
    print('   puces lancées par le repli sous 50 % (tours none):',dict(chipnone))
run(lambda t:t['version'] in win,'fenetre 51a215f..2f97ffa')
run(lambda t:True,'toute l archive')
