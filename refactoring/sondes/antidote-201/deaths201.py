"""Fiche 201 : morts de nos poireaux dans les combats d'un banc (action 5 de fight.json) dont le dernier coup est un tick de poison (action 110),
et, par côté, l'étape choisie au dernier tour rejoué avant la mort : antidote lancé, marque létale, poison qui tombe.
python3 -I deaths201.py <banc.jsonl>"""
import json, os, sys
S = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad'
DIRS = ['/home/user/Leekwars-AIs/LWGarden/Data/hq-fights', S + '/fights36', S + '/fights39']


def actions(fid):
    for d in DIRS:
        p = os.path.join(d, fid, 'fight.json')
        if os.path.exists(p):
            x = json.load(open(p)); x = x.get('data', x)
            return x['actions']
    return []


total = {'morts': 0, 'poison': 0}
for line in open(sys.argv[1]):
    u = json.loads(line)
    acts = actions(u['fight'])
    me = int(u['leek'])
    last_hit = None
    died = False
    for a in acts:
        if not a: continue
        if a[0] in (101, 110) and a[1] == me: last_hit = a[0]
        if a[0] == 5 and a[1] == me:
            died = True
            break
    if not died: continue
    total['morts'] += 1
    if last_hit != 110: continue
    total['poison'] += 1
    row = []
    for s in ('B', 'N'):
        d = u['sides'].get(s)
        if not d or 'turns' not in d: continue
        turns = [t for t in d['turns'] if not t['bulb']]
        if not turns: continue
        t = max(turns, key=lambda t: t['round'])
        c = t.get('chosen') or ''
        row.append(f"{s} T{t['round']} antidote={'antidote' in c} lethal={' lethal ' in c} poison={' poison ' in c} :: {c[15:200]}")
    print(u['fight'], u['name'], *row, sep='\n  ')
print(total)
