"""Fiche 192 : bases de la prime sur les ennemis réellement tués à mon tour dans l'archive : v40 (ses PV au tour joué), 191 (ôtés :
c + a × part) et base complétée 192 (ôtés + donnés : (c + g) + a × part), poireau qui n'est pas le dernier et invocation à part.
python3 -I bases192.py pairs4.jsonl"""
import json, sys
import numpy as np
BASES = {'leek': (159, 0.19, 275), 'summon': (7, 0.53, 67)}
P = [json.loads(l) for l in open(sys.argv[1])]


def part(p):
    return p['self'] + p['mates'] + p['bulbs']


for name, sel, key in (('poireau (pas le dernier)', lambda p: not p['esummon'] and not p['last_leek'], 'leek'),
                       ('invocation', lambda p: p['esummon'], 'summon')):
    c, a, g = BASES[key]
    ks = [p for p in P if p['killed_now'] and sel(p)]
    pv = np.array([p['life'] for p in ks])
    m = np.array([c + a * part(p) for p in ks])
    k = np.array([c + g + a * part(p) for p in ks])
    q = lambda x: f'moyenne {x.mean():6.1f} (médiane {np.median(x):6.1f}, déciles 10/90 {np.percentile(x, 10):6.1f} {np.percentile(x, 90):6.1f})'
    print(f'{name:26s} n {len(ks):4d}, parts médiane {np.median([part(p) for p in ks]):.0f}')
    print(f'   v40 (PV) {q(pv)}\n   191      {q(m)}  rapport {m.mean() / pv.mean():.2f}\n   192      {q(k)}  rapport {k.mean() / pv.mean():.2f}')
    print(f'   192 > v40 dans {np.mean(k > pv):.2f} des mises à mort ; 191 > v40 dans {np.mean(m > pv):.2f}')
