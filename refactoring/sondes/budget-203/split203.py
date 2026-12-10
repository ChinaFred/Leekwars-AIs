"""Fiche 203 : règles de budget à 1 M contre la décision d'un tour complet (40 M). Par version et par côté : tours, plan none, niveau 1 coupé,
profondeur, ops moyennes, COUPURE, accord avec la décision à 40 M (mêmes appels, `say` exclus), tours changés contre R.
Puis moindres carrés (accord ~ a + b x + c x², x = part de la carte) par version, validation croisée en laissant une version de côté.
python3 -I split203.py <banc 1 M.jsonl> <banc 40 M.jsonl> [--team équipe|seul]"""
import json, re, sys, collections
p1, p40 = sys.argv[1], sys.argv[2]
team = sys.argv[sys.argv.index('--team') + 1] if '--team' in sys.argv else None
FRACTIONS = {'C30': 0.30, 'C40': 0.40, 'C50': 0.50, 'C55': 0.55, 'R': 0.60, 'C65': 0.65, 'C70': 0.70}
def acts(t):
    return tuple(c for c in t['calls'] if c != 'say')
full = {}
for line in open(p40):
    u = json.loads(line)
    d = u['sides'].get('R40')
    if d is None or 'turns' not in d: continue
    for t in d['turns']:
        if not t['bulb']: full[(u['fight'], t['entity'], t['round'])] = t
stats = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
per_turn = collections.defaultdict(dict)
sides_seen = set()
for line in open(p1):
    u = json.loads(line)
    if team == 'équipe' and not u['team']: continue
    if team == 'seul' and u['team']: continue
    ref = u['sides'].get('R')
    if ref is None or 'turns' not in ref: continue
    base = {(t['entity'], t['round']): t for t in ref['turns'] if not t['bulb']}
    for side, d in u['sides'].items():
        if 'turns' not in d: continue
        sides_seen.add(side)
        for t in d['turns']:
            if t['bulb'] or t['ops'] is None: continue
            key = (u['fight'], t['entity'], t['round'])
            f = full.get(key)
            if f is None: continue
            g = stats[u['version']][side]
            g['n'] += 1
            g['ops'] += t['ops']
            g['cuts'] += t['cuts']
            agree = acts(t) == acts(f)
            g['agree'] += agree
            per_turn[key][side] = agree
            r = base.get((t['entity'], t['round']))
            if r is not None and r['calls'] != t['calls']: g['changed'] += 1
            for s in t['search']:
                m = re.search(r'\[Book\] ops: .*?levels 1:(\d+)n/(\d+)(!?)', s)
                if m and m.group(3) == '!': g['l1cut'] += 1
                m = re.search(r'\[Book\] profile .*?: depth (\d+)', s)
                if m: g['d%s' % m.group(1)] += 1
                if re.match(r'\[Book\] planning ops: \d+, plan none', s): g['none'] += 1
            if not acts(t): g['idle'] += 1
order = [s for s in ('C30', 'C40', 'C50', 'C55', 'R', 'C65', 'C70', 'A') if s in sides_seen]
tot = collections.defaultdict(collections.Counter)
for v in sorted(stats):
    print(f'== v{v}')
    for s in order:
        g = stats[v][s]
        for k, x in g.items(): tot[s][k] += x
        n = max(1, g['n'])
        print(f"  {s:4s} tours {g['n']:4d} accord 40 M {g['agree']:4d} ({100 * g['agree'] / n:5.1f} %) none {g['none']:3d} niv1 coupé {g['l1cut']:3d} "
              f"prof {g['d0']}/{g['d1']}/{g['d2']}/{g['d3']} sans action {g['idle']:3d} ops {g['ops'] / n / 1e6:.3f} M coupures {g['cuts']:4d} changés {g['changed']}")
print('== total')
for s in order:
    g = tot[s]; n = max(1, g['n'])
    print(f"  {s:4s} tours {g['n']:4d} accord 40 M {g['agree']:4d} ({100 * g['agree'] / n:5.1f} %) none {g['none']:3d} niv1 coupé {g['l1cut']:3d} "
          f"prof {g['d0']}/{g['d1']}/{g['d2']}/{g['d3']} sans action {g['idle']:3d} ops {g['ops'] / n / 1e6:.3f} M coupures {g['cuts']:4d} changés {g['changed']}")

# Moindres carrés sur les tours (accord 0/1 contre x, quadratique), validation croisée par version.
def fit(points):
    # Équations normales 3x3 pour y = a + b x + c x².
    S = [[0.0] * 3 for _ in range(3)]; T = [0.0] * 3
    for x, y in points:
        f = (1.0, x, x * x)
        for i in range(3):
            T[i] += f[i] * y
            for j in range(3): S[i][j] += f[i] * f[j]
    # Gauss.
    M = [S[i][:] + [T[i]] for i in range(3)]
    for i in range(3):
        p = max(range(i, 3), key=lambda r: abs(M[r][i]))
        M[i], M[p] = M[p], M[i]
        if abs(M[i][i]) < 1e-12: return None
        for r in range(3):
            if r != i:
                k = M[r][i] / M[i][i]
                for c in range(4): M[r][c] -= k * M[i][c]
    return [M[i][3] / M[i][i] for i in range(3)]
grid = [s for s in order if s in FRACTIONS]
if len(grid) >= 3:
    versions = sorted(stats)
    print('== moindres carrés (accord ~ a + b x + c x²), validation croisée par version')
    fight_version = {}
    for line in open(p1):
        u = json.loads(line); fight_version[u['fight']] = u['version']
    wins = 0
    for held in versions:
        train = [(FRACTIONS[s], 1.0 if a else 0.0) for k, sides in per_turn.items() if fight_version[k[0]] != held for s, a in sides.items() if s in FRACTIONS]
        coef = fit(train)
        if coef is None: continue
        a, b, c = coef
        best = max(grid, key=lambda s: a + b * FRACTIONS[s] + c * FRACTIONS[s] ** 2)
        g = stats[held]
        rate = lambda s: g[s]['agree'] / max(1, g[s]['n'])
        verdict = 'bat R' if rate(best) > rate('R') else ('égal' if rate(best) == rate('R') else 'perd')
        wins += rate(best) > rate('R')
        print(f"  sans v{held}: a {a:.4f} b {b:.4f} c {c:.4f} -> meilleure part {FRACTIONS[best]:.2f} ; sur v{held} : {100 * rate(best):.1f} % contre R {100 * rate('R'):.1f} % ({verdict})")
    print(f'  versions où la part ajustée bat 0,60 : {wins}/{len(versions)}')
