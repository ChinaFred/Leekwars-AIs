import sys; sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
import pickle, collections, sys
from classify import label
data=pickle.load(open('../recon.pkl','rb'))
C=collections.defaultdict(collections.Counter)
for f in data:
    if f['test']: continue
    for t in f['turns']:
        if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
        lab,_=label(t)
        if not lab.startswith('a:hors'): continue
        g=(int(f['ver']), t['model'], lab)
        c=C[g]; c['n']+=1
        d0=t['d_any']; d1=t['d_any_end']; br=t['best_reach_any']
        c['mp_dispo']+=t['MP']; c['mp_used']+=t['mp_used']
        if d1 is None or d0 is None: continue
        if d1 < d0: c['rapproché']+=1
        elif d1 == d0: c['même distance']+=1
        else: c['éloigné']+=1
        if d1 - br <= 0: c['au plus près possible']+=1
        c['écart au plus près (cases)']+=d1-br
        c['dist début']+=d0
for g in sorted(C):
    c=C[g]; n=c['n']
    print(g, 'n',n, 'PM %d/%d'%(c['mp_used'],c['mp_dispo']), 'rapproché',c['rapproché'],'même',c['même distance'],'éloigné',c['éloigné'],'au plus près',c['au plus près possible'], 'écart moyen %.1f'%(c['écart au plus près (cases)']/n), 'dist début moy %.1f'%(c['dist début']/n))
