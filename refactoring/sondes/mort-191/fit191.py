"""Fiche 191, ajustement : PV qu'un ennemi vivant ôte à mon équipe au-delà de l'horizon (ses tours j >= 3 après ma décision), régressés par
moindres carrés sur ses traits au tour de ma décision ; validation croisée par version (chaque version prédite par le modèle ajusté sur les
autres). python3 -I fit191.py pairs.jsonl [--scope A|B] [--kind leek|last|summon] [--target team|leeks|bulbs] [--cap N] [--ranked]
  scope A : ennemi vivant à ma décision, non tué à mon tour (0 au-delà s'il meurt dans l'horizon) ;
  scope B : ennemi qui passe l'horizon (il commence son tour j = 3).
  kind : poireau ennemi qui n'est pas le dernier, dernier poireau ennemi, invocation.
  cap N : au-delà limité à ses N tours suivants (j = 3 .. 3 + N − 1) ; défaut : jusqu'à la fin du combat."""
import json, sys, collections, math
import numpy as np

H = 3
args = sys.argv[1:]


def opt(name, default):
    return args[args.index(name) + 1] if name in args else default


SCOPE, KIND, TARGET = opt('--scope', 'B'), opt('--kind', 'leek'), opt('--target', 'team')
CAP = int(opt('--cap', '0'))
P = [json.loads(l) for l in open(args[0])]


def kind_of(p):
    return 'summon' if p['esummon'] else ('last' if p['last_leek'] else 'leek')


def y_of(p):
    hi = None if CAP == 0 else H + CAP
    yl, yb = sum(p['yl'][H:hi]), sum(p['yb'][H:hi])
    return yl + yb if TARGET == 'team' else (yl if TARGET == 'leeks' else yb)


rows = []
for p in P:
    if p['killed_now'] or kind_of(p) != KIND:
        continue
    if '--ranked' in args and p['test']:
        continue
    if SCOPE == 'B' and p['after'] <= H:
        continue
    nb = p['nturns_before']
    f = {
        'one': 1.0,
        'self': p['self'], 'mates': p['mates'], 'bulbs': p['bulbs'],
        'part': p['self'] + p['mates'] + p['bulbs'],
        'partL': p['self'] + p['mates'],
        'life': p['life'],
        'dpt': p['past'] / nb if nb > 0 else 0.0,
        'dpt3': p['past3'] / min(3, nb) if nb > 0 else 0.0,
        'nleeks': p['n_leeks'],
        'rem': max(0, 64 - p['round'] - H),
        'inv': 1.0 / p['n_leeks'],
    }
    f['dpt_rem'] = f['dpt'] * f['rem']
    f['part_rem'] = f['part'] * f['rem']
    rows.append((p['v'], f, y_of(p), p))
versions = sorted({r[0] for r in rows})
print(f'portée {SCOPE}, ennemi {KIND}, cible {TARGET}, au-delà {"jusqu à la fin" if CAP == 0 else f"{CAP} tours"} : {len(rows)} paires, '
      f'{len({r[3]["fight"] for r in rows})} combats, versions {versions}')
ys = np.array([r[2] for r in rows])
print(f'  y moyenne {ys.mean():.1f}, médiane {np.median(ys):.1f}, écart-type {ys.std():.1f}')

MODELS = [
    ('0', []),
    ('constante', ['one']),
    ('a·part', ['part']),
    ('a·dpt', ['dpt']),
    ('a·dpt3', ['dpt3']),
    ('a·PV', ['life']),
    ('c + a·part', ['one', 'part']),
    ('c + a·dpt', ['one', 'dpt']),
    ('c + a·PV', ['one', 'life']),
    ('a·part + b·PV', ['part', 'life']),
    ('a·dpt + b·PV', ['dpt', 'life']),
    ('c + part + PV', ['one', 'part', 'life']),
    ('c + dpt + PV', ['one', 'dpt', 'life']),
    ('c + part + dpt', ['one', 'part', 'dpt']),
    ('c + part + PV + dpt + n', ['one', 'part', 'life', 'dpt', 'nleeks']),
    ('c + self/mates/bulbs + PV + dpt + n', ['one', 'self', 'mates', 'bulbs', 'life', 'dpt', 'nleeks']),
    ('c + part + PV + dpt + n + rem', ['one', 'part', 'life', 'dpt', 'nleeks', 'rem']),
    ('a·dpt·rem', ['dpt_rem']),
    ('a·part·rem', ['part_rem']),
]


def fit(train, feats):
    if not feats:
        return np.zeros(0)
    X = np.array([[f[k] for k in feats] for _, f, _, _ in train])
    y = np.array([y for _, _, y, _ in train])
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    return beta


def pred(beta, feats, f):
    return float(sum(b * f[k] for b, k in zip(beta, feats)))


base_err = None
for name, feats in MODELS:
    sse, n = 0.0, 0
    per = {}
    betas = []
    for v in versions:
        train = [r for r in rows if r[0] != v]
        test = [r for r in rows if r[0] == v]
        beta = fit(train, feats)
        betas.append(beta)
        e = sum((y - pred(beta, feats, f)) ** 2 for _, f, y, _ in test)
        per[v] = (e, len(test))
        sse += e
        n += len(test)
    mse = sse / max(1, n)
    full = fit(rows, feats)
    if name == 'constante':
        base_err = per
    better = ''
    if base_err is not None and name not in ('0', 'constante'):
        wins = sum(1 for v in versions if per[v][0] < base_err[v][0])
        better = f'  mieux que la constante dans {wins}/{len(versions)} versions'
    spread = ''
    if feats:
        lo = np.min(np.array(betas), axis=0)
        hi = np.max(np.array(betas), axis=0)
        spread = ' [' + ' ; '.join(f'{k} {a:.3g}..{b:.3g}' for k, a, b in zip(feats, lo, hi)) + ']'
    coef = ', '.join(f'{k} {b:.4g}' for k, b in zip(feats, full))
    print(f'  {name:36s} RMS hors version {math.sqrt(mse):8.1f}  tout : {coef}{spread}{better}')
