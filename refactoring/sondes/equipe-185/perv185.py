"""Fiche 185 : par version, gain du modèle a(type)·part ajusté hors version sur cette version, et pente ajustée sur la version seule.
python3 -I perv185.py meas.jsonl [--ranked]"""
import runpy, sys, collections
sys.argv = [sys.argv[0]] + sys.argv[1:]
import io, contextlib
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    g = runpy.run_path(sys.argv[0].replace('perv185.py', 'fit185.py'), run_name='fit')
samples, versions, cum, fit_slope = g['samples'], g['versions'], g['cum'], g['fit_slope']

for kind in ('leek', 'bulb'):
    rows = [s for s in samples if s['F'] == kind]
    for h in (1, 3):
        print(f'\n== victime {kind}, horizon {h}')
        better = 0
        tested = 0
        for v in versions:
            test = [s for s in rows if s['v'] == v]
            train = [s for s in rows if s['v'] != v]
            if len(test) < 100 or not any(cum(s, h) for s in test):
                continue
            a = fit_slope(train, lambda s: s['x'], lambda s: cum(s, h))
            own = fit_slope(test, lambda s: s['x'], lambda s: cum(s, h))
            e0 = sum(cum(s, h) ** 2 for s in test) / len(test)
            e1 = sum((cum(s, h) - a * s['x']) ** 2 for s in test) / len(test)
            tested += 1
            better += e1 < e0
            print(f'  v{v:2d} n={len(test):6d}  a hors v {a:.4f}  a seule {own:.4f}  EQM 0 {e0:9.1f}  a·part {e1:9.1f}  gain {100 * (e0 - e1) / e0:6.1f} %')
        print(f'  versions où a·part bat 0 : {better}/{tested}')
