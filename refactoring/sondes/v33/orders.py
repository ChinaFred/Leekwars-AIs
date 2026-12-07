import sys, json, re, pickle, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from fl import load, entities
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
OBJ=re.compile(r'^\[Team\] objective #(\d+): (\w+)(?::(\w+))? #(\d+) value ([\d.]+)')
OPS=re.compile(r'^\[Bulb\] #(\d+) ops: entry (\d+), end (\d+)/(\d+)')
DMG=(101,)
stats=collections.defaultdict(collections.Counter); examples=collections.defaultdict(list); opsl=collections.defaultdict(list)
for r in rows:
    if r['ver']!=33 or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
    f,L,meta=load(r['fold']); E=entities(f); A=f['data']['actions']
    farmer=meta['farmer_id']
    ourteam=[e['team'] for e in E.values() if e.get('farmer')==farmer][0]
    g=('test' if r['test'] else 'classé', '+'.join(sorted(r['ours'])))
    # map action index -> logs (any entity)
    logs=collections.defaultdict(list)
    for fk,fv in L.items():
        for k,ents in fv.items():
            for e in ents:
                if isinstance(e,list) and len(e)>2 and isinstance(e[2],str): logs[int(k)].append(e[2])
    life={i:e['life'] for i,e in E.items()}; maxl=dict(life)
    hits_by=collections.defaultdict(list)  # attacker -> [(turn, target, amount)]
    actor=None; tn=0; cur=None
    pending=[]
    for i,a in enumerate(A):
        if not a: continue
        k=a[0]
        if k==6: tn=a[1]
        elif k==7:
            actor=a[1]
        elif k in DMG:
            life[a[1]]-=a[2]; hits_by[actor].append((tn,a[1],a[2]))
        elif k==103: life[a[1]]=min(maxl[a[1]], life[a[1]]+a[2])
        elif k==9 and len(a)>4 and a[4] and a[4]>0:
            if a[2] in E: life[a[2]]=E[a[2]]['life']; maxl[a[2]]=E[a[2]]['life']
        for x in logs.get(i,[]):
            m=OBJ.match(x)
            if m and actor is not None and E.get(actor,{}).get('summon') and E[actor]['team']==ourteam and int(m.group(1))==actor:
                kind=m.group(2); tgt=int(m.group(4)); val=float(m.group(5))
                st=stats[g]; st['objectives']+=1; st['obj:'+kind]+=1
                if kind=='attack':
                    te=E.get(tgt,{})
                    if te.get('summon'):
                        st['attack_invocation']+=1
                        owner=E[actor].get('owner')
                        prior=[h for h in hits_by.get(tgt,[]) if E.get(h[1],{}).get('team')==ourteam]
                        hit_our_bulb=any(E[h[1]].get('summon') for h in prior)
                        hit_owner=any(h[1]==owner for h in prior)
                        hit_leek=any(not E[h[1]].get('summon') for h in prior)
                        st['inv_hit_our_bulbs_before' if hit_our_bulb else 'inv_not_hit_our_bulbs_before']+=1
                        if hit_owner: st['inv_hit_owner_before']+=1
                        if hit_leek: st['inv_hit_our_leek_before']+=1
                        if not prior: st['inv_never_hit_us_before']+=1
                        frac=life[tgt]/maxl[tgt] if maxl.get(tgt) else None
                        if frac is not None and frac<=0.25: st['inv_low_life_<=25%']+=1; examples[g].append((r['fold'],tn,actor,tgt,te['name'],round(life[tgt]),round(maxl[tgt]),val))
                        pending.append((r['fold'],tn,actor,tgt))
                    else:
                        st['attack_leek']+=1
            m=OPS.match(x)
            if m and actor is not None and E.get(actor,{}).get('summon') and E[actor]['team']==ourteam:
                opsl[g].append(int(m.group(3))-int(m.group(2)))
                if int(m.group(3))/int(m.group(4))>0.9: stats[g]['bulb_ops_>90%']+=1
            if x.startswith('COUPURE') and actor is not None and E.get(actor,{}).get('summon') and E[actor]['team']==ourteam:
                stats[g]['coupure_bulb']+=1
    # repeated orders on the same invocation in consecutive turns
    seen=collections.defaultdict(list)
    for (fo,tn,b,tgt) in pending: seen[(b,tgt)].append(tn)
    for k,v in seen.items():
        if len(v)>=2: stats[g]['same_bulb_same_inv_repeated']+=1
for g in sorted(stats):
    o=sorted(opsl[g])
    print(g, dict(stats[g]), 'ops bulbe médiane', o[len(o)//2] if o else None, 'max', o[-1] if o else None)
for g in examples: print(g, examples[g][:15])
