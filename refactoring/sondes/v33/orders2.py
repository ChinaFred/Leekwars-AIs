import sys, json, re, pickle, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from fl import load, entities
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
OBJ=re.compile(r'^\[Team\] objective #(\d+): (\w+)(?::(\w+))? #(\d+) value ([\d.]+)')
CAT = json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/carte/chips.json"))["chips"]
TPL2CHIP = {v["template"]: int(k) for k, v in CAT.items()}
st=collections.defaultdict(collections.Counter); ex=[]
for r in rows:
    if r['ver']!=33 or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
    f,L,meta=load(r['fold']); E=entities(f); A=f['data']['actions']
    farmer=meta['farmer_id']; ourteam=[e['team'] for e in E.values() if e.get('farmer')==farmer][0]
    g=('test' if r['test'] else 'classé', '+'.join(sorted(r['ours'])))
    logs=collections.defaultdict(list)
    for fk,fv in L.items():
        for k,ents in fv.items():
            for e in ents:
                if isinstance(e,list) and len(e)>2 and isinstance(e[2],str): logs[int(k)].append(e[2])
    cell={i:e.get('cellPos') for i,e in E.items()}
    life={i:e['life'] for i,e in E.items()}; maxl=dict(life)
    events=[]  # (idx, turn, actor, kind, data)
    actor=None; tn=0; orders=[]; casts=collections.defaultdict(list); hits=[]; deaths={}
    for i,a in enumerate(A):
        if not a: continue
        k=a[0]
        if k==6: tn=a[1]
        elif k==7: actor=a[1]
        elif k==10: cell[a[1]]=a[2]
        elif k==9 and len(a)>4 and a[4] and a[4]>0: cell[a[2]]=a[3]
        elif k==101: life[a[1]]-=a[2]; hits.append((i,tn,actor,a[1],a[2]))
        elif k==5: deaths[a[1]]=(i,tn)
        elif k in (12,16):
            tg=[j for j,c in cell.items() if c==a[2] and life.get(j,0)>0 and j not in deaths] if k==12 else []
            casts[(tn,actor)].append((k, a[1], a[2], tg))
        for x in logs.get(i,[]):
            m=OBJ.match(x)
            if m and actor is not None and E.get(actor,{}).get('summon') and E[actor]['team']==ourteam and int(m.group(1))==actor and m.group(2)=='attack':
                tgt=int(m.group(4))
                if E.get(tgt,{}).get('summon'): orders.append((i,tn,actor,tgt,float(m.group(5)),life[tgt],maxl[tgt]))
    for (i,tn,b,tgt,val,lf,ml) in orders:
        s=st[g]; s['orders_inv']+=1
        c=casts.get((tn,b),[])
        cast_on=any(tgt in x[3] for x in c)
        s['cast_on_ordered' if cast_on else ('cast_elsewhere' if c else 'no_cast')]+=1
        after=[h for h in hits if h[0]>i and h[2]==tgt and h[1]<=tn+2 and E.get(h[3],{}).get('team')==ourteam]
        before=[h for h in hits if h[0]<i and h[2]==tgt and E.get(h[3],{}).get('team')==ourteam]
        s['hit_us_before' if before else 'not_hit_us_before']+=1
        s['hit_us_within2' if after else 'not_hit_us_within2']+=1
        if not before and not after: s['harmless_both']+=1
        if tgt in deaths and deaths[tgt][1]<=tn+1: s['died_by_next_turn']+=1
        if g[0]=='classé': ex.append((r['fold'],tn,b,tgt,E[tgt]['name'],round(lf),ml,val,'cast' if cast_on else ('else' if c else 'none'),'avant' if before else '-','après' if after else '-'))
for g in sorted(st): print(g, dict(st[g]))
for e in ex: print(e)
