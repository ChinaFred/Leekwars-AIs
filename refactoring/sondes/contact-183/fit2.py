"""Fiche 183 : formes à deux paramètres (μ × PM du bulbe + λ × PM de l'ennemi) et retard additif, VC par version ; λ appris sur un
échantillon, évalué sur un autre (invocations / tous les tours)."""
import sys, os, math
sys.argv = sys.argv[:1] + ['all']
from fit import R, annotate, sse, LAMS

annotate('all'); annotate('leeks')
VERS = ["15", "20", "29", "30", "31", "32", "33", "34", "35"]
target = os.environ.get('TARGET', 'all')
models = set(os.environ.get('MODELS', 'iced_bulb,rocky_bulb').split(','))
kind = os.environ.get('KIND', 'W')
rows = [t for t in R if t['ver'] in VERS and t['model'] in models]
inv = [t for t in rows if t['age'] == 0]
MUS = [round(x * 0.1, 1) for x in range(0, 11)]
LS = [round(x * 0.05, 2) for x in range(0, 21)]


def best2(train, form):
    return min((sse(train, target, form, lam, kind, mu), mu, lam) for mu in MUS for lam in LS)


for form in ('manh', 'walk'):
    for name, sample in (('tous les tours', rows), ('invocations', inv)):
        e, mu, lam = best2(sample, form)
        b = sse(sample, target, 'manh', 1.0, kind)
        print(f"{form} {name} : μ* {mu}, λ* {lam}, erreur {e / len(sample):.4f} (base {b / len(sample):.4f})")
    # VC par version, deux paramètres, sur tous les tours ; évaluée aussi sur les invocations de la version laissée
    tc = tb = ti = tib = 0; wins = winsi = 0; pars = []
    for v in VERS:
        train = [t for t in rows if t['ver'] != v]
        e, mu, lam = best2(train, form)
        pars.append((mu, lam))
        test = [t for t in rows if t['ver'] == v]; testi = [t for t in test if t['age'] == 0]
        a = sse(test, target, form, lam, kind, mu); b = sse(test, target, 'manh', 1.0, kind)
        ai = sse(testi, target, form, lam, kind, mu); bi = sse(testi, target, 'manh', 1.0, kind)
        tc += a; tb += b; ti += ai; tib += bi; wins += a < b; winsi += ai < bi
    print(f"  VC 2 paramètres ({form}, appris sur tous les tours) : tous les tours {tc / tb:.3f} ({wins}/9), invocations {ti / tib:.3f} ({winsi}/9), paramètres {pars}")
    # VC un paramètre (μ = 1) appris sur tous les tours, évalué sur les invocations
    tc = tb = ti = tib = 0; wins = winsi = 0; lams = []
    for v in VERS:
        train = [t for t in rows if t['ver'] != v]
        e, lam = min((sse(train, target, form, lam, kind), lam) for lam in LAMS)
        lams.append(lam)
        test = [t for t in rows if t['ver'] == v]; testi = [t for t in test if t['age'] == 0]
        a = sse(test, target, form, lam, kind); b = sse(test, target, 'manh', 1.0, kind)
        ai = sse(testi, target, form, lam, kind); bi = sse(testi, target, 'manh', 1.0, kind)
        tc += a; tb += b; ti += ai; tib += bi; wins += a < b; winsi += ai < bi
    print(f"  VC λ seul ({form}, appris sur tous les tours) : tous les tours {tc / tb:.3f} ({wins}/9), invocations {ti / tib:.3f} ({winsi}/9), λ {lams}")
    # retard additif d (contact = 0 si à portée, sinon ceil(écart / (PM bulbe + PM ennemi)) + d)
    for name, sample in (('tous les tours', rows), ('invocations', inv)):
        res = min((sse(sample, target, form, 1.0, kind, 1.0, d), d) for d in range(0, 5))
        print(f"  {form} retard additif sur {name} : d* {res[1]}, erreur {res[0] / len(sample):.4f}")
