"""Fiche 197 : presque morts (PVh < 150, poireau pas le dernier), une paire par (combat, ennemi, manche) : y moyen (ôtés + donnés) des ennemis
faibles et des autres, par version, selon le niveau ou la capacité de dégâts. python3 -I groups197.py pairs6.jsonl <trait> <seuil>"""
import json, sys, collections
import numpy as np
H = 3
path, key, cut = sys.argv[1], sys.argv[2], float(sys.argv[3])
g = collections.defaultdict(list)
for l in open(path):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or p['esummon'] or p['n_leeks_h'] == 1 or p['life_h'] >= 150:
        continue
    y = sum(p['yl'][H:]) + sum(p['yb'][H:]) + sum(sum(p[s][H:]) for s in ('gs', 'go', 'ga', 'gb'))
    g[(p['fight'], p['e'], p['round'])].append((p['v'], p[key], y, p['self'] + p['mates'] + p['bulbs'], p['fight'], p['ename']))
rows = [(rs[0][0], rs[0][1], np.mean([r[2] for r in rs]), np.mean([r[3] for r in rs]), rs[0][4], rs[0][5]) for rs in g.values()]
vs = sorted({r[0] for r in rows})
print(f'{key} < {cut:g} contre le reste ; {len(rows)} paires dédoublonnées')
for v in vs + ['tout']:
    s = [r for r in rows if v == 'tout' or r[0] == v]
    lo = [r for r in s if r[1] < cut]
    hi = [r for r in s if r[1] >= cut]
    def d(x):
        return f'n {len(x):3d} y {np.mean([r[2] for r in x]):6.0f} (méd {np.median([r[2] for r in x]):5.0f}) base actuelle {np.mean([434 + 0.19 * r[3] for r in x]):5.0f}' if x else 'n   0'
    print(f'  v{v}: faibles {d(lo)} | autres {d(hi)}')
print('  faibles :', sorted({(r[5], r[1]) for r in rows if r[1] < cut}))
