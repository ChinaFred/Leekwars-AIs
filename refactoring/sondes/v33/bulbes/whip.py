import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, json, collections
from agg import CAT
D="/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
data=pickle.load(open(sys.argv[1],'rb'))
BASE={'rocky_bulb':5,'iced_bulb':6,'puny_bulb':4}
st=collections.Counter(); ex=[]
for f in data:
    A=json.load(open(f"{D}/{f['fid']}/fight.json"))['data']['actions']
    ents=f['ents']; ourteam=f['ourteam']
    # whips : effet 302 item 88 (fouet) de notre poireau sur un de nos bulbes
    whips=[(i,a[4]) for i,a in enumerate(A) if a[0]==302 and a[1]==88 and ents.get(a[3],{}).get('farmer')==ents.get(a[4],{}).get('farmer') and ents.get(a[4],{}).get('summon') and ents.get(a[3],{}).get('team')==ourteam]
    for idx,bid in whips:
        model=ents[bid]['name']
        g=('test' if f['test'] else 'classé', model)
        st[(g,'fouets')]+=1
        nxt=[t for t in f['turns'] if t['id']==bid and t['start']>idx][:2]
        for k,t in enumerate(nxt):
            spent=sum(CAT[str(c[0])]['cost'] for c in t['cast'] if c[0] is not None)
            used_extra = spent > BASE.get(model,99)
            st[(g,'tour %d couvert'%(k+1))]+=1
            st[(g,'tour %d : PT en plus utilisés'%(k+1))]+= used_extra
            st[(g,'tour %d : aucune puce'%(k+1))]+= (spent==0)
            if k==0 and used_extra: ex.append((f['fid'], t['turn'], model, [CAT[str(c[0])]['name'] for c in t['cast']]))
for k,v in sorted(st.items()): print(k,v)
print(collections.Counter(tuple(x[3]) for x in ex))
