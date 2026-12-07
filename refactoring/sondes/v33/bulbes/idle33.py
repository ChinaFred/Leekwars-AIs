import sys, pickle, collections, re
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
from bsplit2 import label
OBJ=re.compile(r'^\[Team\] objective #(\d+): (.*)$')
CH=re.compile(r'^\[Book\] chosen: (.*)$')
data=pickle.load(open(sys.argv[1],'rb'))
c=collections.Counter(); ex=[]
for f in data:
    if not f['test']: continue
    ents=f['ents']
    for t in f['turns']:
        if not t['ours'] or t['ready'] is None: continue
        lab,tags=label(t)
        if lab=='joué' or 'dmg_bulbe' not in tags: continue
        obj=[m.group(2) for x in t['logs'] for m in [OBJ.match(x)] if m and int(m.group(1))==t['id']]
        ch=[m.group(1) for x in t['logs'] for m in [CH.match(x)] if m]
        o=obj[0] if obj else 'none'
        tgt=re.search(r'attack #(\d+)',o)
        best=max((op for op in t['opts'] if op[0]=='damage' and op[3] and op[4]>=5), key=lambda op: op[4])
        kind = 'pas d\'objectif' if o=='none' else ('attaque invocation' if tgt and ents.get(int(tgt.group(1)),{}).get('summon') else ('attaque poireau' if tgt else o.split(' ')[0].split(':')[0]))
        same = tgt and int(tgt.group(1))==best[2]
        c[(kind, 'même cible que le tir possible' if same else 'autre')]+=1
        ex.append((f['fid'],t['turn'],t['id'],t['model'],o,'tir possible sur #%d %s %.0f (%d pas)'%(best[2],ents[best[2]]['name'],best[4],best[5]), ch[-1][:110] if ch else ''))
for k,v in c.most_common(): print(k,v)
for e in ex[:25]: print(e)
