"""Fiche 179 (décision de l'éleveur, question 2 de la 181) : deux mondes pour nos bulbes ? Chance d'être touché p et part prise r quand il l'est,
par version (seul, équipe) ; jugement comme la 181 : Brier du drapeau « PV réels après la phase < s x E » et Brier de la chance de mort du tour
suivant (BULB_DEATH sur ses PV simulés), une perte attendue (c x E) contre deux mondes (p, r appris hors de la version jugée).
python3 worlds.py rows.jsonl [--min-version 15]"""
import json, sys, math, random, collections

args = sys.argv[1:]
MINV = int(args[args.index('--min-version') + 1]) if '--min-version' in args else 15
HALF, SLOPE = 21.5, 0.92
if '--curve' in args:
    HALF, SLOPE = (float(x) for x in args[args.index('--curve') + 1].split(','))
def chance(x):
    if not (x >= 1): return 0.0
    u = (x / HALF) ** SLOPE
    return u / (1 + u)

rows = [json.loads(l) for l in open(args[0])]
def usable(r):
    return (r['E'] is not None and r.get('Lend') is not None and not r.get('ended') and r['planCell'] == r.get('cellEnd') and not r['causes']
            and not r['ownerDied'] and r['version'] >= MINV)
def loss(r):
    return max(0.0, min(r['G'] - r['by'].get('ally', 0) - min(r['oldPoison'], r['poisonTicks']), r['Lend'] + r['H']))

by_bulb = collections.defaultdict(list)
for r in rows:
    if usable(r): by_bulb[(r['fold'], r['id'])].append(r)
data = []
for key, lst in by_bulb.items():
    lst.sort(key=lambda r: r['round'])
    nxt = {}
    for a, b in zip(lst, lst[1:]):
        if b['round'] == a['round'] + 1: nxt[id(a)] = b
    for r in lst:
        if not (r['E'] > 0): continue
        n2 = nxt.get(id(r))
        pair = None
        if n2 is not None and n2['E'] is not None and n2['E'] > 0:
            pair = dict(E2=n2['E'] - min(n2['E'], max(0, n2['abs'] + n2['E'] * max(0, n2['rel']) / 100)), delta2=n2['Lend'] - n2['Lstart'], died2=n2['died'])
        data.append(dict(v=r['version'], fold=r['fold'], solo=r['solo'], test=r['test'], kind=r['kind'], E=r['E'], G=loss(r), L=r['Lend'],
                         died=r['died'], pair=pair))
print(f"tours de bulbe exposés, version >= {MINV} : {len(data)} ; paires t, t+1 : {sum(d['pair'] is not None for d in data)} ; "
      f"morts au tour suivant : {sum(d['pair']['died2'] for d in data if d['pair'] is not None)}")

def phit(s): return sum(d['G'] > 0.5 for d in s) / len(s)
def rhit(s):
    h = [d for d in s if d['G'] > 0.5]
    return sum(d['G'] for d in h) / sum(d['E'] for d in h)
def cls(s): return sum(d['G'] * d['E'] for d in s) / sum(d['E'] ** 2 for d in s)

print("\n== par version et contexte : n, p touché, r | touché (ΣG/ΣE), p x r, ΣG/ΣE")
groups = collections.defaultdict(list)
for d in data: groups[(d['v'], 'seul' if d['solo'] else 'équipe')].append(d)
for k in sorted(groups):
    s = groups[k]
    if len(s) < 20: continue
    h = [d for d in s if d['G'] > 0.5]
    r = rhit(s) if h else float('nan')
    print(f"  v{k[0]:<3} {k[1]:7} n {len(s):5d}  p {phit(s):.3f}  r {r:.3f}  p x r {phit(s) * r if h else 0:.3f}  ΣG/ΣE {sum(d['G'] for d in s) / sum(d['E'] for d in s):.3f}")
for c in ('seul', 'équipe'):
    s = [d for d in data if ('seul' if d['solo'] else 'équipe') == c]
    print(f"  tout {c:7} n {len(s):5d}  p {phit(s):.3f}  r {rhit(s):.3f}  p x r {phit(s) * rhit(s):.3f}")
print(f"  tout         n {len(data):5d}  p {phit(data):.3f}  r {rhit(data):.3f}  p x r {phit(data) * rhit(data):.3f}  c (moindres carrés) {cls(data):.4f}")

def worlds(d, form, prm):
    E = d['E']
    if form == '0,5': return [(1.0, 0.5 * E)]
    if form == 'M': return [(1.0, prm['c'] * E)]
    if form == 'W':
        p, r = prm['p'], prm['r']
        return [(p, r * E), (1 - p, 0.0)]
    if form == 'Wc':
        p, r = (prm['ps'], prm['rs']) if d['solo'] else (prm['pt'], prm['rt'])
        return [(p, r * E), (1 - p, 0.0)]
    raise ValueError(form)
def flag(d, form, prm, s):
    return sum(p * float(d['L'] - l < s * d['E']) for p, l in worlds(d, form, prm))
def death2(d, form, prm):
    q = d['pair']
    return sum(p * chance(q['E2'] / max(1.0, d['L'] - l + q['delta2'])) for p, l in worlds(d, form, prm))
def fit(train):
    solo = [d for d in train if d['solo']]; team = [d for d in train if not d['solo']]
    return dict(c=cls(train), p=phit(train), r=rhit(train), ps=phit(solo), rs=rhit(solo), pt=phit(team), rt=rhit(team))

FORMS = ['0,5', 'M', 'W', 'Wc']
versions = sorted(set(d['v'] for d in data))
pred = collections.defaultdict(dict)
for v in versions:
    prm = fit([d for d in data if d['v'] != v])
    for d in data:
        if d['v'] != v: continue
        for f in FORMS:
            for s in (0.75, 1.0, 1.25): pred[id(d)][(f, s)] = flag(d, f, prm, s)
            if d['pair'] is not None: pred[id(d)][(f, 'death')] = death2(d, f, prm)
def ev(d, s): return float(d['L'] - d['G'] < s * d['E'])

def table(sel, title):
    if not sel: return
    print(f"\n== {title} (n {len(sel)}, paires {sum(d['pair'] is not None for d in sel)}, morts au tour suivant "
          f"{sum(d['pair']['died2'] for d in sel if d['pair'] is not None)})")
    print(f"{'forme':6} " + " ".join(f"{'Brier s=' + str(s):>13}" for s in (0.75, 1.0, 1.25)) + f" {'Brier mort':>11} {'Σp':>7} {'morts':>6}")
    for f in FORMS:
        cells = []
        for s in (0.75, 1.0, 1.25):
            cells.append(f"{sum((pred[id(d)][(f, s)] - ev(d, s)) ** 2 for d in sel) / len(sel):13.4f}")
        pairs = [d for d in sel if d['pair'] is not None]
        bd = sum((pred[id(d)][(f, 'death')] - d['pair']['died2']) ** 2 for d in pairs) / max(1, len(pairs))
        sp = sum(pred[id(d)][(f, 'death')] for d in pairs)
        cells.append(f"{bd:11.4f} {sp:7.1f} {sum(d['pair']['died2'] for d in pairs):6d}")
        print(f"{f:6} " + " ".join(cells))
table(data, "ensemble, validation croisée par version")
table([d for d in data if d['solo']], "seul")
table([d for d in data if not d['solo']], "équipe")
for v in versions:
    table([d for d in data if d['v'] == v], f"v{v}")

def boot(fa, fb, key, keep=lambda d: True, B=2000):
    folds = collections.defaultdict(list)
    for d in data:
        if not keep(d): continue
        if key == 'death':
            if d['pair'] is None: continue
            y = d['pair']['died2']
        else: y = ev(d, key)
        folds[d['fold']].append(((pred[id(d)][(fa, key)] - y) ** 2, (pred[id(d)][(fb, key)] - y) ** 2))
    ks = list(folds)
    def stat(fs):
        a = sum(x for f in fs for x, _ in folds[f]); b = sum(y for f in fs for _, y in folds[f]); n = sum(len(folds[f]) for f in fs)
        return (a - b) / n
    rnd = random.Random(179)
    vals = sorted(stat([rnd.choice(ks) for _ in ks]) for _ in range(B))
    return stat(ks), vals[int(0.025 * B)], vals[int(0.975 * B)]
print("\n== bootstrap par combat (Brier forme - Brier référence ; < 0 : la forme est meilleure)")
for fa, fb in (('M', '0,5'), ('W', 'M'), ('Wc', 'M')):
    for key in (0.75, 1.0, 1.25, 'death'):
        b, lo, hi = boot(fa, fb, key)
        print(f"   {fa:3} vs {fb:4} {str(key):6} {b:+.5f} [{lo:+.5f} ; {hi:+.5f}]")
