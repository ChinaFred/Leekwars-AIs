import json, pickle, sys
from collections import defaultdict
rows=pickle.load(open('rows.pkl','rb'))
hist={(t['fight'],t['name'],t['hist']['turn']):t for t in rows if t['hist']}
def xy(i):
    col=i%35; line=i//35; y=line-(col%18); x=(i-17*y)//18; return x,y
def dist(a,b):
    (x1,y1),(x2,y2)=xy(a),xy(b); return abs(x1-x2)+abs(y1-y2)
def run(fid):
    f=json.load(open(f'/home/user/Leekwars-AIs/LWGarden/Data/fights/{fid}/fight.json')); d=f['data']
    meta=json.load(open(f'/home/user/Leekwars-AIs/LWGarden/Data/fights/{fid}/meta.json'))
    leeks={l['id']:dict(l) for l in d['leeks']}
    me=[i for i,l in leeks.items() if l.get('farmer')==meta['farmer_id'] and not l.get('summon')][0]
    team=leeks[me]['team']
    cell={i:l.get('cellPos') for i,l in leeks.items()}; alive={i for i,l in leeks.items() if not l.get('summon')}
    tn=1; out=[]
    for a in d['actions']:
        k=a[0]
        if k==6: tn=a[1]
        elif k==9: alive.add(a[2]); cell[a[2]]=a[3]
        elif k==5: alive.discard(a[1])
        elif k==10: cell[a[1]]=a[2]
        elif k==7 and a[1]==me:
            en=[i for i in alive if leeks[i]['team']!=team]
            dl=min([dist(cell[me],cell[i]) for i in en if not leeks[i].get('summon')] or [99])
            ds=min([dist(cell[me],cell[i]) for i in en if leeks[i].get('summon')] or [99])
            h=hist.get((fid,leeks[me]['name'],tn))
            out.append((tn,dl,ds,h['hist']['passive'] if h else None,h['hist']['dealt'] if h else None,'*' if h and any('book search skipped' in l for l in h['lines']) else ''))
    return out
for fid in map(int,sys.argv[1:]):
    print(fid); print('  T:(dist poireau, dist invocation la plus proche, passive vu, dégâts du tour)')
    print('  '+' '.join(f"T{t}:({dl},{ds},p{p},d{dd}){s}" for t,dl,ds,p,dd,s in run(fid)))
