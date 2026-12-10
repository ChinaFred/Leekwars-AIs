"""Fiche 197 : presque morts (PVh < 150, poireau pas le dernier), une paire par (combat, ennemi, manche) : ennemis de niveau < CUT contre les
autres ; moyenne de y (ôtés + donnés au-delà de l'horizon), intervalle à 95 % par combats rééchantillonnés. python3 -I weak197.py pairs6.jsonl [CUT]"""
import json, sys, collections, random
import numpy as np
H = 3
CUT = float(sys.argv[2]) if len(sys.argv) > 2 else 46
g = collections.defaultdict(list)
for l in open(sys.argv[1]):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or p['esummon'] or p['n_leeks_h'] == 1 or p['life_h'] >= 150:
        continue
    g[(p['fight'], p['e'], p['round'])].append(p)


def y(rs):
    return np.mean([sum(p['yl'][H:]) + sum(p['yb'][H:]) + sum(sum(p[s][H:]) for s in ('gs', 'go', 'ga', 'gb')) for p in rs])


def yo(rs):
    return np.mean([sum(p['yl'][H:]) + sum(p['yb'][H:]) for p in rs])


def part(rs):
    return np.mean([p['self'] + p['mates'] + p['bulbs'] for p in rs])


groups = {'faibles': [rs for rs in g.values() if rs[0]['level'] < CUT], 'autres': [rs for rs in g.values() if rs[0]['level'] >= CUT]}
rnd = random.Random(197)
for name, gs in groups.items():
    by = collections.defaultdict(list)
    for rs in gs:
        by[rs[0]['fight']].append(y(rs))
    fs = sorted(by)
    boots = []
    for _ in range(2000):
        xs = [x for f in (rnd.choice(fs) for _ in fs) for x in by[f]]
        boots.append(np.mean(xs))
    lo, hi = np.percentile(boots, [2.5, 97.5])
    print(f'{name} (niveau {"<" if name == "faibles" else ">="} {CUT:g}) : {len(gs)} paires, {len(fs)} combats ; y {np.mean([y(r) for r in gs]):.0f} '
          f'[{lo:.0f} ; {hi:.0f}], ôtés {np.mean([yo(r) for r in gs]):.0f}, part moyenne {np.mean([part(r) for r in gs]):.0f}, '
          f'base actuelle {np.mean([434 + 0.19 * part(r) for r in gs]):.0f}')
