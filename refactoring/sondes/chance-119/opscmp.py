"""Coût modélisé par côté (banc de coût, builds instrumentés) : opérations du tour (`ops`), de la planification (`[Book] planning ops`),
coupures (lignes COUPURE), sur les tours de poireau ; écart apparié A → B sur les tours où les deux rejeux existent.
  python3 opscmp.py outc/*.jsonl"""
import json, re, sys, statistics
PLAN = re.compile(r'planning ops: (\d+)')
pairs = []
cuts = {}
for path in sys.argv[1:]:
    names = None
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head':
            names = d['sides']
            continue
        if 'rows' not in d:
            continue
        for r in d['rows']:
            s = r['sides']
            if any(x is None for x in s):
                continue
            ops = [x.get('ops') or 0 for x in s]
            plan = [int(PLAN.search(x.get('plan') or '').group(1)) if PLAN.search(x.get('plan') or '') else 0 for x in s]
            for n, x in zip(names, s):
                cuts[n] = cuts.get(n, 0) + len(x.get('cuts') or [])
            pairs.append((ops, plan, r['start'], d['fight'], d['leek'], r['round']))
print('côtés', names, 'tours', len(pairs))
for i, n in enumerate(names):
    o = [p[0][i] for p in pairs]
    pl = [p[1][i] for p in pairs]
    print(f"{n}: ops moyennes {statistics.mean(o):.0f}, médiane {statistics.median(o):.0f}, max {max(o)}, planification moyenne {statistics.mean(pl):.0f}, coupures {cuts[n]}")
d = [p[0][1] - p[0][0] for p in pairs]
dp = [p[1][1] - p[1][0] for p in pairs]
print(f"écart B − A : ops moyen {statistics.mean(d):+.0f} ({100 * statistics.mean(d) / statistics.mean([p[0][0] for p in pairs]):+.2f} %), médian {statistics.median(d):+.0f}, max {max(d):+d}, min {min(d):+d}")
print(f"planification : moyen {statistics.mean(dp):+.0f} ({100 * statistics.mean(dp) / max(1, statistics.mean([p[1][0] for p in pairs])):+.2f} %)")
top = sorted(pairs, key=lambda p: p[0][1] - p[0][0], reverse=True)[:5]
for p in top:
    print('  +', p[0][1] - p[0][0], p[3], p[4], 'T', p[5], 'A', p[0][0], 'B', p[0][1])
print('max A', max(p[0][0] for p in pairs), 'max B', max(p[0][1] for p in pairs))
