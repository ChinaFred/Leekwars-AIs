"""Fiche 191 : bases de la prime sur les ennemis réellement tués à mon tour dans l'archive (paires de build191 + join191) : v40 (PV ôtés au tour
qui tue = ses PV à ce tour, au tour joué), K (PV au tour réel : les mêmes au tour joué) et base mesurée M1 = c + a × part (poireau qui n'est pas
le dernier ; invocation : cs + as × part). python3 -I bases191.py pairs2.jsonl"""
import json, sys
import numpy as np
CL, AL, CS, AS = 159, 0.19, 7, 0.53
P = [json.loads(l) for l in open(sys.argv[1])]
part = lambda p: p['self'] + p['mates'] + p['bulbs']
for name, sel, c, a in (('poireau (pas le dernier)', lambda p: not p['esummon'] and not p['last_leek'], CL, AL),
                        ('invocation', lambda p: p['esummon'], CS, AS)):
    ks = [p for p in P if p['killed_now'] and sel(p)]
    pv = np.array([p['life'] for p in ks])
    m = np.array([c + a * part(p) for p in ks])
    print(f'{name:26s} n {len(ks):4d}  PV moyens {pv.mean():6.1f} (médiane {np.median(pv):6.1f})  base mesurée moyenne {m.mean():6.1f} '
          f'(médiane {np.median(m):6.1f}, déciles 10/90 {np.percentile(m, 10):6.1f} {np.percentile(m, 90):6.1f})  rapport des moyennes {m.mean() / pv.mean():.2f}')
