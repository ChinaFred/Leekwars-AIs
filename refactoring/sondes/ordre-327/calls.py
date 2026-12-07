"""calls.py <cmpdir> : tours de bulbe dont les actions changent ; liste des tirs devenus inactifs et des inactifs devenus tirs."""
import glob, json, os, sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f327/tools')
ARGS = sys.argv[1:]
sys.argv = sys.argv[:1]
from analyse import uses, objective, chosen  # noqa

changed = 0
idle, shot = [], []
for folder in ARGS:
    for fa in sorted(glob.glob(os.path.join(folder, '*-A.json'))):
        a, b = json.load(open(fa)), json.load(open(fa[:-6] + 'B.json'))
        if 'turns' not in a or 'turns' not in b:
            continue
        unit = os.path.basename(fa)[:-7]
        kb = {(t['start'], t['entity']): t for t in b['turns']}
        for x in a['turns']:
            y = kb.get((x['start'], x['entity']))
            if y is None or not x['bulb']:
                continue
            if x['calls'] != y['calls']:
                changed += 1
            ua, ub = uses(x), uses(y)
            me = next(c for c, e in x['positions'].items() if e['id'] == x['entity'])
            row = f"{unit} T{x['round']} #{x['entity']} @{me}: {objective(x)} {ua} dmg {chosen(x)[1]:.1f} -> {objective(y)} {ub} dmg {chosen(y)[1]:.1f}"
            if ua and not ub:
                idle.append(row)
            if ub and not ua:
                shot.append(row)
print('tours de bulbe aux actions changées', changed)
print('tirs devenus inactifs', len(idle))
for row in idle:
    print('  ', row)
print('inactifs devenus tirs', len(shot))
for row in shot:
    print('  ', row)
