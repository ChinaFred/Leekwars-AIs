"""Fiche 197 : le saut à la mort dépend-il de la force, à PV donnés ? Poireau ennemi (pas le dernier) vivant au bord de l'horizon, tous PVh
(ou PVh < MAXLH) ; y = ôtés + donnés au-delà de l'horizon. Formes avec PVh (la pente sur les PV est ce que paie déjà le terme d'attaque,
fiche 191) : la base est la valeur en PVh -> 0 (c + a·part + d·dcap…). Interaction dcap×PVh : la durée de vie qui reste multiplie la force.
Validation croisée par version, écart de RMS par combats rééchantillonnés.
python3 -I jump197.py pairs6.jsonl [--maxlh N] [--cap N] [--vmax N] [--boot N]"""
import json, sys, math, random
import numpy as np

H = 3
args = sys.argv[1:]


def opt(n, d):
    return args[args.index(n) + 1] if n in args else d


MAXLH, CAP, VMAX, BOOT = float(opt('--maxlh', '1e9')), int(opt('--cap', '0')), int(opt('--vmax', '99')), int(opt('--boot', '500'))
hi = None if CAP == 0 else H + CAP
R = []
for l in open(args[0]):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or p['esummon'] or p['n_leeks_h'] == 1 or p['life_h'] >= MAXLH or p['v'] > VMAX:
        continue
    nb = p['nturns_before']
    f = {'one': 1.0, 'part': p['self'] + p['mates'] + p['bulbs'], 'dcap': p['dcap'], 'level': p['level'], 'lh': p['life_h'],
         'gcap': p.get('hcap', 0.0) + p.get('scap', 0.0), 'dpt': p['past'] / nb if nb > 0 else 0.0}
    f['dcap_lh'] = f['dcap'] * f['lh'] / 1000
    f['gcap_lh'] = f['gcap'] * f['lh'] / 1000
    f['level_lh'] = f['level'] * f['lh'] / 1000
    R.append({'v': p['v'], 'fight': p['fight'], 'f': f, 'y': sum(p['yl'][H:hi]) + sum(p['yb'][H:hi]) + sum(sum(p[s][H:hi]) for s in ('gs', 'go', 'ga', 'gb'))})
MODELS = [('c + a·part + b·PVh (191)', ['one', 'part', 'lh']),
          ('+ d·dcap', ['one', 'part', 'lh', 'dcap']),
          ('+ l·level', ['one', 'part', 'lh', 'level']),
          ('+ d·dcap + h·gcap', ['one', 'part', 'lh', 'dcap', 'gcap']),
          ('+ o·dpt', ['one', 'part', 'lh', 'dpt']),
          ('+ d·dcap + e·dcap×PVh', ['one', 'part', 'lh', 'dcap', 'dcap_lh']),
          ('+ d·dcap + h·gcap + interactions', ['one', 'part', 'lh', 'dcap', 'gcap', 'dcap_lh', 'gcap_lh']),
          ('a·part + d·dcap + h·gcap + interactions (sans c)', ['part', 'lh', 'dcap', 'gcap', 'dcap_lh', 'gcap_lh']),
          ('+ l·level + level×PVh', ['one', 'part', 'lh', 'level', 'level_lh'])]
vs = sorted({r['v'] for r in R})
y = np.array([r['y'] for r in R])
fights = sorted({r['fight'] for r in R})
idx = {fid: [i for i, r in enumerate(R) if r['fight'] == fid] for fid in fights}
print(f'poireau pas le dernier, vivant au bord de l horizon, PVh < {MAXLH:g}, fenêtre {"toute" if CAP == 0 else CAP}, versions <= {VMAX} : '
      f'{len(R)} paires, {len(fights)} combats, {len(vs)} versions ; y moyen {y.mean():.0f}')


def fit(rows, feats):
    X = np.array([[r['f'][k] for k in feats] for r in rows])
    return np.linalg.lstsq(X, np.array([r['y'] for r in rows]), rcond=None)[0]


rnd = random.Random(197)
base = None
for name, feats in MODELS:
    pred = np.zeros(len(R))
    for v in vs:
        b = fit([r for r in R if r['v'] != v], feats)
        for i, r in enumerate(R):
            if r['v'] == v:
                pred[i] = sum(x * r['f'][k] for x, k in zip(b, feats))
    err = (y - pred) ** 2
    if base is None:
        base = err
    kv = sum(1 for v in vs if sum(err[i] for i, r in enumerate(R) if r['v'] == v) < sum(base[i] for i, r in enumerate(R) if r['v'] == v))
    d = []
    for _ in range(BOOT):
        pick = [i for fid in (rnd.choice(fights) for _ in fights) for i in idx[fid]]
        d.append(math.sqrt(err[pick].mean()) - math.sqrt(base[pick].mean()))
    lo, up = np.percentile(d, [2.5, 97.5])
    full = fit(R, feats)
    print(f'  {name:48s} RMS {math.sqrt(err.mean()):7.1f}  bat la 191 {kv}/{len(vs)}  écart {math.sqrt(err.mean()) - math.sqrt(base.mean()):+6.1f} [{lo:+.1f} ; {up:+.1f}]  | '
          + ', '.join(f'{k} {x:.4g}' for k, x in zip(feats, full)))
