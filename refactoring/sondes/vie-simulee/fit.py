"""Fiche 176 : perte de la phase adverse (coups reçus, sans les ticks de mes anciens poisons) contre l'exposition annoncée de la case finale.
Formes : 0,8 x E (règle actuelle), taux x E, a x taux x E, c x E, min(1, a x taux) x E ; a et c par moindres carrés, validation croisée par version.
python3 fit.py rows.jsonl [seuil d'exposition]"""
import json, sys, math, random, collections, statistics as st

rows = [json.loads(l) for l in open(sys.argv[1])]
LOW = float(sys.argv[2]) if len(sys.argv) > 2 else 100.0
VERSIONS = set(int(v) for v in sys.argv[3].split(',')) if len(sys.argv) > 3 and sys.argv[3] != 'all' else None
SURVIVORS = len(sys.argv) > 4 and sys.argv[4] == 'survivants'

def usable(r):
    if r['E'] is None or r.get('Lend') is None or r.get('ended'): return False
    if r['planCell'] != r.get('cellEnd'): return False
    if r['causes']: return False
    if VERSIONS is not None and r['version'] not in VERSIONS: return False
    if SURVIVORS and r['died']: return False
    return r['E'] >= LOW

data = []
skipped = collections.Counter()
for r in rows:
    if not usable(r): continue
    old = min(r['oldPoison'], r['poisonTicks'])
    g = r['G'] - old
    capped = abs(r['loss'] - r['Lend']) <= 2 and r['loss'] < r['E']
    if capped:
        skipped['capped'] += 1
        continue
    rate = r['loss'] / r['E']
    data.append(dict(r=r, v=r['version'], fold=r['fold'], test=r['test'], solo=r['solo'], E=r['E'], rate=rate, G=g, Gall=r['G'],
                     died=r['died'], H=r['H'], Lend=r['Lend'], Lnext=r['Lnext']))
print(f"tours exposés >= {LOW:.0f}, case finale = case du plan, état sûr : {len(data)} (plafonnés écartés {skipped['capped']}) ; morts {sum(d['died'] for d in data)}")

def ls_scale(sample, x):
    num = sum(x(d) * d['G'] for d in sample); den = sum(x(d) ** 2 for d in sample)
    return num / den if den > 0 else float('nan')

FORMS = {
    '0,8 x E': (lambda s: None, lambda d, p: 0.8 * d['E']),
    'taux x E': (lambda s: None, lambda d, p: d['rate'] * d['E']),
    'a x taux x E': (lambda s: ls_scale(s, lambda d: d['rate'] * d['E']), lambda d, p: p * d['rate'] * d['E']),
    'c x E': (lambda s: ls_scale(s, lambda d: d['E']), lambda d, p: p * d['E']),
}
def fit_min(sample):
    best = None
    for i in range(50, 400):
        a = i / 100
        err = sum((min(1, a * d['rate']) * d['E'] - d['G']) ** 2 for d in sample)
        if best is None or err < best[0]: best = (err, a)
    return best[1]
FORMS['min(1, a x taux) x E'] = (fit_min, lambda d, p: min(1, p * d['rate']) * d['E'])

def contexts(d): return 'seul' if d['solo'] else 'équipe'
def fit_ctx(fit):
    def f(sample):
        return {c: fit([d for d in sample if contexts(d) == c]) for c in ('seul', 'équipe')}
    return f
FORMS['a(contexte) x taux x E'] = (fit_ctx(lambda s: ls_scale(s, lambda d: d['rate'] * d['E'])), lambda d, p: p[contexts(d)] * d['rate'] * d['E'])
FORMS['c(contexte) x E'] = (fit_ctx(lambda s: ls_scale(s, lambda d: d['E'])), lambda d, p: p[contexts(d)] * d['E'])

def metrics(sample, pred):
    errs = [d['G'] - pred(d) for d in sample]  # vie prévue - vie réelle (heals réels)
    n = len(errs)
    return dict(n=n, bias=sum(errs) / n, rmse=math.sqrt(sum(e * e for e in errs) / n), mae=sum(abs(e) for e in errs) / n,
                low=sum(e < 0 for e in errs))

versions = sorted(set(d['v'] for d in data))
print("versions :", versions)
# Validation croisée par version : chaque version jugée avec le paramètre appris sur les autres.
cv = {name: [] for name in FORMS}
params = {name: {} for name in FORMS}
for v in versions:
    test = [d for d in data if d['v'] == v]
    train = [d for d in data if d['v'] != v]
    for name, (fit, pred) in FORMS.items():
        p = fit(train)
        params[name][v] = p
        for d in test: cv[name].append((d, pred(d, p)))

def report(title, keep):
    print(f"\n== {title}")
    print(f"{'forme':26} {'n':>5} {'biais':>7} {'RMSE':>7} {'MAE':>7} {'trop bas':>9}")
    for name in FORMS:
        pairs = [(d, p) for d, p in cv[name] if keep(d)]
        if not pairs: continue
        errs = [d['G'] - p for d, p in pairs]
        n = len(errs)
        print(f"{name:26} {n:5d} {sum(errs)/n:+7.1f} {math.sqrt(sum(e*e for e in errs)/n):7.1f} {sum(abs(e) for e in errs)/n:7.1f} {sum(e<0 for e in errs):5d}/{n}")

report("ensemble (validation croisée par version)", lambda d: True)
for ctx in ('seul', 'équipe'):
    report(f"{ctx}", lambda d, c=ctx: contexts(d) == c)
for t in (False, True):
    report('tests' if t else 'classés', lambda d, t=t: d['test'] == t)
print("\n== par version (RMSE ; biais) : forme -> valeurs")
for v in versions:
    line = []
    for name in FORMS:
        pairs = [(d, p) for d, p in cv[name] if d['v'] == v]
        errs = [d['G'] - p for d, p in pairs]
        line.append(f"{math.sqrt(sum(e*e for e in errs)/len(errs)):6.1f};{sum(errs)/len(errs):+6.1f}")
    n = sum(1 for d in data if d['v'] == v)
    print(f"v{v:<3} n={n:4d} " + " | ".join(line))
print("   colonnes :", " | ".join(FORMS))
print("\n== paramètres appris par pli")
for name in ('a x taux x E', 'c x E', 'min(1, a x taux) x E'):
    vals = [params[name][v] for v in versions]
    print(f"{name:26} " + " ".join(f"v{v}:{p:.3f}" for v, p in zip(versions, vals)))
for name in ('a(contexte) x taux x E', 'c(contexte) x E'):
    print(f"{name:26} " + " ".join(f"v{v}:{params[name][v]['seul']:.2f}/{params[name][v]['équipe']:.2f}" for v in versions))
print("\n== sur tout l'échantillon : a =", round(ls_scale(data, lambda d: d['rate'] * d['E']), 3), " c =", round(ls_scale(data, lambda d: d['E']), 3),
      " min-a =", fit_min(data))
for ctx in ('seul', 'équipe'):
    s = [d for d in data if contexts(d) == ctx]
    print(f"   {ctx}: n={len(s)} a = {ls_scale(s, lambda d: d['rate'] * d['E']):.3f}, c = {ls_scale(s, lambda d: d['E']):.3f}, taux moyen {st.mean(d['rate'] for d in s):.3f}, ΣG/ΣE {sum(d['G'] for d in s)/sum(d['E'] for d in s):.3f}, ΣG/Σ(taux E) {sum(d['G'] for d in s)/sum(d['rate']*d['E'] for d in s):.3f}")

# Bootstrap par combat de l'écart d'erreur quadratique (forme - règle actuelle) et (forme - taux x E), sur les prédictions de la validation croisée.
def boot(a_name, b_name, keep=lambda d: True, B=2000):
    by = collections.defaultdict(list)
    A = {id(d): p for d, p in cv[a_name]}; Bp = {id(d): p for d, p in cv[b_name]}
    for d, _ in cv[a_name]:
        if keep(d): by[d['fold']].append(((d['G'] - A[id(d)]) ** 2, (d['G'] - Bp[id(d)]) ** 2))
    folds = list(by)
    def stat(fs):
        sa = sum(x for f in fs for x, _ in by[f]); sb = sum(y for f in fs for _, y in by[f]); n = sum(len(by[f]) for f in fs)
        return math.sqrt(sa / n) - math.sqrt(sb / n)
    base = stat(folds)
    rnd = random.Random(176)
    vals = sorted(stat([rnd.choice(folds) for _ in folds]) for _ in range(B))
    return base, vals[int(0.025 * B)], vals[int(0.975 * B)]
print("\n== bootstrap par combat (RMSE forme - RMSE référence ; < 0 : la forme est meilleure)")
for a_name, b_name in (('taux x E', '0,8 x E'), ('a x taux x E', '0,8 x E'), ('c x E', '0,8 x E'), ('a x taux x E', 'c x E'),
                       ('a x taux x E', 'taux x E'), ('min(1, a x taux) x E', 'a x taux x E'), ('a(contexte) x taux x E', 'a x taux x E'),
                       ('c(contexte) x E', 'a x taux x E')):
    for title, keep in (('tout', lambda d: True), ('seul', lambda d: d['solo']), ('équipe', lambda d: not d['solo'])):
        b, lo, hi = boot(a_name, b_name, keep)
        print(f"   {a_name:24} vs {b_name:14} {title:7} {b:+6.2f} [{lo:+6.2f} ; {hi:+6.2f}]")
