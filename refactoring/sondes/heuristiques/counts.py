import sys, re, json
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/etude/verif-heuristiques')
from loadlogs import *
from collections import Counter, defaultdict
pubs=publications(); order=[p['id'] for p in pubs]
rows=[]
for fid,folder,meta in fights():
    v=version_of(pubs,meta.get('account'),meta.get('date'))
    f=fight_data(folder); d=f.get('data',f)
    names={l['id']:l['name'] for l in d.get('leeks',[])}
    win=f.get('winner')
    for t in leek_turns(folder):
        t['fight']=fid; t['version']=v['id'] if v else None; t['name']=names.get(t['entity'],str(t['entity'])); t['hist']=hist(t)
        rows.append(t)
import pickle; pickle.dump(rows,open('rows.pkl','wb'))
print('tours',len(rows))
def has(t,pat): return any(pat in l for l in t['lines'])
def cnt(label,pred):
    sel=[t for t in rows if pred(t)]
    print(f"{label}: {len(sel)} tours, {len(set(t['fight'] for t in sel))} combats, par poireau {dict(Counter(t['name'] for t in sel))}")
    return sel
pa=cnt('approche passive (book search skipped)',lambda t:has(t,'book search skipped'))
cnt('passive approach unavailable',lambda t:has(t,'passive approach unavailable'))
cnt('salutation',lambda t:has(t,'[Speech] Greeting'))
cnt('ChestTrap',lambda t:has(t,'[ChestTrap]'))
cnt('ChestTrap moved away',lambda t:has(t,'moved away'))
cnt('[Chest] listés',lambda t:has(t,'[Chest]'))
cnt('summons not targeted',lambda t:has(t,'summons not targeted'))
cnt('team focus',lambda t:has(t,'[Book] team focus'))
cnt('enemies bound',lambda t:has(t,'enemies bound'))
cnt('duel actif',lambda t:any('duel +' in l and l.startswith('[Book] profile') for l in t['lines']))
cnt('does nothing this turn',lambda t:has(t,'best sequence does nothing this turn'))
cnt('plan found',lambda t:any(l.startswith('[Book] planning ops') and 'plan found' in l for l in t['lines']))
cnt('plan none',lambda t:any(l.startswith('[Book] planning ops') and 'plan none' in l for l in t['lines']))
cnt('plan passive approach',lambda t:any(l.startswith('[Book] planning ops') and 'passive approach' in l for l in t['lines']))
cnt('leader plan',lambda t:any(l.startswith('[Book] planning ops') and 'leader plan' in l for l in t['lines']))
# versions recentes
recent=set(order[-20:])
print('--- par version, approche passive / tours')
tv=Counter(t['version'] for t in rows); pv=Counter(t['version'] for t in pa)
for vid in order:
    if tv.get(vid): print(' ',vid,pv.get(vid,0),'/',tv[vid])
