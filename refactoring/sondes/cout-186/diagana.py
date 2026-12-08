"""Fiche 186 : distribution des lectures de la chance de tuer par rapport dégâts moyens / PV (diag186.py), tours de poireau.
python3 -I diagana.py <bench.jsonl> <côté>"""
import json, sys
path, side = sys.argv[1], sys.argv[2]
agg = {}
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb']:
            continue
        for k, v in (t.get('diag') or {}).items():
            e = agg.setdefault(k, [0, 0, 0.0, 0.0])
            e[0] += v[0]; e[1] += v[1]; e[2] += v[2]; e[3] = max(e[3], v[3])
for where in ('read', 'step'):
    rows = sorted((int(k[len(where):]), v) for k, v in agg.items() if k.startswith(where))
    total = sum(v[0] for _, v in rows)
    mass = sum(v[2] for _, v in rows)
    print(f'== {where} : {total} lectures, P > 0 : {sum(v[1] for _, v in rows)}, somme de P {mass:.1f}')
    cum = cmass = 0
    for b, v in rows:
        cum += v[0]; cmass += v[2]
        print(f'  [{b / 20:.2f}, {(b + 1) / 20:.2f}) lectures {v[0]:8d} ({100 * cum / total:5.1f} % cumulé)  P>0 {v[1]:6d}  somme P {v[2]:8.2f} ({100 * cmass / max(mass, 1e-9):5.1f} % cumulé)  P max {v[3]:.3f}')
