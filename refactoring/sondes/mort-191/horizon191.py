"""Fiche 191 : ce qu'un poireau ennemi VIVANT AU BORD DE L'HORIZON (début de son tour j = 3 après ma décision) ôte ensuite à mon équipe,
selon ses PV à ce moment (life_h). La mort vaut le saut de cette courbe en 0 : y(PV → 0+) − 0. Moindres carrés, validation croisée par
version. python3 -I horizon191.py pairs2.jsonl [--kind leek|last|summon] [--target team|leeks|bulbs] [--cap N] [--fe] [--ranked]
  --kind leek : pas le dernier poireau ennemi AU BORD DE L'HORIZON ; last : le dernier (sa mort finit le combat) ; summon : invocation.
  --fe : écarts à la moyenne des ennemis de la même décision (effets fixes : pas de constante)."""
import json, sys, collections, math
import numpy as np

H = 3
args = sys.argv[1:]


def opt(name, default):
    return args[args.index(name) + 1] if name in args else default


KIND, TARGET = opt('--kind', 'leek'), opt('--target', 'team')
CAP = int(opt('--cap', '0'))
FE = '--fe' in args
P = [json.loads(l) for l in open(args[0])]


def kind_of(p):
    if p['esummon']:
        return 'summon'
    return 'last' if p['n_leeks_h'] == 1 else 'leek'


def y_of(p):
    hi = None if CAP == 0 else H + CAP
    yl, yb = sum(p['yl'][H:hi]), sum(p['yb'][H:hi])
    return yl + yb if TARGET == 'team' else (yl if TARGET == 'leeks' else yb)


rows = []
for p in P:
    if p["killed_now"] or p["life_h"] is None or kind_of(p) != KIND or p["life_h"] >= float(opt("--maxlh", "1e9")):
        continue
    if '--ranked' in args and p['test']:
        continue
    nb = p['nturns_before']
    f = {'one': 1.0, 'part': p['self'] + p['mates'] + p['bulbs'], 'self': p['self'], 'mates': p['mates'], 'bulbs': p['bulbs'],
         'lh': p['life_h'], 'life': p['life'], 'dpt': p['past'] / nb if nb > 0 else 0.0,
         'nleeks': p['n_leeks_h'] or 0, 'rem': max(0, 64 - p['round'] - H), 'ours': p['ours_life_h'] or 0}
    f['lh_frac'] = p['life_h'] / p['max_life'] if p['max_life'] else 0.0
    rows.append([p['v'], f, y_of(p), p, (p['fight'], p['planner'], p['start'])])
if FE:
    g = collections.defaultdict(list)
    for r in rows:
        g[r[4]].append(r)
    keep = []
    for k, rs in g.items():
        if len(rs) < 2:
            continue
        keys = [k for k in rs[0][1] if k != 'one']
        mf = {k: sum(r[1][k] for r in rs) / len(rs) for k in keys}
        my = sum(r[2] for r in rs) / len(rs)
        for r in rs:
            f = {k: r[1][k] - mf[k] for k in keys}
            f['one'] = 0.0
            keep.append([r[0], f, r[2] - my, r[3], r[4]])
    rows = keep
versions = sorted({r[0] for r in rows})
ys = np.array([r[2] for r in rows])
print(f'ennemi {KIND} vivant au bord de l horizon, cible {TARGET}, au-delà {"jusqu à la fin" if CAP == 0 else f"{CAP} tours"}{", effets fixes" if FE else ""} : '
      f'{len(rows)} paires, {len({r[3]["fight"] for r in rows})} combats, versions {versions} ; y moyenne {ys.mean():.1f}, écart-type {ys.std():.1f}')
if not FE:
    print('  PV au bord de l horizon : n, PV moyens, y moyen, y médian, tours au-delà, y par tour, part moyenne, dpt moyen')
    edges = [0, 50, 100, 200, 300, 500, 800, 1200, 10 ** 9]
    for lo, hi in zip(edges, edges[1:]):
        sel = [r for r in rows if lo <= r[1]['lh'] < hi]
        if not sel:
            continue
        tb = [len(r[3]['yl']) - H for r in sel]
        print(f'   [{lo:5d} ; {hi if hi < 10 ** 9 else "∞":>5}) {len(sel):5d} {np.mean([r[1]["lh"] for r in sel]):7.0f} {np.mean([r[2] for r in sel]):8.1f} '
              f'{np.median([r[2] for r in sel]):7.1f} {np.mean(tb):6.1f} {sum(r[2] for r in sel) / max(1, sum(tb)):7.1f} '
              f'{np.mean([r[1]["part"] for r in sel]):7.1f} {np.mean([r[1]["dpt"] for r in sel]):7.1f}')
MODELS = [('0', []), ('constante', ['one']), ('b·PV (tour réel, base K)', ['life']), ('c + b·PV (tour réel)', ['one', 'life']), ('b·PVh', ['lh']), ('c + b·PVh', ['one', 'lh']), ('a·part + b·PVh', ['part', 'lh']),
          ('c + a·part + b·PVh', ['one', 'part', 'lh']), ('c + a·dpt + b·PVh', ['one', 'dpt', 'lh']),
          ('c + a·part + d·dpt + b·PVh', ['one', 'part', 'dpt', 'lh']), ('c + a·part', ['one', 'part']), ('c + a·dpt', ['one', 'dpt']),
          ('c + a·part + d·dpt', ['one', 'part', 'dpt']),
          ('c + a·part + b·PVh + n', ['one', 'part', 'lh', 'nleeks']), ('c + a·part + b·PVh + nos PV', ['one', 'part', 'lh', 'ours']),
          ('c + a·part + b·PVh + rem', ['one', 'part', 'lh', 'rem'])]
if FE:
    MODELS = [m for m in MODELS if 'one' not in m[1] or len(m[1]) > 1]
    MODELS = [(n.replace('c + ', ''), [k for k in fs if k != 'one']) for n, fs in MODELS if n != 'constante']


def fit(train, feats):
    if not feats:
        return np.zeros(0)
    X = np.array([[r[1][k] for k in feats] for r in train])
    y = np.array([r[2] for r in train])
    return np.linalg.lstsq(X, y, rcond=None)[0]


def pred(beta, feats, f):
    return float(sum(b * f[k] for b, k in zip(beta, feats)))


ref = None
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
    if name == ('0' if FE else 'constante'):
        ref = per
    full = fit(rows, feats)
    wins = '' if ref is None or ref is per else f'  mieux que {"0" if FE else "la constante"} dans {sum(1 for v in versions if per[v] < ref[v])}/{len(versions)}'
    spread = '' if not feats else ' [' + ' ; '.join(f'{k} {a:.3g}..{b:.3g}' for k, a, b in zip(feats, np.min(betas, axis=0), np.max(betas, axis=0))) + ']'
    print(f'  {name:30s} RMS hors version {math.sqrt(sse / n):8.1f}  tout : ' + ', '.join(f'{k} {b:.4g}' for k, b in zip(feats, full)) + spread + wins)
