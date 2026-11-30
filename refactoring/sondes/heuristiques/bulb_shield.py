import json, sys, pickle
rows=pickle.load(open('rows.pkl','rb'))
hist={(t['fight'],t['name'],t['hist']['turn']):t for t in rows if t['hist']}
def xy(i):
    col=i%35; line=i//35; y=line-(col%18); x=(i-17*y)//18; return x,y
def dist(a,b):
    (x1,y1),(x2,y2)=xy(a),xy(b); return abs(x1-x2)+abs(y1-y2)
fid=int(sys.argv[1])
f=json.load(open(f'/home/user/Leekwars-AIs/LWGarden/Data/fights/{fid}/fight.json')); d=f['data']
meta=json.load(open(f'/home/user/Leekwars-AIs/LWGarden/Data/fights/{fid}/meta.json'))
leeks={l['id']:dict(l) for l in d['leeks']}
me=[i for i,l in leeks.items() if l.get('farmer')==meta['farmer_id'] and not l.get('summon')][0]; team=leeks[me]['team']
cell={i:l.get('cellPos') for i,l in leeks.items()}; life={i:l['life'] for i,l in leeks.items()}; alive={i for i,l in leeks.items() if not l.get('summon')}
eff={}; tn=1; DMG={101,108,109,110,111}; tot=dict(turns=0,bulb_shield_turns=0,bulb_in_spark_range=0,sum_bulb_part=0)
for a in d['actions']:
    k=a[0]
    if k==6: tn=a[1]
    elif k==9: alive.add(a[2]); cell[a[2]]=a[3]
    elif k==5:
        alive.discard(a[1])
    elif k==10: cell[a[1]]=a[2]
    elif k in (301,302): eff[a[2]]=dict(item=a[1],caster=a[3],target=a[4],eff=a[5],value=a[6],turns=a[7])
    elif k==303: eff.pop(a[1],None)
    elif k in DMG: life[a[1]]=life.get(a[1],0)-a[2]
    elif k==103: life[a[1]]=life.get(a[1],0)+a[2]
    elif k==8 and a[1]==me:
        # fin de mon tour : état que mes tirs ont rencontré
        foe=[i for i in alive if leeks[i]['team']!=team and not leeks[i].get('summon')]
        if not foe: continue
        e=foe[0]
        sh=[(x['caster'],x['value']) for x in eff.values() if x['target']==e and x['eff']==6]
        own=sum(v for c,v in sh if c==e); other=sum(v for c,v in sh if c!=e)
        bulbs=[i for i in alive if leeks[i]['team']!=team and leeks[i].get('summon')]
        info=[(i,life.get(i),dist(cell[me],cell[i]), sum(x['value'] for x in eff.values() if x['target']==i and x['eff']==6)) for i in bulbs]
        h=hist.get((fid,leeks[me]['name'],tn)); left=(h['hist']['tp']-h['hist']['tp_used']) if h else None
        tot['turns']+=1
        if other>0: tot['bulb_shield_turns']+=1; tot['sum_bulb_part']+=other
        if any(dd<=10 for _,_,dd,_ in info): tot['bulb_in_spark_range']+=1
        print(f"T{tn} bouclier abs sur {leeks[e]['name']}: propre {own} + bulbes {other} ; bulbes (id, PV, distance à ma case finale, bouclier propre) {info} ; PT restants {left}")
print(tot)
