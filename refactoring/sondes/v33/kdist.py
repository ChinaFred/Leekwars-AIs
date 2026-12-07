import sys, json, pickle, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
from recon import build, md
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
T=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/turns.pkl','rb'))
D='/home/user/Leekwars-AIs/LWGarden/Data/hq-fights'
cache={}
def enddist(fold, leek_id, turn):
    if fold not in cache:
        f=json.load(open(f'{D}/{fold}/fight.json')); d=f['data']
        cells,byxy=build(d['map'])
        E={l['id']:l for l in d['leeks']}
        cell={i:l.get('cellPos') for i,l in E.items()}; alive={i for i,l in E.items() if not l.get('summon')}
        out={}; tn=1; actor=None
        for a in d['actions']:
            if a[0]==6: tn=a[1]
            elif a[0]==7: actor=a[1]
            elif a[0]==10: cell[a[1]]=a[2]
            elif a[0]==9 and len(a)>4 and a[4] and a[4]>0: alive.add(a[2]); cell[a[2]]=a[3]
            elif a[0]==5: alive.discard(a[1])
            elif a[0]==8:
                me=a[1]
                if me in E or True:
                    team=E[me]['team'] if me in E else None
                    foes=[i for i in alive if i in E and E[i]['team']!=team and cell.get(i) is not None]
                    if cell.get(me) is not None and foes:
                        out[(tn,me)]=(min(md(cells,cell[me],cell[i]) for i in foes), min([md(cells,cell[me],cell[i]) for i in foes if not E[i].get('summon')] or [99]))
        cache[fold]=out
    return cache[fold].get((turn,leek_id))
if __name__=='__main__':
    leek=sys.argv[1]
    agg=collections.defaultdict(collections.Counter)
    for t in T:
        if t['leek']!=leek or 'tp_used' not in t or t['test']: continue
        g=(t['ver'], 'solo' if len(t['ours'])==1 else 'équipe')
        a=agg[g]; a['turns']+=1
        left=t['tp_av']-t['tp_used']
        dd=enddist(t['fold'], t['actor'], t['turn'])
        a['tp_lost']+=left
        if 'spark' in t['acts']: a['spark_tp']+=3*t['acts'].count('spark:')
        if left>=3 and dd and dd[0]<=10: a['left>=3_enemy<=10']+=1; a['tp_left_enemy<=10']+=left
        if left>=3 and dd and dd[0]>10: a['left>=3_enemy>10']+=1
    for g in sorted(agg): print(leek, g, dict(agg[g]))
