"""Fiche 183 : λ = 1 (vitesse actuelle : PM du bulbe + PM de l'ennemi), seul le retard d appris ; VC par version, par groupe."""
import sys, os, math, collections
sys.argv = sys.argv[:1] + ['all']
from fit import R, annotate, sse, contact, loss

annotate('all'); annotate('leeks')
VERS = os.environ.get('VERS', "15,20,29,30,31,32,33,34,35").split(",")
target = os.environ.get('TARGET', 'all')
models = set(os.environ.get('MODELS', 'iced_bulb,rocky_bulb').split(','))
kind = os.environ.get('KIND', 'W')
FORMS = os.environ.get('FORMS', 'manh,hyb,hybe,walk').split(',')
DS = [0, 1, 2, 3]
rows = [t for t in R if t['ver'] in VERS and t['model'] in models]
print(f"cible {target}, modèles {sorted(models)}, erreur {kind}, versions {VERS} ; {len(rows)} tours, {sum(t['age'] == 0 for t in rows)} invocations")
for train_on in ('all', 'inv'):
    for form in FORMS:
        per = {}
        for v in VERS:
            test = [t for t in rows if t['ver'] == v]; testi = [t for t in test if t['age'] == 0]
            per[(v, 'base')] = (sse(test, target, 'manh', 1.0, kind), sse(testi, target, 'manh', 1.0, kind), len(test), len(testi))
            for d in DS:
                per[(v, d)] = (sse(test, target, form, 1.0, kind, 1.0, d), sse(testi, target, form, 1.0, kind, 1.0, d))
        idx = 0 if train_on == 'all' else 1
        TB = sum(per[(v, 'base')][0] for v in VERS); TBI = sum(per[(v, 'base')][1] for v in VERS)
        tc = tci = 0; wins = winsi = 0; ds = []; detail = []
        for v in VERS:
            d = min(DS, key=lambda d: sum(per[(w, d)][idx] for w in VERS if w != v))
            ds.append(d)
            a, ai = per[(v, d)]; b, bi, n, ni = per[(v, 'base')]
            tc += a; tci += ai; wins += a < b - 1e-9; winsi += ai < bi - 1e-9
            detail.append(f"v{v} {a / max(n, 1):.2f}/{b / max(n, 1):.2f} inv {ai / max(ni, 1):.2f}/{bi / max(ni, 1):.2f} (n {n}, {ni})")
        full = {d: (sum(per[(v, d)][0] for v in VERS) / TB, sum(per[(v, d)][1] for v in VERS) / TBI) for d in DS}
        print(f"{form:5s} λ=1, d appris sur {train_on:3s} : VC tous {tc / TB:.3f} ({wins}/{len(VERS)}), VC invocations {tci / TBI:.3f} ({winsi}/{len(VERS)}), d {ds} ; "
              + " ".join(f"d={d}: {x[0]:.3f}/{x[1]:.3f}" for d, x in full.items()))
        if os.environ.get('DETAIL'): print("      " + " ; ".join(detail))
