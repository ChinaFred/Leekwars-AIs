import sys, pickle, collections, re
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
from bsplit2 import label
OBJ=re.compile(r'^\[Team\] objective #(\d+): (.*)$')
data=pickle.load(open(sys.argv[1],'rb'))
c=collections.Counter(); est=collections.Counter(); fights=collections.defaultdict(set); hitlater=collections.Counter(); lethal=collections.Counter()
for f in data:
    ents=f['ents']; ot=f['ourteam']
    g='test' if f['test'] else 'classé'
    for t in f['turns']:
        if not t['ours'] or t['ready'] is None: continue
        lab,tags=label(t)
        if lab=='joué' or 'dmg_bulbe' not in tags: continue
        obj=[m.group(2) for x in t['logs'] for m in [OBJ.match(x)] if m and int(m.group(1))==t['id']]
        o=obj[0] if obj else 'none'
        tgt=re.search(r'attack #(\d+)',o)
        opts=[op for op in t['opts'] if op[0]=='damage' and op[3] and op[4]>=5]
        best=max(opts, key=lambda op: op[4])
        same = tgt and any(int(tgt.group(1))==op[2] for op in opts)
        kind = 'aucun' if o=='none' else ('invocation' if tgt and ents.get(int(tgt.group(1)),{}).get('summon') else ('poireau' if tgt else o.split(' ')[0].split(':')[0]))
        key=(g, kind, 'ordonnée=touchable' if same else 'ordre ailleurs')
        c[key]+=1; est[key]+=best[4]; fights[key].add(f['fid'])
        # did the touchable invocation(s) hit our camp in the 2 next rounds?
        tg=set(op[2] for op in opts)
        later=[e for e in f['dmg'] if e[0]>t['start'] and e[1] in tg and e[2]==101 and ents.get(e[3],{}).get('team')==ot]
        if later: hitlater[key]+=1
        if any('lethal' in x for x in t['logs'] if x.startswith('[Book] chosen')): lethal[key]+=1
for k in sorted(c): print(k, 'tours', c[k], 'combats', len(fights[k]), 'meilleur tir estimé (somme)', round(est[k]), 'invocation touchable qui frappe notre camp ensuite', hitlater[k], 'chosen lethal', lethal[k])
