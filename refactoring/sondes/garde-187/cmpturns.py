"""Fiche 187 : compare les ops par tour de poireau entre sorties de banc (même ensemble de combats) : total, tours sans coupure dans tous
les côtés, COUPURE. python3 -I cmpturns.py <sortie>:<côté> ...  (le premier est la référence)"""
import json, sys
specs = [a.split(':') for a in sys.argv[1:]]
data = []
for path, side in specs:
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for i, t in enumerate(s['turns']):
            if t['bulb'] or t['ops'] is None:
                continue
            d[(u['fight'], u['leek'], i)] = (t['ops'], t.get('cuts') or 0)
    data.append(d)
common = set(data[0])
for d in data[1:]:
    common &= set(d)
clean = [k for k in common if all(d[k][1] == 0 for d in data)]
print(f'tours communs {len(common)} ; sans coupure partout {len(clean)}')
ref_all = sum(data[0][k][0] for k in common)
ref_clean = sum(data[0][k][0] for k in clean)
for (path, side), d in zip(specs, data):
    tot = sum(d[k][0] for k in common)
    cl = sum(d[k][0] for k in clean)
    cuts = sum(1 for k in common if d[k][1] > 0)
    print(f'{side:4s} {path:22s} total {tot / 1e6:9.1f} M ({100 * (tot / ref_all - 1):+.2f} %)  sans coupure {cl / 1e6:9.1f} M ({100 * (cl / ref_clean - 1):+.2f} %)  tours coupés {cuts}')
