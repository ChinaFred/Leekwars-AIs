"""Fiche 179 : perte d'un de nos bulbes pendant la phase adverse (coups reçus jusqu'à son tour suivant, sans les ticks de ses anciens poisons,
au plus ses PV) contre le danger annoncé de sa case finale (ligne `[Book] chosen` de son tour).
Formes : 0,5 x E (règle actuelle), c x E (a priori mesuré), c(contexte) x E, c(type) x E, c x E / poireaux vivants de mon camp,
fraction apprise dans le combat sur nos bulbes (a priori c pesé w PV annoncés). c et w par moindres carrés, validation croisée par version.
python3 fit.py rows.jsonl [--min-version 15] [--min-e 1]"""
import json, sys, math, random, collections

args = sys.argv[1:]
MINV = int(args[args.index('--min-version') + 1]) if '--min-version' in args else 15
MINE = float(args[args.index('--min-e') + 1]) if '--min-e' in args else 1.0
ONLY = args[args.index('--only') + 1] if '--only' in args else None
rows = [json.loads(l) for l in open(args[0])]

def usable(r):
    return (r['E'] is not None and r.get('Lend') is not None and not r.get('ended') and r['planCell'] == r.get('cellEnd') and not r['causes']
            and not r['ownerDied'] and r['version'] >= MINV)

# Historique du combat : tours de nos bulbes dans l'ordre (pour la fraction apprise).
byfight = collections.defaultdict(list)
for r in rows:
    if usable(r): byfight[r['fold']].append(r)
data = []
for fold, lst in byfight.items():
    lst.sort(key=lambda r: (r['round'], r['id']))
    hist = []
    for r in lst:
        g = max(0.0, min(r['G'] - r['by'].get('ally', 0) - min(r['oldPoison'], r['poisonTicks']), r['Lend'] + r['H']))
        d = dict(v=r['version'], fold=fold, test=r['test'], solo=r['solo'], kind=r['kind'], E=r['E'], G=g, L=r['Lend'], died=r['died'],
                 leeks=max(1, r['alliesAlive']), hist=list(hist), r=r)
        if r['E'] >= MINE:
            if ONLY is None or (ONLY == 'test' and r['test']) or (ONLY == 'classe' and not r['test']):
                data.append(d)
        if r['E'] > 0: hist.append((g, r['E']))

print(f"tours de bulbe exposés (E >= {MINE:.0f}), case du plan, état sûr, invocateur vivant, version >= {MINV} : {len(data)} ; combats "
      f"{len(set(d['fold'] for d in data))} ; morts {sum(d['died'] for d in data)}")

def ls(sample, x):
    num = sum(x(d) * d['G'] for d in sample); den = sum(x(d) ** 2 for d in sample)
    return num / den if den > 0 else 0.0

def learned(d, c, w):
    g = sum(a for a, _ in d['hist']); e = sum(b for _, b in d['hist'])
    return (g + w * c) / (e + w) if e + w > 0 else c

def fit_learned(sample):
    c = ls(sample, lambda d: d['E'])
    best = None
    for w in (0, 50, 100, 200, 400, 800, 1600, 3200, 6400, 1e9):
        err = sum((learned(d, c, w) * d['E'] - d['G']) ** 2 for d in sample)
        if best is None or err < best[0]: best = (err, w)
    return (c, best[1])

def fit_klearned(sample):
    c = ls(sample, lambda d: d['E'])
    best = None
    for w in (100, 200, 400, 800, 1600, 3200, 6400, 12800):
        k = ls(sample, lambda d: learned(d, c, w) * d['E'])
        err = sum((k * learned(d, c, w) * d['E'] - d['G']) ** 2 for d in sample)
        if best is None or err < best[0]: best = (err, w, k)
    return (c, best[1], best[2])

def by(key):
    def fit(sample):
        groups = collections.defaultdict(list)
        for d in sample: groups[key(d)].append(d)
        glob = ls(sample, lambda d: d['E'])
        return collections.defaultdict(lambda: glob, {k: ls(v, lambda d: d['E']) for k, v in groups.items()})
    return fit

ctx = lambda d: 'seul' if d['solo'] else 'équipe'
FORMS = {
    '0,5 x E': (lambda s: None, lambda d, p: 0.5 * d['E']),
    'c x E': (lambda s: ls(s, lambda d: d['E']), lambda d, p: p * d['E']),
    'c(ctx) x E': (by(ctx), lambda d, p: p[ctx(d)] * d['E']),
    'c(type) x E': (by(lambda d: d['kind']), lambda d, p: p[d['kind']] * d['E']),
    'c x E / poireaux': (lambda s: ls(s, lambda d: d['E'] / d['leeks']), lambda d, p: p * d['E'] / d['leeks']),
    'appris (c, w)': (fit_learned, lambda d, p: learned(d, p[0], p[1]) * d['E']),
    'k x appris (c, w)': (lambda s: fit_klearned(s), lambda d, p: p[2] * learned(d, p[0], p[1]) * d['E']),
}

versions = sorted(set(d['v'] for d in data))
cv = {name: {} for name in FORMS}
params = {name: {} for name in FORMS}
for v in versions:
    train = [d for d in data if d['v'] != v]
    for name, (fit, pred) in FORMS.items():
        p = fit(train)
        params[name][v] = p
        for d in data:
            if d['v'] == v: cv[name][id(d)] = pred(d, p)

def report(title, keep):
    sel = [d for d in data if keep(d)]
    if not sel: return
    print(f"\n== {title} : n {len(sel)}, ΣG/ΣE {sum(d['G'] for d in sel) / max(1e-9, sum(d['E'] for d in sel)):.3f}, touchés {sum(d['G'] > 0.5 for d in sel)}")
    print(f"{'forme':22} {'biais':>8} {'RMSE':>8} {'MAE':>8} {'Σprévu/Σréel':>13}")
    for name in FORMS:
        errs = [cv[name][id(d)] - d['G'] for d in sel]
        n = len(errs)
        sp = sum(cv[name][id(d)] for d in sel); sg = sum(d['G'] for d in sel)
        print(f"{name:22} {sum(errs)/n:+8.1f} {math.sqrt(sum(e*e for e in errs)/n):8.1f} {sum(abs(e) for e in errs)/n:8.1f} {sp / max(1e-9, sg):13.2f}")

report("ensemble (validation croisée par version)", lambda d: True)
for c in ('seul', 'équipe'): report(c, lambda d, c=c: ctx(d) == c)
for t in (False, True): report('tests' if t else 'classés', lambda d, t=t: d['test'] == t)
for k in sorted(set(d['kind'] for d in data)): report(k, lambda d, k=k: d['kind'] == k)

print("\n== par version : n, ΣG/ΣE, RMSE de chaque forme (validation croisée)")
print("      " + " | ".join(f"{n:>14}" for n in FORMS))
for v in versions:
    sel = [d for d in data if d['v'] == v]
    line = []
    for name in FORMS:
        errs = [cv[name][id(d)] - d['G'] for d in sel]
        line.append(f"{math.sqrt(sum(e*e for e in errs)/len(errs)):6.1f};{sum(errs)/len(errs):+6.1f}")
    print(f"v{v:<3} n={len(sel):4d} G/E={sum(d['G'] for d in sel)/sum(d['E'] for d in sel):.3f} " + " | ".join(line))

print("\n== paramètres appris par pli")
for name in ('c x E', 'c x E / poireaux'):
    print(f"{name:22} " + " ".join(f"v{v}:{params[name][v]:.3f}" for v in versions))
print(f"{'c(ctx)':22} " + " ".join(f"v{v}:{params['c(ctx) x E'][v]['seul']:.3f}/{params['c(ctx) x E'][v]['équipe']:.3f}" for v in versions))
print(f"{'k appris':22} " + " ".join(f"v{v}:{params['k x appris (c, w)'][v][2]:.2f}/w{params['k x appris (c, w)'][v][1]:.0f}" for v in versions))
print(f"{'appris':22} " + " ".join(f"v{v}:{params['appris (c, w)'][v][0]:.3f}/w{params['appris (c, w)'][v][1]:.0f}" for v in versions))
print("\n== sur tout l'échantillon : c =", round(ls(data, lambda d: d['E']), 4), " ΣG/ΣE =", round(sum(d['G'] for d in data) / sum(d['E'] for d in data), 4),
      " par contexte :", {c: round(ls([d for d in data if ctx(d) == c], lambda d: d['E']), 4) for c in ('seul', 'équipe')},
      " par type :", {k: round(ls([d for d in data if d['kind'] == k], lambda d: d['E']), 4) for k in sorted(set(d['kind'] for d in data))})

def boot(a_name, b_name, keep=lambda d: True, B=2000):
    folds = collections.defaultdict(list)
    for d in data:
        if keep(d): folds[d['fold']].append(((cv[a_name][id(d)] - d['G']) ** 2, (cv[b_name][id(d)] - d['G']) ** 2))
    keys = list(folds)
    def stat(fs):
        sa = sum(x for f in fs for x, _ in folds[f]); sb = sum(y for f in fs for _, y in folds[f]); n = sum(len(folds[f]) for f in fs)
        return math.sqrt(sa / n) - math.sqrt(sb / n)
    base = stat(keys)
    rnd = random.Random(179)
    vals = sorted(stat([rnd.choice(keys) for _ in keys]) for _ in range(B))
    return base, vals[int(0.025 * B)], vals[int(0.975 * B)]
print("\n== bootstrap par combat (RMSE forme - RMSE référence ; < 0 : la forme est meilleure)")
for a_name, b_name in (('k x appris (c, w)', 'c x E'), ('c x E', '0,5 x E'), ('c(ctx) x E', 'c x E'), ('c(type) x E', 'c x E'), ('c x E / poireaux', 'c x E'), ('appris (c, w)', 'c x E')):
    for title, keep in (('tout', lambda d: True), ('seul', lambda d: d['solo']), ('équipe', lambda d: not d['solo'])):
        b, lo, hi = boot(a_name, b_name, keep)
        print(f"   {a_name:18} vs {b_name:8} {title:7} {b:+6.2f} [{lo:+6.2f} ; {hi:+6.2f}]")
