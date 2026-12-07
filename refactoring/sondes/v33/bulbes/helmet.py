import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections, re, statistics
from agg import CAT, classify
data=pickle.load(open(sys.argv[1],'rb'))
model=sys.argv[2]; SH=float(sys.argv[3]) if len(sys.argv)>3 else 28
HELMET=21
out=collections.defaultdict(list)
for f in data:
    ents=f['ents']; ourteam=f['ourteam']
    starts=f['starts']
    for t in f['turns']:
        if not t['ours'] or t['model']!=model: continue
        grp='test' if f['test'] else 'classé'
        # fenêtre : de la fin de ce tour au début du tour du même bulbe 2 tours plus tard (ou fin)
        later=[s for s in starts if s[1]==t['id'] and s[0]>t['start']]
        end = later[1][0] if len(later)>=2 else 10**9
        def absorbed(target):
            hits=[e for e in f['dmg'] if t['end']<e[0]<end and e[3]==target and e[2]==101 and e[1] in ents and ents[e[1]]['team']!=ourteam]
            return sum(min(SH,h[4]) for h in hits), len(hits), sum(h[4] for h in hits)
        cl,tags=classify(t)
        allyopts=[o for o in t['opts'] if o[0]=='shield' and o[1]==HELMET]
        hel=[c for c in t['cast'] if c[0]==HELMET]
        if hel:
            c=hel[0]; tgt=c[3]
            if tgt is not None and tgt!=t['id'] and not ents[tgt]['summon']:
                a,n,tot=absorbed(tgt); out[(grp,'casque lancé sur poireau')].append((a,n,tot))
            continue
        if t['cast'] or HELMET not in t['ready']: continue
        if allyopts:
            best=max((absorbed(o[2]) for o in allyopts), key=lambda x:x[0])
            thr=min(o[4] for o in allyopts)
            out[(grp,'inactif, casque prêt, poireau allié à portée')].append(best)
for k,v in sorted(out.items()):
    a=[x[0] for x in v]; n=[x[1] for x in v]; tot=[x[2] for x in v]
    print(k, 'tours',len(v),'| PV absorbables moy %.1f méd %.1f total %d | coups subis moy %.1f | dégâts subis moy %.0f | part >0 : %.0f %%'%(statistics.mean(a),statistics.median(a),sum(a),statistics.mean(n),statistics.mean(tot),100*sum(1 for x in a if x>0)/len(a)))
