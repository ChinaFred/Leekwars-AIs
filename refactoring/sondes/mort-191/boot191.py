"""Fiche 191 : intervalle à 95 % (rééchantillonnage des combats, 2 000 tirages) du saut à la mort y = c + a × part, sur les poireaux ennemis
(pas le dernier) vivants au bord de l'horizon sous `maxlh` PV ; et moyenne de y. python3 -I boot191.py pairs2.jsonl [maxlh] [cap]"""
import json, sys, collections, random
import numpy as np
H = 3
MAXLH = float(sys.argv[2]) if len(sys.argv) > 2 else 150
CAP = int(sys.argv[3]) if len(sys.argv) > 3 else 0
P = [json.loads(l) for l in open(sys.argv[1])]
rows = collections.defaultdict(list)
for p in P:
    if p['killed_now'] or p['esummon'] or p['life_h'] is None or p['n_leeks_h'] == 1 or p['life_h'] >= MAXLH:
        continue
    hi = None if CAP == 0 else H + CAP
    y = sum(p['yl'][H:hi]) + sum(p['yb'][H:hi])
    rows[p['fight']].append((p['self'] + p['mates'] + p['bulbs'], y))
fights = list(rows)


def fit(sample):
    X = np.array([[1.0, x] for x, _ in sample])
    y = np.array([v for _, v in sample])
    return np.linalg.lstsq(X, y, rcond=None)[0], y.mean()


random.seed(191)
cs, as_, ms = [], [], []
for _ in range(2000):
    pick = [r for f in random.choices(fights, k=len(fights)) for r in rows[f]]
    (c, a), m = fit(pick)
    cs.append(c); as_.append(a); ms.append(m)
(c, a), m = fit([r for f in fights for r in rows[f]])
q = lambda v: f'[{np.percentile(v, 2.5):.3g} ; {np.percentile(v, 97.5):.3g}]'
print(f'PV au bord < {MAXLH:g}, au-delà {"jusqu à la fin" if CAP == 0 else f"{CAP} tours"} : {sum(len(v) for v in rows.values())} paires, {len(fights)} combats')
print(f'  c {c:.1f} {q(cs)}   a {a:.3f} {q(as_)}   y moyen {m:.1f} {q(ms)}')
