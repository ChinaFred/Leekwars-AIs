"""Fiche 197 : robustesse des formes de la base (fit197.py) : pour plusieurs lectures (seuil PVh des presque morts, fenêtre après l'horizon,
versions), erreur hors version (RMS et erreur absolue moyenne) de chaque forme, versions où elle bat la forme actuelle, et intervalle à 95 %
de l'écart de RMS hors version (forme − actuelle) par combats rééchantillonnés (prédictions hors version fixées).
python3 -I robust197.py pairs6.jsonl [--boot 2000] [--dedup]"""
import json, sys, math, random
import numpy as np

H = 3
args = sys.argv[1:]
BOOT = int(args[args.index('--boot') + 1]) if '--boot' in args else 1000
DEDUP = '--dedup' in args
P = [json.loads(l) for l in open(args[0])]

MODELS = [
    ('actuelle 159+0,19·part | 275', ['one', 'part'], ['one']),
    ('constante | constante', ['one'], ['one']),
    ('d·dcap | c', ['dcap'], ['one']),
    ('c+d·dcap | c', ['one', 'dcap'], ['one']),
    ('a·part+d·dcap | c', ['part', 'dcap'], ['one']),
    ('c+a·part+d·dcap | c', ['one', 'part', 'dcap'], ['one']),
    ('c+a·part+l·level | c', ['one', 'part', 'level'], ['one']),
    ('c+a·part+o·dpt | c', ['one', 'part', 'dpt'], ['one']),
    ('d·dcap | h·gcap', ['dcap'], ['hcap']),
    ('somme o·(dcap+gcap)', ['out'], None),
    ('somme l·level', ['level'], None),
    ('c+a·part | g·level', ['one', 'part'], ['level']),
    ('somme c+b·ln(level)', ['one', 'llevel'], None),
    ('somme c+a·part+b·ln(level)', ['one', 'part', 'llevel'], None),
    ('c+a·part+b·ln(level) | c+g·ln(level)', ['one', 'part', 'llevel'], ['one', 'llevel']),
    ('c+a·part | c+g·ln(level)', ['one', 'part'], ['one', 'llevel']),
    ('c+a·part+b·ln(level) | c', ['one', 'part', 'llevel'], ['one']),
    ('somme c+a·part+b·ln(maxlife)', ['one', 'part', 'lmax'], None),
    ('somme c+a·part+b·sat(level/50)', ['one', 'part', 'sat'], None),
    ('diag. groupes niveau<30 : c+a·part | c', ['one', 'part', 'w30'], ['one', 'w30']),
    ('diag. groupes niveau<46 : c+a·part | c', ['one', 'part', 'w46'], ['one', 'w46']),
    ('diag. groupes niveau<60 : c+a·part | c', ['one', 'part', 'w60'], ['one', 'w60']),
]


def rows_of(maxlh, cap, vmax, vmin=0):
    R = []
    hi = None if cap == 0 else H + cap
    for p in P:
        if p['killed_now'] or p['life_h'] is None or p['esummon'] or p['n_leeks_h'] == 1 or p['life_h'] >= maxlh:
            continue
        if not (vmin <= p['v'] <= vmax):
            continue
        nb = p['nturns_before']
        f = {'one': 1.0, 'part': p['self'] + p['mates'] + p['bulbs'], 'dcap': p['dcap'], 'level': p['level'],
             'dpt': p['past'] / nb if nb > 0 else 0.0, 'hcap': p.get('hcap', 0.0) + p.get('scap', 0.0)}
        f['out'] = f['dcap'] + f['hcap']
        f['llevel'] = math.log(max(1, p['level']))
        f['lmax'] = math.log(max(1, p['maxlife']))
        f['sat'] = 1 - math.exp(-p['level'] / 50)
        for L in (30, 46, 60):
            f[f'w{L}'] = 1.0 if p['level'] < L else 0.0
        R.append({'v': p['v'], 'fight': p['fight'], 'f': f, 'yo': sum(p['yl'][H:hi]) + sum(p['yb'][H:hi]),
                  'yg': sum(sum(p[s][H:hi]) for s in ('gs', 'go', 'ga', 'gb')), 'key': (p['fight'], p['e'], p['round'])})
    if DEDUP:
        # Une paire par (combat, ennemi, manche) : les planificateurs d'une même manche voient le même avenir de l'ennemi.
        g = {}
        for r in R:
            g.setdefault(r['key'], []).append(r)
        R = []
        for rs in g.values():
            f = {k: sum(r['f'][k] for r in rs) / len(rs) for k in rs[0]['f']}
            R.append({'v': rs[0]['v'], 'fight': rs[0]['fight'], 'f': f, 'yo': sum(r['yo'] for r in rs) / len(rs), 'yg': sum(r['yg'] for r in rs) / len(rs)})
    return R


def lsq(rows, feats, key):
    X = np.array([[r['f'][k] for k in feats] for r in rows])
    y = np.array([r['yo'] + r['yg'] if key == 'sum' else r[key] for r in rows])
    return np.linalg.lstsq(X, y, rcond=None)[0]


def predictor(train, fa, fg):
    if fg is None:
        b = lsq(train, fa, 'sum')
        return lambda f: sum(x * f[k] for x, k in zip(b, fa))
    ba, bg = lsq(train, fa, 'yo'), lsq(train, fg, 'yg')
    return lambda f: sum(x * f[k] for x, k in zip(ba, fa)) + sum(x * f[k] for x, k in zip(bg, fg))


def oos(R, fa, fg):
    """Prédiction hors version de chaque paire."""
    vs = sorted({r['v'] for r in R})
    out = [None] * len(R)
    for v in vs:
        tr = [r for r in R if r['v'] != v]
        pr = predictor(tr, fa, fg)
        for i, r in enumerate(R):
            if r['v'] == v:
                out[i] = pr(r['f'])
    return out


rnd = random.Random(197)
for maxlh, cap, vmax, vmin in [(150, 0, 39, 0), (150, 0, 99, 0), (100, 0, 99, 0), (200, 0, 99, 0), (300, 0, 99, 0), (150, 6, 99, 0), (150, 6, 39, 0),
                               (200, 6, 99, 0)]:
    R = rows_of(maxlh, cap, vmax, vmin)
    vs = sorted({r['v'] for r in R})
    y = np.array([r['yo'] + r['yg'] for r in R])
    fights = sorted({r['fight'] for r in R})
    idx = {fid: [i for i, r in enumerate(R) if r['fight'] == fid] for fid in fights}
    print(f'PVh < {maxlh}, fenêtre {"toute" if cap == 0 else f"{cap} tours"}, versions {vmin}..{vmax} : {len(R)} paires, {len(fights)} combats, '
          f'{len(vs)} versions ; y moyen {y.mean():.0f}')
    base = None
    for name, fa, fg in MODELS:
        pred = np.array(oos(R, fa, fg))
        err = (y - pred) ** 2
        if base is None:
            base = err
            base_abs = np.abs(y - pred)
        kv = sum(1 for v in vs if sum(err[i] for i, r in enumerate(R) if r['v'] == v) < sum(base[i] for i, r in enumerate(R) if r['v'] == v))
        diffs = []
        for _ in range(BOOT):
            pick = [i for fid in (rnd.choice(fights) for _ in fights) for i in idx[fid]]
            diffs.append(math.sqrt(err[pick].mean()) - math.sqrt(base[pick].mean()))
        lo, hi = np.percentile(diffs, [2.5, 97.5])
        print(f'  {name:30s} RMS {math.sqrt(err.mean()):7.1f}  EAM {np.abs(y - pred).mean():6.1f}  bat l actuelle {kv}/{len(vs)}  '
              f'écart RMS {math.sqrt(err.mean()) - math.sqrt(base.mean()):+6.1f} [{lo:+.1f} ; {hi:+.1f}]')
