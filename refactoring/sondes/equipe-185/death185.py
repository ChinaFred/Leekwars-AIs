"""Chance de mort des étapes choisies (tours fidèles de poireau) : part portée par les étapes à chance P (létalité du monde raté), par
tranche de P, et part des tours changés. python3 -I death185.py <fichiers.jsonl>... A B"""
import json, sys, collections
paths, SA, SB = sys.argv[1:-2], sys.argv[-2], sys.argv[-1]
units = {}
for path in paths:
    for line in open(path):
        u = json.loads(line)
        k = (u['fight'], u['leek'])
        if k in units:
            units[k]['sides'].update(u['sides'])
        else:
            units[k] = u
acc = collections.defaultdict(lambda: [0, 0.0, 0.0])
rows = []
for u in units.values():
    sa, sb = u['sides'].get(SA), u['sides'].get(SB)
    if sa is None or sb is None or 'unplayable' in sa or 'unplayable' in sb:
        continue
    A = {(t['entity'], t['start']): t for t in sa['turns']}
    B = {(t['entity'], t['start']): t for t in sb['turns']}
    keys = sorted(set(A) & set(B), key=lambda k: k[1])
    split = next((k[1] for k in keys if A[k]['calls'] != B[k]['calls'] or A[k]['error'] or B[k]['error']), float('inf'))
    for key in keys:
        a, b = A[key], B[key]
        if a['bulb'] or a['causes'] or b['causes'] or a['error'] or b['error'] or key[1] > split:
            continue
        ha, hb = a.get('hook') or {}, b.get('hook') or {}
        da, db = ha.get('death', 0) or 0, hb.get('death', 0) or 0
        if da == 0 and db == 0:
            continue
        p = hb.get('chance')
        band = 'B sans P' if p is None else ('B P >= 0,999' if p >= 0.999 else 'B P < 0,999')
        changed = 'changé' if a['calls'] != b['calls'] else 'même'
        for tag in (band + ' ' + changed, 'total ' + changed, 'total'):
            acc[tag][0] += 1
            acc[tag][1] += da
            acc[tag][2] += db
        if changed == 'changé' and db - da > 0.1:
            rows.append(f"v{u['version']} {u['fight']}:T{a['round']} {u['name']} mort {da:.2f} -> {db:.2f} P {p} | {(a.get('chosen') or '-')[15:120]} || {(b.get('chosen') or '-')[15:150]}")
for tag in sorted(acc):
    n, da, db = acc[tag]
    print(f'{tag:30s} tours {n:4d}  Σ mort {SA} {da:6.2f}  {SB} {db:6.2f}  écart {db - da:+6.2f}')
if '--liste' in sys.argv[0:1] or True:
    print()
    for r in rows:
        print(r[:330])
