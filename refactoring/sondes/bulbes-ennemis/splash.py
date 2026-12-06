import json, os, re, sys, collections
D="/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
CAT=json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/carte/chips.json"))["chips"]
W=json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/carte/weapons.json")); W=W.get('weapons',W)
CT={v['template']:v for v in CAT.values()}; WT={v['template']:v for v in W.values()}
want=set(sys.argv[1].split(','))
st=collections.Counter()
for fid in os.listdir(D):
    try: lt=open(f"{D}/{fid}/logs.json").read(); meta=json.load(open(f"{D}/{fid}/meta.json"))
    except Exception: continue
    m=re.search(r"Version : (\d+)", lt)
    if not m or m.group(1) not in want: continue
    d=json.load(open(f"{D}/{fid}/fight.json"))['data']
    me=meta['farmer_id']; ents={l['id']:l for l in d['leeks']}
    ourteam=next(l['team'] for l in d['leeks'] if l.get('farmer')==me)
    cell={i:l.get('cellPos') for i,l in ents.items()}; alive={i for i,l in ents.items() if not l.get('summon')}
    weapon={}; actor=None; shot=None
    grp='test' if meta.get('test') else 'classé'
    for a in d['actions']:
        k=a[0]
        if k==7: actor=a[1]; shot=None
        elif k==13: weapon[actor]=a[1]
        elif k==10: cell[a[1]]=a[2]
        elif k==9 and len(a)>4 and a[4]>0: alive.add(a[2]); cell[a[2]]=a[3]
        elif k==5: alive.discard(a[1])
        elif k in (12,16):
            shot=None
            if actor is None or ents.get(actor,{}).get('team')==ourteam: continue
            item = CT.get(a[1]) if k==12 else WT.get(weapon.get(actor))
            if item is None or item['area']<=1 or not any(e['id']==1 for e in item['effects']): continue
            tc = a[2] if k==12 else a[1]
            at=[i for i in alive if cell.get(i)==tc]
            kind='vide' if not at else (('notre bulbe' if ents[at[0]].get('summon') else 'notre poireau') if ents[at[0]]['team']==ourteam else 'ennemi')
            shot=kind; st[(grp,'tirs de zone ennemis visant '+kind)]+=1
            if k==12 and 10 in {e['id'] for e in item['effects']}: cell[actor]=a[2]
        elif k==101 and shot is not None:
            t=ents.get(a[1],{})
            if t.get('team')==ourteam and not t.get('summon'): st[(grp,'dégâts sur notre poireau, tir visant '+shot)]+=a[2]
for k,v in sorted(st.items()): print(k,v)
