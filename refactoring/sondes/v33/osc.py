import sys, json, pickle, collections
T=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/turns.pkl','rb'))
D='/home/user/Leekwars-AIs/LWGarden/Data/hq-fights'
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
# end cell per (fold, actor, turn)
endcell={}
for fold in sorted(set(t['fold'] for t in T)):
    f=json.load(open(f'{D}/{fold}/fight.json')); d=f['data']
    cell={l['id']:l.get('cellPos') for l in d['leeks']}; tn=1
    for a in d['actions']:
        if a[0]==6: tn=a[1]
        elif a[0]==10: cell[a[1]]=a[2]
        elif a[0]==8: endcell[(fold,a[1],tn)]=cell.get(a[1])
agg=collections.defaultdict(collections.Counter); ex=collections.defaultdict(list)
by=collections.defaultdict(dict)
for t in T:
    if 'tp_used' in t: by[(t['fold'],t['leek'])][t['turn']]=t
for (fold,leek),tt in by.items():
    t0=next(iter(tt.values()))
    if any(n in OURS for n in t0['theirs']): continue
    g=(t0['ver'],'test' if t0['test'] else 'classé',leek)
    turns=sorted(tt)
    agg[g]['turns']+=len(turns)
    run=0
    for i,n in enumerate(turns):
        t=tt[n]
        c=endcell.get((fold,t['actor'],n)); c2=endcell.get((fold,t['actor'],n-2)); c1=endcell.get((fold,t['actor'],n-1))
        if n-2 in tt and n-1 in tt and c is not None and c==c2 and c!=c1 and t['dealt']<=0 and tt[n-1]['dealt']<=0:
            agg[g]["ABA_no_dmg"]+=1; run+=1; ex[g].append((fold,n))
            if run>=4: agg[g]['ABA_run>=4']+=1
        else: run=0
for g in sorted(agg): print(g, dict(agg[g]))

for g in ex:
    if g[0]==33: print(g, collections.Counter(f for f,n in ex[g]))
