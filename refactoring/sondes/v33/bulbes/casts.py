import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections
from agg import CAT
data=pickle.load(open(sys.argv[1],'rb'))
st=collections.defaultdict(collections.Counter)
for f in data:
    for t in f['turns']:
        g=('test' if f['test'] else 'classé','nous' if t['ours'] else 'ennemi',t['model'])
        for c in t['cast']:
            nm=CAT[str(c[0])]['name'] if c[0] is not None else '?'
            tg=c[4]
            who='vide' if tg is None else (('soi' if c[3]==t['id'] else ('allié-bulbe' if tg[1] else 'allié-poireau')) if tg[0] else ('ennemi-bulbe' if tg[1] else 'ennemi-poireau'))
            st[g][nm+'>'+who]+=1
for g in sorted(st):
    print(g, dict(st[g].most_common()))
