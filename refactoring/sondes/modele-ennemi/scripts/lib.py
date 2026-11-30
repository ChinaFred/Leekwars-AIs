import json, os, glob
V='/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/etude/verif-modele-ennemi'
FIGHTS='/home/user/Leekwars-AIs/LWGarden/Data/fights'
CHIPS=json.load(open(V+'/chips.json'))['chips']
WEAPONS=json.load(open(V+'/weapons.json'))['weapons']
CHIP_BY_TPL={c['template']:c for c in CHIPS.values()}
CHIP_BY_ID={c['id']:c for c in CHIPS.values()}
WEAPON_BY_TPL={w['template']:w for w in WEAPONS.values()}
WEAPON_BY_ID={w['id']:w for w in WEAPONS.values()}
# item ids of weapons in equipment are "item" ids; weapon/get-all gives 'id' (item?) and 'template'
def fight_ids():
    return sorted(int(os.path.basename(p)) for p in glob.glob(FIGHTS+'/*') if os.path.isdir(p))
def load(fid):
    d=json.load(open(f'{FIGHTS}/{fid}/fight.json'))
    f=d.get('fight',d)
    meta=json.load(open(f'{FIGHTS}/{fid}/meta.json'))
    return f, meta
def logs(fid):
    p=f'{FIGHTS}/{fid}/logs.json'
    if not os.path.exists(p): return None
    d=json.load(open(p))
    return d
class Parsed: pass
def parse(fid):
    f,meta=load(fid)
    data=f['data']
    P=Parsed(); P.fid=fid; P.f=f; P.meta=meta
    P.leeks={l['id']:l for l in data['leeks']}
    farmer=meta.get('farmer_id')
    mine=[l for l in data['leeks'] if l.get('farmer')==farmer and not l.get('summon')]
    P.myteam=mine[0]['team'] if mine else None
    P.me=[l['id'] for l in mine]
    P.kassbi=[l['id'] for l in mine if l['name']==meta.get('account')]
    # turns: list of dict per entity-turn
    P.turns=[]  # {round, ent, actions:[...], end:(tp,mp)}
    rnd=1; cur=None
    P.actions=data['actions']
    for i,a in enumerate(data['actions']):
        t=a[0]
        if t==6: rnd=a[1]
        elif t==7:
            cur={'round':rnd,'ent':a[1],'acts':[],'end':None,'idx':i}
            P.turns.append(cur)
        elif t==8:
            if cur is not None and cur['ent']==a[1]:
                cur['end']=(a[2],a[3]); cur['endidx']=i
        elif cur is not None:
            cur['acts'].append((i,a))
    return P
