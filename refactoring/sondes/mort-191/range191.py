"""Fiche 191 : domaine de l'ajustement. Part du danger et PV des poireaux ennemis tués à mon tour (pas le dernier, invocations à part),
comparés à ceux des poireaux ennemis presque morts au bord de l'horizon (échantillon du saut). python3 -I range191.py pairs2.jsonl"""
import json, sys
import numpy as np
P = [json.loads(l) for l in open(sys.argv[1])]


def q(xs):
    xs = np.array(xs)
    return f'n {len(xs):5d}  moyenne {xs.mean():7.1f}  déciles 10/50/90 {np.percentile(xs, 10):7.1f} {np.percentile(xs, 50):7.1f} {np.percentile(xs, 90):7.1f}'


part = lambda p: p['self'] + p['mates'] + p['bulbs']
groups = {
    'tués à mon tour, poireau pas dernier': [p for p in P if p['killed_now'] and not p['esummon'] and not p['last_leek']],
    'tués à mon tour, dernier poireau': [p for p in P if p['killed_now'] and p['last_leek']],
    'tués à mon tour, invocation': [p for p in P if p['killed_now'] and p['esummon']],
    'bord de l horizon, PV < 150 (pas dernier)': [p for p in P if not p['killed_now'] and not p['esummon'] and p['life_h'] is not None and p['life_h'] < 150 and p['n_leeks_h'] != 1],
    'bord de l horizon, PV < 300 (pas dernier)': [p for p in P if not p['killed_now'] and not p['esummon'] and p['life_h'] is not None and p['life_h'] < 300 and p['n_leeks_h'] != 1],
    'bord de l horizon, tous (pas dernier)': [p for p in P if not p['killed_now'] and not p['esummon'] and p['life_h'] is not None and p['n_leeks_h'] != 1],
}
for name, rows in groups.items():
    print(name)
    print('   part ', q([part(p) for p in rows]))
    print('   PV   ', q([p['life'] for p in rows]))
    nb = [p['past'] / p['nturns_before'] for p in rows if p['nturns_before'] > 0]
    if nb:
        print('   dpt  ', q(nb))
