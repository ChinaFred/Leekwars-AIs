"""Coût par côté : opérations moyennes et max des tours de poireau fidèles, coupures (lignes COUPURE), tours au-delà de 90 % du max.
  python3 cost.py out/*.jsonl [--show]"""
import json, sys, collections
SHOW = '--show' in sys.argv
agg = collections.defaultdict(lambda: collections.Counter())
mx = collections.defaultdict(float)
shown = False
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    names = None
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': names = d['sides']; continue
        if 'rows' not in d: continue
        for r in d['rows']:
            sides = r['sides']
            if sides is None or any(s is None for s in sides): continue
            if SHOW and not shown:
                print({k: sides[0][k] for k in ('work', 'cuts', 'depth')}, [s for s in sides if s['cuts']][:1]); shown = True
            for name, s in zip(names, sides):
                a = agg[name]
                ops = s.get('work') or 0
                a['tours'] += 1
                a['ops'] += ops
                mx[name] = max(mx[name], ops)
                cuts = s.get('cuts')
                a['coupures'] += (len(cuts) if isinstance(cuts, list) else (cuts or 0))
for name, a in agg.items():
    print(f"{name}: tours {a['tours']}, ops moyennes {a['ops'] / max(1, a['tours']):.0f}, max {mx[name]:.0f}, coupures {a['coupures']}")
