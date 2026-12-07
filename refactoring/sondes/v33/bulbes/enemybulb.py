import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections
from bsplit2 import label
from agg import CAT
data=pickle.load(open(sys.argv[1],'rb'))
st=collections.Counter(); ex=[]
for f in data:
    ents=f['ents']; ourteam=f['ourteam']
    for t in f['turns']:
        if not t['ours'] or t['ready'] is None or t['cast']: continue
        lab,tags=label(t)
        if 'dmg_bulbe' not in tags: continue
        g=('test' if f['test'] else 'classé', t['model'])
        opts=[o for o in t['opts'] if o[0]=='damage' and o[3] and o[4]>=5]
        tg=set(o[2] for o in opts)
        # cette invocation ennemie a-t-elle déjà blessé une de nos entités ? notre poireau ?
        before=[e for e in f['dmg'] if e[0]<t['start'] and e[1] in tg and e[2]==101 and ents.get(e[3],{}).get('team')==ourteam]
        hit_owner=any(ents[e[3]]['summon']==False for e in before)
        after=[e for e in f['dmg'] if e[0]>t['start'] and e[1] in tg and e[2]==101 and ents.get(e[3],{}).get('team')==ourteam]
        st[(g,'tours')]+=1
        st[(g,'déjà blessé nos entités' if before else 'jamais blessé avant')]+=1
        st[(g,'dont notre poireau' if hit_owner else 'pas notre poireau')]+=1
        st[(g,'blesse ensuite nos entités' if after else 'ne blesse pas ensuite')]+=1
        st[(g,'dégâts ensuite (somme)')]+=sum(e[4] for e in after)
        best=max(o[4] for o in opts)
        st[(g,'meilleur coup estimé (somme)')]+=best
        names=set(ents[i]['name'] for i in tg)
        for n in names: st[(g,'cible '+n)]+=1
        ex.append((f['fid'],t['turn'],t['id'],t['model'],sorted(names),round(best)))
for k,v in sorted(st.items()): print(k, round(v))
print(ex[:12])
