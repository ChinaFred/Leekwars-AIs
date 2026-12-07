import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections, statistics
from agg import classify
def label(t):
    cl,tags=classify(t)
    if cl=='joué': return 'joué', tags
    if cl.startswith('A'): return 'A rien de prêt', tags
    diag=t.get('diag',{})
    best = max((v[0] for v in diag.values()), key=lambda x: {'hit':2,'los':1,'range':0}[x], default=None)
    if 'dmg_poireau' in tags or 'soin' in tags or 'boost' in tags: return 'C utile possible', tags
    if best=='hit': return 'B3 à portée et en vue, absorbé', tags
    if best=='los': return 'B2 à portée, hors de vue', tags
    return 'B1 hors de portée', tags
if __name__ == '__main__':
    data=pickle.load(open(sys.argv[1],'rb'))
    side = sys.argv[2]
    excl = set(sys.argv[3].split(',')) if len(sys.argv)>3 and sys.argv[3] else set()
    st=collections.defaultdict(collections.Counter); per=collections.defaultdict(list); nf=collections.defaultdict(set)
    for f in data:
        if f['fid'] in excl: continue
        pf=collections.defaultdict(collections.Counter)
        for t in f['turns']:
            if (side=='nous') != t['ours'] or t['ready'] is None: continue
            g=('test' if f['test'] else 'classé', t['model'])
            lab,tags=label(t)
            st[g][lab]+=1; st[g]['_n']+=1; nf[g].add(f['fid'])
            if lab!='joué':
                if 'dmg_bulbe' in tags: st[g]['  +bulbe ennemi touchable']+=1
                if 'bouclier_allie' in tags: st[g]['  +casque sur poireau allié possible']+=1
                elif 'bouclier_soi' in tags: st[g]['  +casque sur soi seul possible']+=1
            pf[g]['n']+=1; pf[g]['idle']+= lab!='joué'
        for g,c in pf.items(): per[g].append(c['idle']/c['n'])
    for g in sorted(st):
        n=st[g]['_n']; print(g, 'tours', n, 'combats', len(nf[g]), 'inactif médian par combat %.0f %%'%(100*statistics.median(per[g])))
        for k in sorted(st[g]):
            if k=='_n': continue
            print('   %-45s %4d %4.0f %%'%(k, st[g][k], 100*st[g][k]/n))
