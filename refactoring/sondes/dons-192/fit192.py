"""Fiche 192 : ce qu'un ennemi VIVANT AU BORD DE L'HORIZON (début de son tour j = 3 après ma décision) ôte à mon équipe et DONNE à son
camp ensuite, selon ses traits. Même lecture que horizon191.py (saut quand ses PV tendent vers 0), cible y au choix.
python3 -I fit192.py pairs3.jsonl [--kind leek|last|summon] [--y yl+yb+gs+go+ga+gb] [--maxlh N] [--cap N] [--ranked] [--fe]
  y : somme des séries choisies au-delà de l'horizon (j >= 3) : yl, yb (ôtés, 191), gs, go (soins à soi, aux autres), ga (boucliers),
      gb (boosts), iv (ses invocations : ôtés + donnés), gae (boucliers estimés, sous-ensemble de ga)."""
import json, sys, collections, math
import numpy as np

H = 3
args = sys.argv[1:]


def opt(name, default):
    return args[args.index(name) + 1] if name in args else default


KIND = opt('--kind', 'leek')
SERIES = opt('--y', 'gs+go+ga+gb').split('+')
CAP = int(opt('--cap', '0'))
MAXLH = float(opt('--maxlh', '1e9'))
FE = '--fe' in args
P = [json.loads(l) for l in open(args[0])]


def kind_of(p):
    if p['esummon']:
        return 'summon'
    return 'last' if p['n_leeks_h'] == 1 else 'leek'


def y_of(p):
    hi = None if CAP == 0 else H + CAP
    return sum(sum(p[s][H:hi]) for s in SERIES)


rows = []
for p in P:
    if p['killed_now'] or p['life_h'] is None or kind_of(p) != KIND or p['life_h'] >= MAXLH:
        continue
    if '--ranked' in args and p['test']:
        continue
    nb = p['nturns_before']
    f = {'one': 1.0, 'part': p['self'] + p['mates'] + p['bulbs'], 'lh': p['life_h'], 'life': p['life'],
         'dpt': p['past'] / nb if nb > 0 else 0.0, 'gpt': p['gpast'] / nb if nb > 0 else 0.0,
         'ivpt': p['ivpast'] / nb if nb > 0 else 0.0, 'nleeks': p['n_leeks_h'] or 0, 'hcap': p.get('hcap', 0.0), 'scap': p.get('scap', 0.0),
         'gcap': p.get('hcap', 0.0) + p.get('scap', 0.0)}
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
print(f'{KIND} vivant au bord de l horizon, PVh < {MAXLH:g}, y = {"+".join(SERIES)}, au-delà {"jusqu à la fin" if CAP == 0 else f"{CAP} tours"}'
      f'{", effets fixes" if FE else ""} : {len(rows)} paires, {len({r[3]["fight"] for r in rows})} combats, versions {versions} ; '
      f'y moyenne {ys.mean():.1f}, médiane {np.median(ys):.1f}, écart-type {ys.std():.1f}, part de y > 0 {np.mean(ys > 0):.2f}')
if not FE:
    print('  PV au bord de l horizon : n, y moyen, y médian, part > 0, part moyenne, gpt moyen')
    edges = [0, 50, 100, 150, 200, 300, 500, 800, 1200, 10 ** 9]
    for lo, hi in zip(edges, edges[1:]):
        sel = [r for r in rows if lo <= r[1]['lh'] < hi]
        if not sel:
            continue
        print(f'   [{lo:5d} ; {hi if hi < 10 ** 9 else "∞":>5}) {len(sel):5d} {np.mean([r[2] for r in sel]):8.1f} {np.median([r[2] for r in sel]):7.1f} '
              f'{np.mean([r[2] > 0 for r in sel]):5.2f} {np.mean([r[1]["part"] for r in sel]):7.1f} {np.mean([r[1]["gpt"] for r in sel]):7.1f}')
MODELS = [('0', []), ('constante', ['one']), ('a·part', ['part']), ('c + a·part', ['one', 'part']), ('c + b·PVh', ['one', 'lh']),
          ('c + a·part + b·PVh', ['one', 'part', 'lh']), ('c + g·gpt', ['one', 'gpt']), ('g·gpt', ['gpt']),
          ('c + a·part + g·gpt', ['one', 'part', 'gpt']), ('a·part + g·gpt', ['part', 'gpt']),
          ('c + a·part + d·dpt', ['one', 'part', 'dpt']), ('c + a·part + g·gpt + d·dpt', ['one', 'part', 'gpt', 'dpt']),
          ('c + a·part + n', ['one', 'part', 'nleeks']), ('c + i·ivpt', ['one', 'ivpt']), ('c + a·part + i·ivpt', ['one', 'part', 'ivpt']),
          ('c + h·gcap', ['one', 'gcap']), ('h·gcap', ['gcap']), ('c + h·hcap + s·scap', ['one', 'hcap', 'scap']),
          ('c + a·part + h·gcap', ['one', 'part', 'gcap']), ('a·part + h·gcap', ['part', 'gcap'])]
if '--models' in args:
    want = opt('--models', '').split(',')
    MODELS = [m for m in MODELS if m[0] in want or m[0] in ('0', 'constante')]
if FE:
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
        if not train:
            continue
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
    print(f'  {name:28s} RMS hors version {math.sqrt(sse / max(1, n)):8.1f}  tout : ' + ', '.join(f'{k} {b:.4g}' for k, b in zip(feats, full)) + spread + wins)
