import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections
from agg import classify
data=pickle.load(open(sys.argv[1],'rb'))
side = sys.argv[2] if len(sys.argv)>2 else 'nous'
st=collections.defaultdict(collections.Counter)
for f in data:
    for t in f['turns']:
        if (side=='nous') != t['ours']: continue
        if t['ready'] is None: continue
        g=('test' if f['test'] else 'classé', t['model'])
        cl,tags=classify(t)
        st[g]['_n']+=1
        if cl=='joué': st[g]['0 joué']+=1; continue
        if cl.startswith('A'): st[g]['1 A rien de prêt']+=1; continue
        diag=t.get('diag',{})
        best = max((v[0] for v in diag.values()), key=lambda x: {'hit':2,'los':1,'range':0}[x], default=None)
        if 'dmg_poireau' in tags or 'soin' in tags or 'boost' in tags:
            lab='4 C utile possible : ' + '+'.join(sorted(x for x in tags if x in ('dmg_poireau','soin','boost')))
        elif best=='hit': lab='2c B poireau à portée et en vue, dégâts absorbés (boucliers)'
        elif best=='los': lab='2b B poireau à portée, hors de vue'
        else: lab='2a B poireau hors de portée'
        extra=[]
        if 'dmg_bulbe' in tags: extra.append('bulbe ennemi touchable')
        if 'bouclier_allie' in tags: extra.append('casque poireau allié menacé')
        if 'bouclier_soi' in tags: extra.append('casque soi')
        st[g][lab]+=1
        for e in extra: st[g]['   dont '+e]+=1
for g in sorted(st):
    n=st[g]['_n']; print(g, 'tours', n)
    for k in sorted(st[g]):
        if k=='_n': continue
        print('   %-62s %4d %4.0f %%'%(k, st[g][k], 100*st[g][k]/n))
