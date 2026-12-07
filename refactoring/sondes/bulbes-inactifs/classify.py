"""Tours inactifs de nos bulbes d'attaque : (a) aucun tir >= 5 possible, (b) tir possible non pris."""
import pickle, collections, sys, re, json
TH=5
DMG_CHIPS={2,30,31,19,7,32}
def label(t):
    if t['cast']: return 'joué', None
    dmg_ready=[c for c in t['ready'] if c in DMG_CHIPS]
    if not dmg_ready: return 'a:recharge/PT', None
    chest={i for i,v in t.get('enemies0',{}).items() if str(v[5]).endswith('_chest')}
    allshots=[s for s in t.get('shots',[]) if s[1] not in chest]
    shots=[s for s in allshots if s[3]>=TH]
    if shots:
        best=max(shots,key=lambda s:(s[3],-s[4]))
        return 'b:tir possible', best
    if allshots: return 'a:absorbé (<5)', max(allshots,key=lambda s:s[3])
    if any(s[3]>=TH for s in t.get('shots',[])): return 'a:coffre seul', None
    d=t['diag']
    if any(v[0]=='los' for v in d.values()): return 'a:hors de vue', None
    return 'a:hors de portée', None
if __name__=='__main__':
    data=pickle.load(open(sys.argv[1],'rb'))
    ctxf=sys.argv[2] if len(sys.argv)>2 else 'classé'
    C=collections.defaultdict(collections.Counter)
    for f in data:
        ctx='test' if f['test'] else 'classé'
        if ctx!=ctxf: continue
        for t in f['turns']:
            if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
            g=(int(f['ver']), t['model'])
            lab,best=label(t)
            C[g]['n']+=1; C[g][lab]+=1
            if lab=='b:tir possible':
                C[g]['b sur '+('invocation' if best[2] else 'poireau')]+=1
                C[g]['b sans bouger' if best[4]==0 else 'b avec pas']+=1
                C[g]['b dégâts']+=best[3]
                # poireau touchable en plus ?
                if any(s[3]>=TH and not s[2] and s[1] not in {i for i,v in t['enemies0'].items() if str(v[5]).endswith('_chest')} for s in t['shots']): C[g]['b poireau touchable']+=1
    for g in sorted(C):
        c=C[g]; n=c['n']; idle=n-c['joué']
        print(g, 'tours',n,'inactifs',idle)
        for k in sorted(c):
            if k in ('n',): continue
            v=c[k]
            print('   %-28s %7.0f'%(k,v), '' if k=='b dégâts' else '(%.0f%% des inactifs)'%(100*v/max(1,idle)))
