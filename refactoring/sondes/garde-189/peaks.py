"""Fiche 189 : plus hauts pics par tour de poireau, côte à côte. python3 -I peaks.py <n> <sortie>:<côté> ..."""
import json, sys
n = int(sys.argv[1])
specs = [a.rsplit(':', 1) for a in sys.argv[2:]]
data = []
for path, side in specs:
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            if t['bulb'] or t['ops'] is None:
                continue
            d[(u['fight'], u['leek'], t['round'])] = (t['ops'], next((l for l in t.get('search') or [] if 'ops=' in l), ''))
    data.append(d)
for (path, side), d in zip(specs, data):
    print(side)
    for k, (o, l) in sorted(d.items(), key=lambda kv: -kv[1][0])[:n]:
        others = ' '.join(f'{s2}={d2[k][0] / 1e6:.3f}' for (p2, s2), d2 in zip(specs, data) if k in d2)
        print(f'  {k} {o / 1e6:.3f} M | {others} | {l[:140]}')
