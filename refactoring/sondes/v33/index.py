import json, os, re, sys, pickle
D = "/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
OUT = os.path.dirname(os.path.abspath(__file__))
rows = []
VER = re.compile(r'Version : (\d+) \((\w+)\)')
for fold in sorted(os.listdir(D)):
    p = os.path.join(D, fold)
    try:
        meta = json.load(open(os.path.join(p, 'meta.json')))
        f = json.load(open(os.path.join(p, 'fight.json')))
    except Exception:
        continue
    farmer = int(meta.get('farmer_id') or 0)
    mine = None
    for side in (1, 2):
        fs = f.get(f'farmers{side}')
        ids = set(int(k) for k in fs.keys()) if isinstance(fs, dict) else set()
        if isinstance(fs, list): ids |= set(int(x['id']) for x in fs if isinstance(x, dict) and 'id' in x)
        if f.get(f'farmer{side}') is not None: ids.add(int(f[f'farmer{side}']))
        if farmer in ids and mine is None: mine = side
    if mine is None:
        # test fights: farmers2 may be list; use leeks farmer field
        for side in (1, 2):
            if any(l.get('farmer') == farmer for l in f.get(f'leeks{side}', [])): mine = side; break
    w = f.get('winner')
    res = None if mine is None or w is None else ('N' if w == 0 else ('V' if w == mine else 'D'))
    ver = None; commit = None
    lp = os.path.join(p, 'logs.json')
    logs_ok = os.path.exists(lp)
    if logs_ok:
        with open(lp) as fh:
            head = fh.read(200000)
        m = VER.search(head)
        if not m:
            txt = open(lp).read(); m = VER.search(txt)
        if m: ver, commit = int(m.group(1)), m.group(2)
    other = 2 if mine == 1 else 1
    ours = [l['name'] for l in f.get(f'leeks{mine}', [])] if mine else []
    theirs = [l['name'] for l in f.get(f'leeks{other}', [])] if mine else []
    rep = f.get('report', {})
    tal_us = tal_them = None
    if f.get('type') == 0 and rep.get(f'leeks{mine}'):
        tal_us = rep[f'leeks{mine}'][0].get('talent'); tal_them = rep[f'leeks{other}'][0].get('talent')
    elif rep.get(f'farmer{mine}'):
        tal_us = rep[f'farmer{mine}'].get('talent'); tal_them = (rep.get(f'farmer{other}') or {}).get('talent')
    elif rep.get(f'team{mine}'):
        tal_us = rep[f'team{mine}'].get('talent'); tal_them = rep[f'team{other}'].get('talent')
    # caracs of our leeks
    dl = f.get('data', {}).get('leeks', [])
    myteam = None
    caracs = {}
    for l in dl:
        if l['name'] in ours and not l.get('summon'):
            myteam = l['team']
            caracs[l['name']] = {k: l.get(k) for k in ('level','life','strength','wisdom','agility','resistance','science','magic','frequency','tp','mp')}
            caracs[l['name']]['equip'] = l.get('equipment')
    rows.append(dict(fold=fold, id=int(fold.split('--')[0]), date=f.get('date'), test=bool(meta.get('test')), account=meta.get('account'),
                     farmer=farmer, ctx=f.get('context'), type=f.get('type'), res=res, ours=ours, theirs=theirs, ver=ver, commit=commit,
                     tal_us=tal_us, tal_them=tal_them, duration=rep.get('duration'), caracs=caracs, myteam=myteam, logs=logs_ok,
                     ownside=mine))
pickle.dump(rows, open(os.path.join(OUT, 'index.pkl'), 'wb'))
print(len(rows))
