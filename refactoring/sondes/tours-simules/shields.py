import json, os, pickle
from collections import Counter
rows = pickle.load(open('turns.pkl', 'rb'))
chips = json.load(open('../objectifs-en-combat/apidata/chips.json'))['chips']
weapons = json.load(open('../objectifs-en-combat/apidata/weapons.json'))['weapons']
byid = {v['id']: v['name'] for v in chips.values()}
wbyitem = {v['item']: v['name'] for v in weapons.values()}
DATA = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
fights = sorted({(r['fight'], r['pub']) for r in rows})
equip = Counter(); shield_on_me = Counter(); n = 0; multi = Counter()
for fid, pub in fights:
    f = json.load(open(f'{DATA}/{fid}/fight.json')); meta = json.load(open(f'{DATA}/{fid}/meta.json'))
    d = f['data']; leeks = {l['id']: l for l in d['leeks']}
    mine = [l for l in d['leeks'] if l.get('farmer') == meta['farmer_id'] and not l.get('summon')]
    foes = [l for l in d['leeks'] if l.get('team') not in {m['team'] for m in mine} and not l.get('summon')]
    if pub is None: continue
    n += 1
    multi[(len(mine), len(foes))] += 1
    for m in mine:
        eq = m.get('equipment') or {}
        key = (m['name'], tuple(sorted(wbyitem.get(w, w) for w in eq.get('weapons', []))), tuple(sorted(byid.get(c, c) for c in eq.get('chips', []))))
        equip[key] += 1
    ids = {m['id'] for m in mine}
    for a in d['actions']:
        if isinstance(a, list) and a and a[0] in (301, 302) and len(a) >= 7 and a[4] in ids and a[5] in (5, 6, 20, 21):
            shield_on_me[(leeks[a[4]]['name'], a[5], byid.get(a[1], a[1]), 'self' if a[3] == a[4] else 'other')] += 1
print('combats avec version publiée :', n)
print('formats (mes poireaux, poireaux adverses) :', multi)
for k, v in equip.most_common(12): print(v, k)
print('boucliers posés sur mes poireaux (type 5 relatif, 6 absolu) :', shield_on_me)
