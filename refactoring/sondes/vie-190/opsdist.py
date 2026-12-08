"""Fiche 190 : distribution des écarts d'ops par tour de poireau fidèle et inchangé entre deux côtés. python3 -I opsdist.py <a> <côté a> <b> <côté b>"""
import json, sys, statistics
pa, sa, pb, sb = sys.argv[1:5]


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is not None and 'turns' in s:
            out[(u['fight'], u['leek'])] = s
    return out


A, B = load(pa, sa), load(pb, sb)
rel = []
same = up = down = 0
for key in set(A) & set(B):
    ta = {(t['entity'], t['start']): t for t in A[key]['turns']}
    tb = {(t['entity'], t['start']): t for t in B[key]['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if a['bulb'] or a['ops'] is None or b['ops'] is None or k[1] > split or a['calls'] != b['calls']:
            continue
        if b['ops'] == a['ops']:
            same += 1
        elif b['ops'] > a['ops']:
            up += 1
        else:
            down += 1
        rel.append(b['ops'] / a['ops'] - 1)
print(f'tours {len(rel)} : ops égales {same}, en hausse {up}, en baisse {down} ; écart relatif médian {100 * statistics.median(rel):+.3f} %, '
      f'moyen {100 * statistics.mean(rel):+.3f} %')
q = sorted(rel)
print('quantiles 10/25/75/90 % :', ' '.join(f'{100 * q[int(len(q) * f)]:+.3f}' for f in (0.1, 0.25, 0.75, 0.9)))
