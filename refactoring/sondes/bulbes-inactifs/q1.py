"""Q1 : l'ordre (objectif du bulbe) vise-t-il une cible non touchable ce tour alors qu'une autre l'est ?"""
import pickle, re, collections, sys
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label, DMG_CHIPS
OBJ=re.compile(r'^\[Team\] objective #(\d+): (\w+)(?::(\w+))? #(\d+) value ([\d.]+)')
data=pickle.load(open('../recon.pkl','rb'))
C=collections.defaultdict(collections.Counter); EX=collections.defaultdict(list)
for f in data:
    ctx='test' if f['test'] else 'classé'
    for t in f['turns']:
        if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
        g=(int(f['ver']),ctx,t['model'])
        obj=[m for l in t['logs'] for m in [OBJ.match(l)] if m and int(m.group(1))==t['id']]
        touch={s[1] for s in t.get('shots',[]) if s[3]>=5}
        shot=any(c[0] in DMG_CHIPS for c in t['cast'])
        c=C[g]; c['n']+=1
        if not obj:
            k='aucun ordre' if any('objective #%d: none'%t['id'] in l for l in t['logs']) else 'pas de ligne'
            c[k]+=1; continue
        m=obj[0]; kind=m.group(2); tgt=int(m.group(4))
        if kind!='attack': c['ordre '+kind]+=1; continue
        if tgt in touch: k='attaque cible touchable'
        elif touch: k='attaque cible NON touchable, autre touchable'
        else: k='attaque, rien de touchable'
        c[k]+=1
        c[k+(' -> tir' if shot else ' -> pas de tir')]+=1
        if k.startswith('attaque cible NON') : EX[g].append((f['fid'],t['turn'],t['id'],tgt,sorted(touch),'tir' if shot else 'inactif' if not t['cast'] else 'autre'))
for g in sorted(C):
    c=C[g]; print(g, dict(sorted(c.items())))
    if EX[g]: print('   ex', EX[g][:12])
