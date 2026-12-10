"""Fiche 202 (hors dépôt) : tours aux appels ou coupures différents entre deux bancs, avec poireau, ops, coupures et puces visées portées.
python3 -I diff3339.py <a.jsonl>:<côté> <b.jsonl>:<côté>"""
import json, sys, collections
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in sys.argv[1:3])


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        if side not in u['sides']:
            continue
        for t in u['sides'][side].get('turns', []):
            out[(u['fight'], u['name'], u['version'], t['round'], t['entity'], t['start'])] = t
    return out


A, B = load(pa, sa), load(pb, sb)
common = sorted(set(A) & set(B))
tot = collections.defaultdict(lambda: [0, 0, 0])
for k in common:
    tot[k[1]][0] += 1
    tot[k[1]][1] += A[k]['ops'] or 0
    tot[k[1]][2] += B[k]['ops'] or 0
for name, (n, a, b) in sorted(tot.items()):
    print(f'{name}: {n} tours, ops {a / n / 1e6:.3f} -> {b / n / 1e6:.3f} M ({100 * b / max(1, a) - 100:+.2f} %)')
print('coupures', sum(A[k]['cuts'] or 0 for k in common), '->', sum(B[k]['cuts'] or 0 for k in common))
for k in common:
    a, b = A[k], B[k]
    if a['calls'] != b['calls'] or a['cuts'] != b['cuts']:
        print(k, 'bulbe' if a['bulb'] else '', 'appels' if a['calls'] != b['calls'] else '', f"coupures {a['cuts']} -> {b['cuts']}", f"ops {a['ops']} -> {b['ops']}")
        if a['calls'] != b['calls']:
            print('   ', a['calls'], '\n   ', b['calls'])
