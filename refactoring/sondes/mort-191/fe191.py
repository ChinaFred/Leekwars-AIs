"""Fiche 191, comparaison au même tour de décision (effets fixes) : entre poireaux ennemis vivants (pas le dernier) au même tour d'un de nos
poireaux, lequel ôte le plus à mon équipe au-delà de l'horizon ? Écarts à la moyenne de la décision, moindres carrés sans constante,
validation croisée par version. python3 -I fe191.py pairs.jsonl [--scope A|B] [--target team|leeks|bulbs] [--cap N] [--bins]"""
import json, sys, collections, math
import numpy as np

H = 3
args = sys.argv[1:]


def opt(name, default):
    return args[args.index(name) + 1] if name in args else default


SCOPE, TARGET = opt('--scope', 'B'), opt('--target', 'team')
CAP = int(opt('--cap', '0'))
P = [json.loads(l) for l in open(args[0])]


def y_of(p):
    hi = None if CAP == 0 else H + CAP
    yl, yb = sum(p['yl'][H:hi]), sum(p['yb'][H:hi])
    return yl + yb if TARGET == 'team' else (yl if TARGET == 'leeks' else yb)


groups = collections.defaultdict(list)
for p in P:
    if p['killed_now'] or p['esummon'] or p['last_leek']:
        continue
    if SCOPE == 'B' and p['after'] <= H:
        continue
    nb = p['nturns_before']
    f = {'part': p['self'] + p['mates'] + p['bulbs'], 'self': p['self'], 'mates': p['mates'], 'bulbs': p['bulbs'], 'life': p['life'],
         'dpt': p['past'] / nb if nb > 0 else 0.0, 'dpt3': p['past3'] / min(3, nb) if nb > 0 else 0.0}
    groups[(p['fight'], p['planner'], p['start'])].append((p['v'], f, y_of(p), p))
G = [g for g in groups.values() if len(g) >= 2]
rows = []
for g in G:
    keys = g[0][1].keys()
    mf = {k: sum(r[1][k] for r in g) / len(g) for k in keys}
    my = sum(r[2] for r in g) / len(g)
    for v, f, y, p in g:
        rows.append((v, {k: f[k] - mf[k] for k in keys}, y - my, p, f))
versions = sorted({r[0] for r in rows})
print(f'portée {SCOPE}, cible {TARGET}, au-delà {"jusqu à la fin" if CAP == 0 else f"{CAP} tours"} : {len(G)} décisions à 2 ennemis ou plus, '
      f'{len(rows)} paires, {len({r[3]["fight"] for r in rows})} combats, versions {versions}')
yd = np.array([r[2] for r in rows])
print(f'  écart à la moyenne de la décision : écart-type {yd.std():.1f}')
MODELS = [('0', []), ('PV', ['life']), ('part', ['part']), ('dpt', ['dpt']), ('dpt3', ['dpt3']), ('part + PV', ['part', 'life']),
          ('dpt + PV', ['dpt', 'life']), ('part + dpt', ['part', 'dpt']), ('part + PV + dpt', ['part', 'life', 'dpt']),
          ('self/mates/bulbs + PV', ['self', 'mates', 'bulbs', 'life'])]


def fit(train, feats):
    if not feats:
        return np.zeros(0)
    X = np.array([[r[1][k] for k in feats] for r in train])
    y = np.array([r[2] for r in train])
    return np.linalg.lstsq(X, y, rcond=None)[0]


def pred(beta, feats, f):
    return float(sum(b * f[k] for b, k in zip(beta, feats)))


zero = None
for name, feats in MODELS:
    sse, n, per, betas = 0.0, 0, {}, []
    for v in versions:
        train = [r for r in rows if r[0] != v]
        test = [r for r in rows if r[0] == v]
        beta = fit(train, feats)
        betas.append(beta)
        e = sum((r[2] - pred(beta, feats, r[1])) ** 2 for r in test)
        per[v] = e
        sse += e
        n += len(test)
    if name == '0':
        zero = per
    full = fit(rows, feats)
    wins = '' if name == '0' else f'  mieux que 0 dans {sum(1 for v in versions if per[v] < zero[v])}/{len(versions)} versions'
    spread = '' if not feats else ' [' + ' ; '.join(f'{k} {a:.3g}..{b:.3g}' for k, a, b in zip(feats, np.min(betas, axis=0), np.max(betas, axis=0))) + ']'
    print(f'  {name:24s} RMS hors version {math.sqrt(sse / n):8.1f}  tout : ' + ', '.join(f'{k} {b:.4g}' for k, b in zip(feats, full)) + spread + wins)
if '--bins' in args:
    # Linéarité : écart moyen de y par tranche d'écart de PV (au même tour de décision).
    print('\n  tranche d écart de PV : n, écart moyen de PV, écart moyen de y')
    edges = [-10 ** 9, -800, -400, -200, -50, 50, 200, 400, 800, 10 ** 9]
    for lo, hi in zip(edges, edges[1:]):
        sel = [r for r in rows if lo <= r[1]['life'] < hi]
        if sel:
            print(f'   [{lo:6d} ; {hi:6d}) {len(sel):5d} {np.mean([r[1]["life"] for r in sel]):8.1f} {np.mean([r[2] for r in sel]):8.1f}')
