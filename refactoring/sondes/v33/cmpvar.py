import sys, json, pickle, os, re, collections
S='/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33'
D='/home/user/Leekwars-AIs/LWGarden/Data/hq-fights'
rows={r['fold']:r for r in pickle.load(open(f'{S}/index.pkl','rb'))}
A,B=sys.argv[1],sys.argv[2]
DM=re.compile(r' dmg ([\d.]+)')
def state_at(fight):
    """index -> function cell->entity"""
    d=fight['data']; E={l['id']:l for l in d['leeks']}
    cell={i:l.get('cellPos') for i,l in E.items()}; alive={i for i,l in E.items() if not l.get('summon')}
    snaps={}
    for i,a in enumerate(d['actions']):
        if a[0]==7: snaps[i]=({c:j for j,c in cell.items() if j in alive and c is not None})
        if a[0]==10: cell[a[1]]=a[2]
        elif a[0]==9 and len(a)>4 and a[4] and a[4]>0: alive.add(a[2]); cell[a[2]]=a[3]
        elif a[0]==5: alive.discard(a[1])
    return E,snaps
st=collections.defaultdict(collections.Counter); ex=[]
for fn in sorted(os.listdir(A)):
    fold=fn.split('_')[0]; r=rows[fold]
    a=[json.loads(l) for l in open(f'{A}/{fn}') if l.strip().startswith('{"bulb"')]
    b=[json.loads(l) for l in open(f'{B}/{fn}') if l.strip().startswith('{"bulb"')]
    if not a or not b: continue
    fight=json.load(open(f'{D}/{fold}/fight.json')); E,snaps=state_at(fight)
    team={l['team'] for l in E.values() if l.get('farmer')==json.load(open(f'{D}/{fold}/meta.json'))['farmer_id']}
    g=('test' if r['test'] else 'classé', 'solo' if len(r['ours'])==1 else 'équipe')
    bb={(x['start'],x['entity']):x for x in b}
    for x in a:
        if not x['bulb']: continue
        y=bb.get((x['start'],x['entity']))
        if y is None: continue
        s=st[g]; s['bulb_turns']+=1
        if not x['same']: s['base_diff_real']+=1; continue
        s['bulb_turns_same']+=1
        def tgts(calls):
            occ=snaps.get(x['start'],{}); out=[]
            for c in calls:
                m=re.match(r'(\w+)@(\d+)',c)
                if m and not c.startswith('move'):
                    e=occ.get(int(m.group(2)))
                    if e is None: out.append('case')
                    elif E[e]['team'] in team: out.append('ami')
                    else: out.append('inv' if E[e].get('summon') else 'poireau')
            return out
        ta,tb=tgts(x['calls']),tgts(y['calls'])
        for t in ta: s['base_cast_'+t]+=1
        for t in tb: s['var_cast_'+t]+=1
        da=float(DM.search(x['replay']).group(1)) if x['replay'] and DM.search(x['replay']) else 0
        db=float(DM.search(y['replay']).group(1)) if y['replay'] and DM.search(y['replay']) else 0
        s['base_dmg']+=da; s['var_dmg']+=db
        if x['replay']!=y['replay']:
            s['changed']+=1
            if da==0 and db>0: s['idle_to_shot']+=1
            if 'poireau' in ta and 'poireau' not in tb: s['lost_leek_cast']+=1
            if 'ami' in ta and 'ami' not in tb: s['lost_ally_support']+=1
            if len(ex)<400: ex.append((fold,x['round'],x['entity'],ta,tb,round(da),round(db)))
for g in sorted(st): print(g, dict(st[g]))
if len(sys.argv)>3:
    for e in ex: print(e)
