"""Fiche 192 : la base complétée (ôtés + donnés) prédite par la SOMME des deux formes ajustées séparément (ôtés : c + a·part ; donnés :
constante), hors version, contre la constante et c + a·part ajustés sur la somme. python3 -I sum192.py pairs4.jsonl --kind leek|summon [--maxlh N]"""
import json, sys, math
import numpy as np
H = 3
args = sys.argv[1:]


def opt(n, d):
    return args[args.index(n) + 1] if n in args else d


KIND = opt('--kind', 'leek')
MAXLH = float(opt('--maxlh', '150'))


def kind(p):
    if p['esummon']:
        return 'summon'
    return 'last' if p['n_leeks_h'] == 1 else 'leek'


R = []
for l in open(args[0]):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or kind(p) != KIND or p['life_h'] >= MAXLH:
        continue
    R.append((p['v'], p['self'] + p['mates'] + p['bulbs'], sum(p['yl'][H:]) + sum(p['yb'][H:]),
              sum(sum(p[s][H:]) for s in ('gs', 'go', 'ga', 'gb'))))
vs = sorted({r[0] for r in R})


def lsq(X, y):
    return np.linalg.lstsq(X, y, rcond=None)[0]


res = {'constante': {}, 'c + a·part (somme)': {}, 'ôtés c + a·part + donnés constante': {}}
for v in vs:
    tr = [r for r in R if r[0] != v]
    te = [r for r in R if r[0] == v]
    X = np.array([[1, r[1]] for r in tr])
    yt = np.array([r[2] + r[3] for r in tr])
    c0 = yt.mean()
    b = lsq(X, yt)
    bt = lsq(X, np.array([r[2] for r in tr]))
    g = np.mean([r[3] for r in tr])
    preds = {'constante': lambda r: c0, 'c + a·part (somme)': lambda r: b[0] + b[1] * r[1],
             'ôtés c + a·part + donnés constante': lambda r: bt[0] + g + bt[1] * r[1]}
    for name, f in preds.items():
        res[name][v] = sum((r[2] + r[3] - f(r)) ** 2 for r in te)
n = len(R)
for name, per in res.items():
    wins = sum(1 for v in vs if per[v] < res['constante'][v])
    print(f'{KIND} PVh<{MAXLH:g} : {name:38s} RMS hors version {math.sqrt(sum(per.values()) / n):7.1f}  mieux que la constante {wins}/{len(vs)}')
X = np.array([[1, r[1]] for r in R])
bt = lsq(X, np.array([r[2] for r in R]))
g = np.mean([r[3] for r in R])
print(f'  forme sur tout : ôtés {bt[0]:.1f} + {bt[1]:.3f} × part ; donnés {g:.1f} ; somme {bt[0] + g:.1f} + {bt[1]:.3f} × part')
