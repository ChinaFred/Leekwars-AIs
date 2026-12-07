"""Fiche 183 : toutes les formes (distance de Manhattan, marche jusqu'à la case ennemie, jusqu'au losange de portée, jusqu'à la zone de
tir), λ (PM ennemis), retard d ; VC par version (appris sur tous les tours, évalué sur tous les tours et sur les invocations)."""
import sys, os, math
sys.argv = sys.argv[:1] + ['all']
from fit import R, annotate, sse

annotate('all'); annotate('leeks')
VERS = os.environ.get('VERS', "15,20,29,30,31,32,33,34,35").split(",")
target = os.environ.get('TARGET', 'all')
models = set(os.environ.get('MODELS', 'iced_bulb,rocky_bulb').split(','))
kind = os.environ.get('KIND', 'W')
train_on = os.environ.get('TRAIN', 'all')  # all | inv
rows = [t for t in R if t['ver'] in VERS and t['model'] in models]
LS = [round(x * 0.05, 2) for x in range(0, 21)]
DS = [0, 1, 2]
FORMS = os.environ.get('FORMS', 'manh,walk_e,walk_r,walk').split(',')
print(f"cible {target}, modèles {sorted(models)}, erreur {kind}, appris sur {train_on} ; {len(rows)} tours, {sum(t['age'] == 0 for t in rows)} invocations")
base = {v: (sse([t for t in rows if t['ver'] == v], target, 'manh', 1.0, kind),
            sse([t for t in rows if t['ver'] == v and t['age'] == 0], target, 'manh', 1.0, kind)) for v in VERS}
TB = sum(b[0] for b in base.values()); TBI = sum(b[1] for b in base.values())
for form in FORMS:
    for with_d in (False, True):
        grid = [(lam, d) for lam in LS for d in (DS if with_d else [0])]
        # erreur par version pour chaque (λ, d), une fois
        per = {}
        for v in VERS:
            test = [t for t in rows if t['ver'] == v]; testi = [t for t in test if t['age'] == 0]
            for lam, d in grid:
                per[(v, lam, d)] = (sse(test, target, form, lam, kind, 1.0, d), sse(testi, target, form, lam, kind, 1.0, d))
        idx = 0 if train_on == 'all' else 1
        full = min(grid, key=lambda g: sum(per[(v, *g)][idx] for v in VERS))
        tc = tci = 0; wins = winsi = 0; pars = []
        for v in VERS:
            g = min(grid, key=lambda g: sum(per[(w, *g)][idx] for w in VERS if w != v))
            pars.append(g)
            a, ai = per[(v, *g)]
            tc += a; tci += ai; wins += a < base[v][0] - 1e-9; winsi += ai < base[v][1] - 1e-9
        e_all = sum(per[(v, *full)][0] for v in VERS); e_inv = sum(per[(v, *full)][1] for v in VERS)
        l1 = sum(per[(v, 1.0, 0)][0] for v in VERS)
        print(f"{form:7s} {'λ,d' if with_d else 'λ  '} : ajusté {full} -> tous {e_all / TB:.3f}, invocations {e_inv / TBI:.3f} | VC tous {tc / TB:.3f} ({wins}/{len(VERS)}), "
              f"VC invocations {tci / TBI:.3f} ({winsi}/{len(VERS)}) | λ=1 d=0 tous {l1 / TB:.3f} | paramètres VC {sorted(set(pars))}")
