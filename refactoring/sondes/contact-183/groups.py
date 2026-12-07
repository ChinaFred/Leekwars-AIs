"""Fiche 183 : erreur (W) de la base et de la forme retenue par groupe (version, modèle, seul/équipe, test/classé), et contact médian."""
import sys, os, math, collections, statistics as st
sys.argv = sys.argv[:1] + ['all']
from fit import R, annotate, contact, loss

annotate('all'); annotate('leeks')
VERS = os.environ.get('VERS', "15,20,29,30,31,32,33,34,35").split(",")
models = set(os.environ.get('MODELS', 'iced_bulb,rocky_bulb,puny_bulb').split(','))
by = os.environ.get('BY', 'ver,model').split(',')
sample = os.environ.get('SAMPLE', 'all')
rows = [t for t in R if t['ver'] in VERS and t['model'] in models and (sample == 'all' or t['age'] == 0)]
G = collections.defaultdict(list)
for t in rows:
    key = tuple(('équipe' if t['team'] else 'seul') if k == 'team' else ('test' if t['test'] else 'classé') if k == 'test' else t[k] for k in by)
    G[key].append(t)
FORMS = [('base', 'manh', 1.0, 0), ('retenue', 'hyb', 1.0, 1), ('sans case', 'manhu', 1.0, 1)]
print(f"{sample}, groupes {by} ; erreur W moyenne par forme ; âge réel médian (non censurés) ; contact prévu médian base -> retenue")
tot = collections.Counter()
for key in sorted(G, key=lambda k: tuple((int(x) if str(x).isdigit() else 0, str(x)) for x in k)):
    ts = G[key]
    errs = []
    for name, form, lam, d in FORMS:
        e = sum(loss(t, 'all', contact(t, 'all', form, lam, 1.0, d)) for t in ts) / len(ts)
        errs.append(f"{name} {e:.2f}")
        tot[name] += e * len(ts)
    act = [t['act_all'][0] for t in ts if not t['act_all'][1]]
    pb = [contact(t, 'all', 'manh', 1.0) for t in ts]; pr = [contact(t, 'all', 'hyb', 1.0, 1.0, 1) for t in ts]
    med = lambda xs: st.median(xs) if xs else float('nan')
    print(f"  {key}: n {len(ts)} | " + ", ".join(errs) + f" | réel {med(act)} (censurés {sum(t['act_all'][1] for t in ts)}) | prévu {med(pb)} -> {med(pr)}")
n = len(rows)
print("  total : " + ", ".join(f"{k} {v / n:.3f}" for k, v in tot.items()))
