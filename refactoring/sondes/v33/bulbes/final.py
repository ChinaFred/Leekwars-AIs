import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
from view import *
import collections
excl=set(sys.argv[1].split(',')) if len(sys.argv)>1 and sys.argv[1] else set()
bysplit = len(sys.argv)>2
st=collections.defaultdict(collections.Counter); nf=collections.defaultdict(set)
for f in data:
    if f['fid'] in excl: continue
    for t in f['turns']:
        if t['ready'] is None: continue
        side='nous' if t['ours'] else 'robots'
        if not f['test'] and side=='robots': continue
        g=('test'+(' v'+f['ver'] if bysplit else '') if f['test'] else 'classé v'+f['ver'], side, t['model'])
        lab,tags=label(t)
        s=st[g]; s['n']+=1; nf[g].add(f['fid'])
        if lab=='joué': s['joué']+=1; continue
        s['inactif']+=1; s[lab[:2]]+=1
        if 'dmg_bulbe' in tags: s['+bulbe ennemi touchable']+=1
        if 'bouclier_allie' in tags: s['+casque poireau possible']+=1
        v=R.get((f['fid'],t['start']))
        if v is not None and t['ours']:
            reason,un,fs,excl_=book_view(v)
            s['livre: '+reason]+=1
for g in sorted(st):
    s=st[g]; n=s['n']
    pct=lambda k: '%d (%.0f %%)'%(s[k],100*s[k]/n)
    print(g,'combats',len(nf[g]),'tours',n,'| inactifs',pct('inactif'),'| A',pct('A '),'B1',pct('B1'),'B2',pct('B2'),'B3',pct('B3'),'C',pct('C '),'| bulbe ennemi touchable',s['+bulbe ennemi touchable'],'casque poireau possible',s['+casque poireau possible'])
    lv={k[7:]:v for k,v in s.items() if k.startswith('livre')}
    if lv: print('    livre rejoué (tours inactifs):', lv)
