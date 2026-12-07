import sys, pickle, collections, re
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
from bsplit2 import label
OBJ=re.compile(r'^\[Team\] objective #(\d+): (\w+)(?::(\w+))? #(\d+) value ([\d.]+)')
data=pickle.load(open(sys.argv[1],'rb'))
c=collections.defaultdict(collections.Counter)
for f in data:
    ents=f['ents']
    for t in f['turns']:
        if not t['ours'] or t['ready'] is None: continue
        g=('test' if f['test'] else 'classé', t['model'])
        obj=[m for x in t['logs'] for m in [OBJ.match(x)] if m and int(m.group(1))==t['id']]
        if not obj: c[g]['no_objective_line']+=1; continue
        m=obj[0]; kind=m.group(2); tgt=int(m.group(4))
        casts=t['cast']
        done = any(ch[3]==tgt for ch in casts)
        lab,tags=label(t)
        key=kind+(':inv' if kind=='attack' and ents.get(tgt,{}).get('summon') else '')
        c[g][key]+=1
        if done: c[g][key+'_fait']+=1
        elif casts: c[g][key+'_autre_action']+=1
        else: c[g][key+'_inactif']+=1
for g in sorted(c):
    print(g, dict(sorted(c[g].items())))
