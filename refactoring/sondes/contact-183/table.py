"""Fiche 183 : contact réel contre contact prévu (tableau croisé), tours hors portée ce tour."""
import sys, os, math, collections
sys.argv = sys.argv[:1] + ['all']
from fit import R, annotate, contact

annotate('all'); annotate('leeks')
VERS = os.environ.get('VERS', "15,20,29,30,31,32,33,34,35").split(",")
models = set(os.environ.get('MODELS', 'iced_bulb,rocky_bulb').split(','))
sample = os.environ.get('SAMPLE', 'all')
form = os.environ.get('FORM', 'manh'); lam = float(os.environ.get('LAM', '1')); d = int(os.environ.get('D', '0'))
rows = [t for t in R if t['ver'] in VERS and t['model'] in models and (sample == 'all' or t['age'] == 0)]
T = collections.Counter()
for t in rows:
    p = contact(t, 'all', form, lam, 1.0, d)
    a, cens = t['act_all']
    pk = min(p, 4) if p != math.inf else 4
    ak = f">={a}" if cens and a < 4 else str(min(a, 4))
    T[(pk, ak)] += 1
cols = ['0', '1', '2', '3', '4', '>=1', '>=2', '>=3']
print(f"forme {form} λ {lam} d {d}, {sample}, {len(rows)} tours ; lignes : prévu (4 = 4 et plus), colonnes : réel (>=n : censuré)")
print("prévu " + " ".join(f"{c:>6s}" for c in cols))
for pk in range(5):
    print(f"{pk:5d} " + " ".join(f"{T[(pk, c)]:6d}" for c in cols))
