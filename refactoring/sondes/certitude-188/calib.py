"""Fiche 186 : calibration de la chance de tuer P de l'enchaînement choisi (crochet __chain186), aux tours simulés k = 0, 1, 2, contre les
morts réelles (realturns.mjs), quand le combat a joué la même ligne au tour réel r + k (items du combo lancés, cible touchée, vivante au début).
python3 -I calib.py <real.jsonl> <côté> <bench.jsonl>... [--sure]"""
import json, sys, collections, statistics

args = [a for a in sys.argv[1:] if not a.startswith('--')]
real_path, side, paths = args[0], args[1], args[2:]
real = {}
for line in open(real_path):
    r = json.loads(line)
    real[r['fight']] = r
rows = []  # (version, k, p, died, kind, fight, leek, round, target)
seen = collections.Counter()
for path in paths:
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s or u['fight'] not in real:
            continue
        R = real[u['fight']]
        by = {}
        for t in R['turns']:
            by.setdefault((t['entity'], t['round']), t)
        for t in s['turns']:
            if t['bulb'] or t['causes'] or t['error'] or not t.get('chain'):
                continue
            leek = t['entity']
            for k, st in enumerate(t['chain']):
                kind = 'P' if st['p'] is not None else ('sure' if st['kills'] or st['won'] else None)
                if kind is None or st['t'] is None:
                    continue
                target = st['f']['t'] if (st['f'] is not None and kind == 'P' and st['kills']) else st['t']
                combo = st['combo'] + (st['f']['combo'] if st['f'] is not None else [])
                seen[(k, kind)] += 1
                rt = by.get((leek, t['round'] + k))
                if rt is None:
                    seen[(k, kind, 'pas de tour réel')] += 1
                    continue
                # Cible vivante au début du tour réel : pas morte avant (dans les tours réels d'avant).
                dead_before = any(target in x['deaths'] for x in R['turns'] if x['start'] < rt['start'])
                if dead_before:
                    seen[(k, kind, 'morte avant')] += 1
                    continue
                need = collections.Counter(combo)
                have = collections.Counter(rt['items'])
                same = all(have[n] >= c for n, c in need.items()) and str(target) in rt['hits']
                if not same:
                    seen[(k, kind, 'autre ligne')] += 1
                    continue
                died = target in rt['deaths']
                p = st['p'] if kind == 'P' else 1.0
                rows.append((u['version'], k, p, died, kind, u['fight'], u['name'], t['round'] + k, target, st['life'], st['alive']))
print('étapes de mise à mort dans les enchaînements choisis :', dict(sorted(((str(k), v) for k, v in seen.items()))))
for kind in ('P', 'sure'):
    for k in (0, 1, 2):
        sel = [r for r in rows if r[1] == k and r[4] == kind]
        if not sel:
            continue
        mp = statistics.mean(r[2] for r in sel)
        md = statistics.mean(1.0 if r[3] else 0.0 for r in sel)
        brier = statistics.mean((r[2] - (1.0 if r[3] else 0.0)) ** 2 for r in sel)
        print(f'{kind:4s} k={k}: n {len(sel):4d}  P moyenne {mp:.3f}  morts réelles {md:.3f}  Brier {brier:.3f}')
        if kind == 'P':
            for lo, hi in ((0, .2), (.2, .4), (.4, .6), (.6, .8), (.8, 1.01)):
                b = [r for r in sel if lo <= r[2] < hi]
                if b:
                    print(f'      P [{lo:.1f}, {hi:.1f}) n {len(b):3d}  P moy {statistics.mean(r[2] for r in b):.3f}  morts {statistics.mean(1.0 if r[3] else 0.0 for r in b):.3f}')
            vers = sorted(set(r[0] for r in sel))
            print('      par version :', ' '.join(f"v{v}:{sum(1 for r in sel if r[0] == v)}/{statistics.mean(r[2] for r in sel if r[0] == v):.2f}/{statistics.mean(1.0 if r[3] else 0.0 for r in sel if r[0] == v):.2f}" for v in vers))
# Validation croisée par version : modèle « morts = c × P » (moindres carrés, sans constante) contre « morts = P » (c = 1), k = 1 et 2 ensemble.
sel = [r for r in rows if r[1] >= 1 and r[4] == 'P']
vers = sorted(set(r[0] for r in sel))
if len(vers) >= 2:
    err_fit = err_id = 0.0
    cs = []
    for v in vers:
        train = [r for r in sel if r[0] != v]
        test = [r for r in sel if r[0] == v]
        num = sum(r[2] * (1.0 if r[3] else 0.0) for r in train)
        den = sum(r[2] ** 2 for r in train)
        c = num / den if den > 0 else 1.0
        cs.append(c)
        err_fit += sum((min(1.0, c * r[2]) - (1.0 if r[3] else 0.0)) ** 2 for r in test)
        err_id += sum((r[2] - (1.0 if r[3] else 0.0)) ** 2 for r in test)
    print(f'validation croisée par version (k = 1 et 2, {len(sel)} tentatives, {len(vers)} versions) : facteur c de {min(cs):.2f} à {max(cs):.2f} ;'
          f' erreur hors version c × P {err_fit:.2f} contre P {err_id:.2f}')
if '--liste' in sys.argv:
    for r in sorted(rows, key=lambda r: (r[1], r[2])):
        print(r)
# Fiche 186 : modèles comparés hors version (k = 1 et 2) : P tel quel, c × P, a + b × P (moindres carrés), sur les tentatives ; puis
# tentatives et morts sûres ensemble (sûre : P = 1).
def cv(sel, fit, pred):
    vers = sorted(set(r[0] for r in sel))
    err = 0.0
    for v in vers:
        train = [r for r in sel if r[0] != v]
        test = [r for r in sel if r[0] == v]
        m = fit(train)
        err += sum((min(1.0, max(0.0, pred(m, r[2]))) - (1.0 if r[3] else 0.0)) ** 2 for r in test)
    return err, len(vers)
def fit_c(tr):
    den = sum(r[2] ** 2 for r in tr)
    return sum(r[2] * (1.0 if r[3] else 0.0) for r in tr) / den if den > 0 else 1.0
def fit_ab(tr):
    n = len(tr); sx = sum(r[2] for r in tr); sy = sum(1.0 if r[3] else 0.0 for r in tr)
    sxx = sum(r[2] ** 2 for r in tr); sxy = sum(r[2] * (1.0 if r[3] else 0.0) for r in tr)
    b = (n * sxy - sx * sy) / (n * sxx - sx * sx); a = (sy - b * sx) / n
    return (a, b)
for label, sel in (('tentatives k = 1, 2', [r for r in rows if r[1] >= 1 and r[4] == 'P']),
                   ('tentatives et sûres k = 1, 2', [r for r in rows if r[1] >= 1]),
                   ('tentatives et sûres k = 0', [r for r in rows if r[1] == 0])):
    e_id, nv = cv(sel, lambda tr: None, lambda m, p: p)
    e_c, _ = cv(sel, fit_c, lambda m, p: m * p)
    e_ab, _ = cv(sel, fit_ab, lambda m, p: m[0] + m[1] * p)
    a, b = fit_ab(sel)
    print(f'{label} : n {len(sel)}, {nv} versions ; erreur hors version P {e_id:.2f}, c × P {e_c:.2f} (c = {fit_c(sel):.2f}), a + b × P {e_ab:.2f} (a = {a:.2f}, b = {b:.2f})')
