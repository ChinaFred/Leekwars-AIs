"""Fiche 197 : la base de la prime d'un poireau ennemi qui n'est pas le dernier dépend-elle de sa force ? Même lecture que la 191 et la 192
(poireau vivant au bord de l'horizon, PVh < MAXLH : ce qu'il ôte à mon équipe et donne à son camp à ses tours j >= 3). Traits de force lus
sur son équipement (cap197.py) : dcap (dégâts par tour), level, maxlife ; observés : dpt (dégâts par tour passés sur mon équipe).
Chaque modèle : ôtés ~ traits A, donnés ~ traits B, ajustés séparément puis sommés (comme sum192.py), ou ajustés sur la somme (« somme »).
Validation croisée par version (chaque version prédite par l'ajustement sur les autres) ; k/n : versions où le modèle bat la référence
(la forme actuelle, ôtés c + a·part, donnés constante = 434 + 0,19 × part).
python3 -I fit197.py pairs5.jsonl [--maxlh 150] [--kind leek] [--minv 15] [--boot N]"""
import json, sys, math, random
import numpy as np

H = 3
args = sys.argv[1:]


def opt(n, d):
    return args[args.index(n) + 1] if n in args else d


KIND = opt('--kind', 'leek')
MAXLH = float(opt('--maxlh', '150'))
MINV = int(opt('--minv', '0'))
BOOT = int(opt('--boot', '0'))


def kind(p):
    if p['esummon']:
        return 'summon'
    return 'last' if p['n_leeks_h'] == 1 else 'leek'


R = []
for l in open(args[0]):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or kind(p) != KIND or p['life_h'] >= MAXLH or p['v'] < MINV:
        continue
    nb = p['nturns_before']
    f = {'one': 1.0, 'part': p['self'] + p['mates'] + p['bulbs'], 'dcap': p['dcap'], 'level': p['level'], 'maxlife': p['maxlife'],
         'dpt': p['past'] / nb if nb > 0 else 0.0, 'lh': p['life_h'], 'hcap': p.get('hcap', 0.0) + p.get('scap', 0.0),
         'gpt': p['gpast'] / nb if nb > 0 else 0.0}
    f['out'] = f['dcap'] + f['hcap']
    yo = sum(p['yl'][H:]) + sum(p['yb'][H:])
    yg = sum(sum(p[s][H:]) for s in ('gs', 'go', 'ga', 'gb'))
    R.append({'v': p['v'], 'fight': p['fight'], 'f': f, 'yo': yo, 'yg': yg, 'p': p})
vs = sorted({r['v'] for r in R})
print(f'{KIND} presque mort au bord de l horizon (PVh < {MAXLH:g}), versions >= {MINV} : {len(R)} paires, {len({r["fight"] for r in R})} combats, '
      f'versions {vs} ; ôtés moyen {np.mean([r["yo"] for r in R]):.1f}, donnés moyen {np.mean([r["yg"] for r in R]):.1f}')


def lsq(rows, feats, key):
    if not feats:
        return np.zeros(0)
    X = np.array([[r['f'][k] for k in feats] for r in rows])
    y = np.array([r[key] if key != 'sum' else r['yo'] + r['yg'] for r in rows])
    return np.linalg.lstsq(X, y, rcond=None)[0]


def pred(beta, feats, f):
    return float(sum(b * f[k] for b, k in zip(beta, feats)))


# (nom, traits des ôtés, traits des donnés) ; donnés None : modèle ajusté sur la somme avec les traits des ôtés.
MODELS = [
    ('constante (somme)', ['one'], None),
    ('ACTUELLE : ôtés c+a·part, donnés c', ['one', 'part'], ['one']),
    ('ôtés c+a·part+d·dcap, donnés c', ['one', 'part', 'dcap'], ['one']),
    ('ôtés a·part+d·dcap, donnés c', ['part', 'dcap'], ['one']),
    ('ôtés c+d·dcap, donnés c', ['one', 'dcap'], ['one']),
    ('ôtés d·dcap, donnés c', ['dcap'], ['one']),
    ('ôtés c+a·part+l·level, donnés c', ['one', 'part', 'level'], ['one']),
    ('ôtés a·part+l·level, donnés c', ['part', 'level'], ['one']),
    ('ôtés c+a·part+m·maxlife, donnés c', ['one', 'part', 'maxlife'], ['one']),
    ('ôtés c+a·part+o·dpt, donnés c', ['one', 'part', 'dpt'], ['one']),
    ('ôtés c+a·part, donnés c+l·level', ['one', 'part'], ['one', 'level']),
    ('ôtés c+a·part, donnés c+m·maxlife', ['one', 'part'], ['one', 'maxlife']),
    ('ôtés c+a·part, donnés c+h·gcap', ['one', 'part'], ['one', 'hcap']),
    ('ôtés c+a·part+d·dcap, donnés c+l·level', ['one', 'part', 'dcap'], ['one', 'level']),
    ('somme c+a·part', ['one', 'part'], None),
    ('somme c+a·part+d·dcap', ['one', 'part', 'dcap'], None),
    ('somme a·part+d·dcap', ['part', 'dcap'], None),
    ('somme c+d·dcap', ['one', 'dcap'], None),
    ('somme c+a·part+l·level', ['one', 'part', 'level'], None),
    ('somme a·part+l·level', ['part', 'level'], None),
    ('somme c+l·level', ['one', 'level'], None),
    ('somme c+a·part+m·maxlife', ['one', 'part', 'maxlife'], None),
    ('somme a·part+m·maxlife', ['part', 'maxlife'], None),
    ('somme m·maxlife', ['maxlife'], None),
    ('somme l·level', ['level'], None),
    ('somme d·dcap', ['dcap'], None),
    ('somme o·out', ['out'], None),
    ('somme c+o·out', ['one', 'out'], None),
    ('somme a·part+m·maxlife (déjà)', ['part', 'maxlife'], None),
    ('ôtés a·part+m·maxlife, donnés g·maxlife', ['part', 'maxlife'], ['maxlife']),
    ('ôtés m·maxlife, donnés g·maxlife', ['maxlife'], ['maxlife']),
    ('ôtés a·part+l·level, donnés g·level', ['part', 'level'], ['level']),
    ('ôtés d·dcap, donnés g·maxlife', ['dcap'], ['maxlife']),
    ('ôtés d·dcap, donnés h·gcap', ['dcap'], ['hcap']),
    ('ôtés c+a·part, donnés g·maxlife', ['one', 'part'], ['maxlife']),
    ('ôtés c+a·part, donnés g·level', ['one', 'part'], ['level']),
]
if '--models' in args:
    want = set(opt('--models', '').split('|'))
    MODELS = [m for m in MODELS if m[0] in want or m[0].startswith('ACTUELLE') or m[0].startswith('constante')]


def fitted(train, fa, fg):
    if fg is None:
        b = lsq(train, fa, 'sum')
        return lambda f: pred(b, fa, f), (b, None)
    ba, bg = lsq(train, fa, 'yo'), lsq(train, fg, 'yg')
    return lambda f: pred(ba, fa, f) + pred(bg, fg, f), (ba, bg)


def cv(rows, fa, fg):
    per = {}
    for v in vs:
        tr = [r for r in rows if r['v'] != v]
        te = [r for r in rows if r['v'] == v]
        if not te or not tr:
            continue
        f, _ = fitted(tr, fa, fg)
        per[v] = sum((r['yo'] + r['yg'] - f(r['f'])) ** 2 for r in te)
    return per


res = {}
for name, fa, fg in MODELS:
    res[name] = cv(R, fa, fg)
ref = res[MODELS[1][0]]
cst = res[MODELS[0][0]]
n = len(R)
for name, fa, fg in MODELS:
    per = res[name]
    _, (ba, bg) = fitted(R, fa, fg)
    form = 'ôtés ' + ', '.join(f'{k} {b:.4g}' for k, b in zip(fa, ba)) + ('' if bg is None else ' ; donnés ' + ', '.join(f'{k} {b:.4g}' for k, b in zip(fg, bg)))
    kr = sum(1 for v in per if per[v] < ref[v])
    kc = sum(1 for v in per if per[v] < cst[v])
    print(f'  {name:42s} RMS hors version {math.sqrt(sum(per.values()) / n):7.1f}  bat l actuelle {kr}/{len(per)}, la constante {kc}/{len(per)}  | {form}')
if BOOT > 0:
    fights = sorted({r['fight'] for r in R})
    by = {}
    for r in R:
        by.setdefault(r['fight'], []).append(r)
    rnd = random.Random(197)
    for name, fa, fg in MODELS[1:]:
        bs = []
        for _ in range(BOOT):
            rows = [r for fid in (rnd.choice(fights) for _ in fights) for r in by[fid]]
            _, (ba, bg) = fitted(rows, fa, fg)
            bs.append(list(ba) + ([] if bg is None else list(bg)))
        bs = np.array(bs)
        keys = fa + ([] if fg is None else [k + '(donnés)' for k in fg])
        print(f'  IC95 {name:42s} ' + ' ; '.join(f'{k} [{np.percentile(bs[:, i], 2.5):.3g} ; {np.percentile(bs[:, i], 97.5):.3g}]' for i, k in enumerate(keys)))
