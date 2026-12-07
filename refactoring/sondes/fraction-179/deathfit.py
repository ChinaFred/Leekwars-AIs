"""Fiche 179 : recalibrer BULB_DEATH (P = u / (1 + u), u = (x / half)^slope, x = borne / PV de fin de tour >= 1) sur les plans choisis de nos
bulbes (ligne `[Book] chosen` du tour joué : chance `lethal p` du livre ; x relu par inversion de p, et par danger, boucliers et PV du rejeu),
mort réelle avant son tour suivant (morts avec l'invocateur exclues). Maximum de vraisemblance, validation croisée par version : Σp / morts et
Brier par version, courbe actuelle contre courbe réapprise hors de la version jugée ; par type de bulbe si la mesure le demande.
python3 deathfit.py rows.jsonl [--min-version 29] [--x replay|log]"""
import json, sys, math, random, collections

args = sys.argv[1:]
MINV = int(args[args.index('--min-version') + 1]) if '--min-version' in args else 29
XSRC = args[args.index('--x') + 1] if '--x' in args else 'log'
CUR = (21.5, 0.92)
rows = [json.loads(l) for l in open(args[0])]

def P(x, half, slope):
    if x == math.inf: return 1.0
    if not (x >= 1): return 0.0
    u = (x / half) ** slope
    return u / (1 + u)

def x_log(r):
    p = r['p']
    if p is None: return 0.0
    p = min(max(p, 1e-4), 0.9999)
    return CUR[0] * (p / (1 - p)) ** (1 / CUR[1])
def x_replay(r):
    E = r['E']; bound = E - min(E, max(0.0, r['abs'] + E * max(0, r['rel']) / 100))
    return bound / r['Lend'] if r['Lend'] > 0 else math.inf

data = []
for r in rows:
    if r['E'] is None or r.get('Lend') is None or r.get('ended') or r['planCell'] != r.get('cellEnd') or r['causes'] or r['ownerDied']: continue
    if r['version'] < MINV: continue
    x = x_log(r) if XSRC == 'log' else x_replay(r)
    data.append(dict(v=r['version'], fold=r['fold'], kind=r['kind'], solo=r['solo'], test=r['test'], x=x, xr=x_replay(r), p=r['p'], died=r['died']))
lethal = [d for d in data if d['x'] >= 1]
print(f"tours de bulbe sûrs, version >= {MINV} : {len(data)} ; mortels (x >= 1) {len(lethal)} ; morts {sum(d['died'] for d in data)} dont sur un tour "
      f"mortel {sum(d['died'] for d in lethal)} ; morts sous x < 1 : {sum(d['died'] for d in data if d['x'] < 1)} sur {sum(1 for d in data if d['x'] < 1)}")
# Accord des deux lectures de x (journal contre rejeu) sur les tours mortels.
agree = [d for d in lethal if d['xr'] < math.inf and d['xr'] > 0]
if agree:
    rat = sorted(d['xr'] / d['x'] for d in agree)
    print(f"x rejeu / x journal : médiane {rat[len(rat) // 2]:.2f}, déciles {rat[len(rat) // 10]:.2f} à {rat[9 * len(rat) // 10]:.2f} ; x rejeu < 1 sur "
          f"{sum(1 for d in agree if d['xr'] < 1)} tours mortels au journal")

def nll(sample, half, slope):
    s = 0.0
    for d in sample:
        q = min(max(P(d['x'], half, slope), 1e-9), 1 - 1e-9)
        s -= math.log(q) if d['died'] else math.log(1 - q)
    return s
def fit(sample):
    # Logistique de ln x : logit P = slope ln x - slope ln half ; Newton sur (a, b), logit = a + b ln x.
    a, b = -2.8, 0.9
    for _ in range(60):
        ga = gb = haa = hab = hbb = 0.0
        for d in sample:
            z = math.log(d['x']); q = 1 / (1 + math.exp(-(a + b * z))); y = 1.0 if d['died'] else 0.0
            ga += y - q; gb += (y - q) * z; w = q * (1 - q); haa += w; hab += w * z; hbb += w * z * z
        det = haa * hbb - hab * hab
        if det <= 0: break
        da = (hbb * ga - hab * gb) / det; db = (haa * gb - hab * ga) / det
        a += da; b += db
        if abs(da) + abs(db) < 1e-9: break
    return (math.exp(-a / b), b)

print(f"\n== courbe actuelle half {CUR[0]}, slope {CUR[1]} ; réapprise sur tout l'échantillon : half {fit(lethal)[0]:.2f}, slope {fit(lethal)[1]:.3f}")
for k in sorted(set(d['kind'] for d in lethal)):
    s = [d for d in lethal if d['kind'] == k]
    if sum(d['died'] for d in s) >= 5:
        h, sl = fit(s); print(f"   {k:11} n {len(s):5d} morts {sum(d['died'] for d in s):4d} : half {h:.2f}, slope {sl:.3f}")
for c in (True, False):
    s = [d for d in lethal if d['solo'] == c]
    h, sl = fit(s); print(f"   {'seul' if c else 'équipe':11} n {len(s):5d} morts {sum(d['died'] for d in s):4d} : half {h:.2f}, slope {sl:.3f}")

versions = sorted(set(d['v'] for d in lethal))
FORMS = ['actuelle', 'réapprise', 'réapprise par type']
pred = {}
params = {}
for v in versions:
    train = [d for d in lethal if d['v'] != v]
    glob = fit(train)
    bytype = {}
    for k in set(d['kind'] for d in lethal):
        s = [d for d in train if d['kind'] == k]
        bytype[k] = fit(s) if sum(d['died'] for d in s) >= 10 else glob
    params[v] = (glob, bytype)
    for d in lethal:
        if d['v'] != v: continue
        pred[(id(d), 'actuelle')] = P(d['x'], *CUR)
        pred[(id(d), 'réapprise')] = P(d['x'], *glob)
        pred[(id(d), 'réapprise par type')] = P(d['x'], *bytype[d['kind']])

def table(sel, title):
    if not sel: return
    n = len(sel); deaths = sum(d['died'] for d in sel)
    cells = []
    for f in FORMS:
        sp = sum(pred[(id(d), f)] for d in sel)
        br = sum((pred[(id(d), f)] - d['died']) ** 2 for d in sel) / n
        ll = sum(-math.log(max(1e-9, pred[(id(d), f)] if d['died'] else 1 - pred[(id(d), f)])) for d in sel) / n
        cells.append(f"Σp {sp:6.1f} ({sp / max(1, deaths):4.2f}) Brier {br:.4f} LL {ll:.4f}")
    print(f"{title:22} n {n:5d} morts {deaths:4d} | " + " | ".join(cells))
print("\n== validation croisée par version (tours mortels) : " + " | ".join(FORMS))
table(lethal, "tout")
for k in sorted(set(d['kind'] for d in lethal)): table([d for d in lethal if d['kind'] == k], k)
for c in (True, False): table([d for d in lethal if d['solo'] == c], 'seul' if c else 'équipe')
for v in versions:
    table([d for d in lethal if d['v'] == v], f"v{v}")
    for k in ('iced_bulb', 'rocky_bulb', 'puny_bulb'):
        s = [d for d in lethal if d['v'] == v and d['kind'] == k]
        if len(s) >= 20: table(s, f"   v{v} {k}")
print("\n== paramètres par pli (half, slope)")
for v in versions: print(f"   v{v}: {params[v][0][0]:.2f}, {params[v][0][1]:.3f}")

# Bande de x : morts et Σp de la courbe actuelle.
print("\n== par bande de x (tout l'échantillon) : n, morts, Σp actuelle, Σp réapprise (hors version)")
for lo, hi in ((1, 1.25), (1.25, 1.5), (1.5, 2), (2, 3), (3, 5), (5, 1e9)):
    s = [d for d in lethal if lo <= d['x'] < hi]
    if s: print(f"   {lo}-{hi}: n {len(s):5d} morts {sum(d['died'] for d in s):4d} ({sum(d['died'] for d in s) / len(s):.3f}) Σp actuelle {sum(pred[(id(d), 'actuelle')] for d in s):6.1f} réapprise {sum(pred[(id(d), 'réapprise')] for d in s):6.1f}")

def boot(fa, fb, metric='brier', B=2000):
    folds = collections.defaultdict(list)
    for d in lethal:
        y = 1.0 if d['died'] else 0.0
        folds[d['fold']].append(((pred[(id(d), fa)] - y) ** 2, (pred[(id(d), fb)] - y) ** 2))
    ks = list(folds)
    def stat(fs):
        a = sum(x for f in fs for x, _ in folds[f]); b = sum(y for f in fs for _, y in folds[f]); n = sum(len(folds[f]) for f in fs)
        return (a - b) / n
    rnd = random.Random(179)
    vals = sorted(stat([rnd.choice(ks) for _ in ks]) for _ in range(B))
    return stat(ks), vals[int(0.025 * B)], vals[int(0.975 * B)]
print("\n== bootstrap par combat (Brier forme - Brier actuelle ; < 0 : meilleure)")
for f in ('réapprise', 'réapprise par type'):
    b, lo, hi = boot(f, 'actuelle'); print(f"   {f:20} {b:+.5f} [{lo:+.5f} ; {hi:+.5f}]")
