"""Fiche 188 : validation croisée par version du facteur de certitude c_k d'une mise à mort prévue au tour simulé k.

python3 -I cv188.py <rows.json>... [--frame L|A|LL] [--y died|q]

Une ligne = une mise à mort prévue (sûre : P = 1, tentative : P) à l'étape k >= 1 de l'enchaînement choisi (ana188.py). Issue y : `died` (la cible
meurt à mon tour réel r + k) ou `q` (le build rejoué au tour réel r + k prévoit de la tuer au tour joué : 1, P, ou 0). Référence des tours
simulés : w_k, dégâts réels / dégâts prévus des étapes k qui tirent sans tuer dans le même cadre (ce que les poids des tours couvrent déjà) ;
ne rien compter deux fois : le modèle « rien » prédit y = w_k × P (la mise à mort se réalise comme les dégâts du même tour).
Modèles (moindres carrés, appris sans la version écartée) : rien (y = w_k P), c_k (y = c_k w_k P, un facteur par profondeur), c (un seul
facteur pour k = 1 et 2), et, pour information, a_k + b_k P. Erreur quadratique hors version, sommée ; intervalle de c_k par bootstrap sur les combats.
"""
import json, sys, random, collections

args = [a for a in sys.argv[1:] if not a.startswith('--')]
frame = sys.argv[sys.argv.index('--frame') + 1] if '--frame' in sys.argv else 'L'
yname = sys.argv[sys.argv.index('--y') + 1] if '--y' in sys.argv else 'q'
for v in (frame, yname):
    if v in args:
        args.remove(v)
rows, drows = [], []
for path in args:
    d = json.load(open(path))
    rows += d['rows']
    drows += d['drows']


def in_frame(r):
    return frame == 'A' or (frame == 'L' and r['line']) or (frame == 'LL' and r['line'] and r['same']) or (frame == 'L0' and r['line0'])


def yof(r):
    if yname == 'died':
        return 1.0 if r['died'] else 0.0
    return r['q']


R = [r for r in rows if r['k'] >= 1 and in_frame(r) and (yname == 'died' or r['q'] is not None)]
D = [d for d in drows if d['k'] >= 1 and in_frame(d) and (yname == 'died' or d['bd'] is not None)]
dval = (lambda d: d['real']) if yname == 'died' else (lambda d: d['bd'])
versions = sorted(set(r['v'] for r in R))


def w_of(drs):
    w = {}
    for k in (1, 2):
        sel = [d for d in drs if d['k'] == k]
        w[k] = sum(dval(d) for d in sel) / sum(d['pred'] for d in sel) if sel else 1.0
    return w


def fit_c(tr, w, per_k=True):
    out = {}
    for k in (1, 2):
        sel = [r for r in tr if (r['k'] == k or not per_k)]
        num = sum(yof(r) * w[r['k']] * r['p'] for r in sel)
        den = sum((w[r['k']] * r['p']) ** 2 for r in sel)
        out[k] = num / den if den > 0 else 1.0
    return out


def fit_ab(tr, w):
    out = {}
    for k in (1, 2):
        sel = [r for r in tr if r['k'] == k]
        n = len(sel)
        xs = [w[k] * r['p'] for r in sel]
        ys = [yof(r) for r in sel]
        sx, sy = sum(xs), sum(ys)
        sxx = sum(x * x for x in xs)
        sxy = sum(x * y for x, y in zip(xs, ys))
        den = n * sxx - sx * sx
        b = (n * sxy - sx * sy) / den if den > 0 else 1.0
        a = (sy - b * sx) / n if n else 0.0
        out[k] = (a, b)
    return out


def clip(x):
    return min(1.0, max(0.0, x))


err = collections.Counter()
by_version = []
for v in versions:
    tr = [r for r in R if r['v'] != v]
    te = [r for r in R if r['v'] == v]
    if not te:
        continue
    w = w_of([d for d in D if d['v'] != v])
    ck = fit_c(tr, w)
    c1 = fit_c(tr, w, per_k=False)
    ab = fit_ab(tr, w)
    e = collections.Counter()
    for r in te:
        y = yof(r)
        x = w[r['k']] * r['p']
        e['rien'] += (clip(x) - y) ** 2
        e['c_k'] += (clip(ck[r['k']] * x) - y) ** 2
        e['rien ' + r['kind']] += (clip(x) - y) ** 2
        e['c_k ' + r['kind']] += (clip(ck[r['k']] * x) - y) ** 2
        e['c'] += (clip(c1[r['k']] * x) - y) ** 2
        a, b = ab[r['k']]
        e['a+bP'] += (clip(a + b * x) - y) ** 2
    err.update(e)
    by_version.append((v, len(te), e['rien'], e['c_k']))

w = w_of(D)
ck = fit_c(R, w)
c1 = fit_c(R, w, per_k=False)
print(f"cadre {frame}, issue {yname} : {len(R)} mises à mort k >= 1 ({sum(1 for r in R if r['k'] == 1)} à k = 1, "
      f"{sum(1 for r in R if r['k'] == 2)} à k = 2), {len(versions)} versions ; dégâts w_1 {w[1]:.3f}, w_2 {w[2]:.3f}")
print(f"  facteurs sur tout l'échantillon : c_1 {ck[1]:.3f}, c_2 {ck[2]:.3f}, c commun {c1[1]:.3f}")
print('  erreur hors version :', ', '.join(f"{m} {err[m]:.2f}" for m in ('rien', 'c_k', 'c', 'a+bP')),
      '; sûres : rien', f"{err['rien sure']:.2f}", 'c_k', f"{err['c_k sure']:.2f}", '; tentatives : rien', f"{err['rien P']:.2f}", 'c_k', f"{err['c_k P']:.2f}")
ab = fit_ab(R, w)
print('  a_k + b_k P (information) :', ', '.join(f"k={k} a {ab[k][0]:.3f} b {ab[k][1]:.3f}" for k in (1, 2)))
print('  versions où c_k fait mieux que rien :', sum(1 for v, n, a, b in by_version if b < a), 'sur', len(by_version),
      ' ', ' '.join(f"v{v}:{n}:{a - b:+.2f}" for v, n, a, b in by_version))
# Par genre (information) : sûres seules, tentatives seules.
for kind in ('sure', 'P'):
    for k in (1, 2):
        sel = [r for r in R if r['kind'] == kind and r['k'] == k]
        if sel:
            print(f"  {kind:4s} k={k} n {len(sel):4d}  P {sum(r['p'] for r in sel) / len(sel):.3f}  y {sum(yof(r) for r in sel) / len(sel):.3f}"
                  f"  y / (w_k P) {sum(yof(r) for r in sel) / (w[k] * sum(r['p'] for r in sel)):.3f}")
for last in (True, False):
    for k in (1, 2):
        sel = [r for r in R if bool(r['last']) == last and r['k'] == k]
        if sel:
            print(f"  {'dernier ennemi' if last else 'autre ennemi  '} k={k} n {len(sel):4d}  P {sum(r['p'] for r in sel) / len(sel):.3f}"
                  f"  y {sum(yof(r) for r in sel) / len(sel):.3f}  y / (w_k P) {sum(yof(r) for r in sel) / (w[k] * sum(r['p'] for r in sel)):.3f}")
for team in (True, False):
    sel = [r for r in R if bool(r['team']) == team]
    if sel:
        print(f"  {'équipe' if team else 'seul  '} n {len(sel):4d}  y / (w_k P) {sum(yof(r) for r in sel) / sum(w[r['k']] * r['p'] for r in sel):.3f}")
# Bootstrap sur les combats : c_k et écart d'erreur hors version (même partition).
rng = random.Random(188)
fights = sorted(set(r['fight'] for r in R))
byf = collections.defaultdict(list)
for r in R:
    byf[r['fight']].append(r)
dbyf = collections.defaultdict(list)
for d in D:
    dbyf.setdefault(d.get('fight'), [])
samples = {1: [], 2: []}
for _ in range(400):
    pick = [rng.choice(fights) for _ in fights]
    tr = [r for f in pick for r in byf[f]]
    c = fit_c(tr, w)
    for k in (1, 2):
        samples[k].append(c[k])
for k in (1, 2):
    s = sorted(samples[k])
    print(f"  c_{k} IC95 bootstrap (combats, w fixé) [{s[10]:.3f} ; {s[389]:.3f}]")
