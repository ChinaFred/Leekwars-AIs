import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections, re
from agg import CAT, classify
data=pickle.load(open(sys.argv[1],'rb'))
model=sys.argv[2]
HELMET=21
stats=collections.Counter()
for f in data:
    by=collections.defaultdict(list)
    for t in f['turns']:
        if t['ours'] and t['model']==model: by[t['id']].append(t)
    for bid, ts in by.items():
        for i,t in enumerate(ts):
            la = next((l for l in t['logs'] if 'later aids' in l), '')
            m = re.search(r'T\+(\d) protect:helmet>#(\d+)', la)
            if not m or t['cast']: continue
            k=int(m.group(1))
            stats[('idle+later', k, 'helmet ready' if HELMET in t['ready'] else 'helmet cd')]+=1
            # tour k plus tard : casque lancé ?
            nxt = [u for u in ts if u['turn']==t['turn']+k]
            if not nxt: stats[('suite', k, 'bulbe mort/absent')]+=1; continue
            u=nxt[0]
            hel=[c for c in u['cast'] if c[0]==HELMET]
            if hel: stats[('suite', k, 'casque lancé (cible %s)'%('allié' if c[3]!=u['id'] else 'soi') if (c:=hel[0]) else '')]+=1
            elif u['cast']: stats[('suite', k, 'autre puce: '+','.join(CAT[str(c[0])]['name'] for c in u['cast']))]+=1
            else:
                la2 = next((l for l in u['logs'] if 'later aids' in l), '')
                stats[('suite', k, 'rien' + (' (encore later)' if 'protect:helmet' in la2 else ''))]+=1
for k,v in sorted(stats.items(), key=lambda x: str(x[0])): print(k,v)
