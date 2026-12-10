"""Fiche 197 : ôtés et donnés moyens des presque morts par tranche d'un trait (dcap, level, part). python3 -I bins197.py pairs5.jsonl <trait> [maxlh]"""
import json, sys
import numpy as np
H = 3
path, key = sys.argv[1], sys.argv[2]
MAXLH = float(sys.argv[3]) if len(sys.argv) > 3 else 150
R = []
for l in open(path):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or p['esummon'] or p['n_leeks_h'] == 1 or p['life_h'] >= MAXLH:
        continue
    part = p['self'] + p['mates'] + p['bulbs']
    x = part if key == 'part' else p[key]
    R.append((x, sum(p['yl'][H:]) + sum(p['yb'][H:]), sum(sum(p[s][H:]) for s in ('gs', 'go', 'ga', 'gb')), p['fight'], part))
R.sort()
q = np.quantile([r[0] for r in R], [0, 1 / 4, 1 / 2, 3 / 4, 1])
print(f'{key} : {len(R)} paires (PVh < {MAXLH:g})')
for lo, hi in zip(q, q[1:]):
    s = [r for r in R if lo <= r[0] <= hi] if hi == q[-1] else [r for r in R if lo <= r[0] < hi]
    print(f'  [{lo:7.1f} ; {hi:7.1f}] n {len(s):3d} combats {len({r[3] for r in s}):2d} | ôtés {np.mean([r[1] for r in s]):6.1f} (méd {np.median([r[1] for r in s]):5.0f}) '
          f'donnés {np.mean([r[2] for r in s]):6.1f} (méd {np.median([r[2] for r in s]):5.0f}) somme {np.mean([r[1] + r[2] for r in s]):6.1f} | part moy {np.mean([r[4] for r in s]):6.1f} '
          f'| base actuelle moy {np.mean([434 + 0.19 * r[4] for r in s]):6.1f}')
