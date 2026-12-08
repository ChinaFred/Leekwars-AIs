"""Fiche 190 : ops et COUPURE tour par tour entre deux côtés, sur les tours de poireau fidèles (même règle que ana185.py), séparés en tours
inchangés (mêmes appels) et changés ; liste les plus fortes hausses. python3 -I opsdiff.py <a.jsonl> <côté a> <b.jsonl> <côté b> [n]"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]
N = int(sys.argv[5]) if len(sys.argv) > 5 else 15


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is not None and 'turns' in s:
            out[(u['fight'], u['leek'])] = (u, s)
    return out


A, B = load(pa, sa), load(pb, sb)
tot = {'inchangés': [0, 0, 0, 0, 0], 'changés': [0, 0, 0, 0, 0]}
rows = []
for key in sorted(set(A) & set(B)):
    u, a_side = A[key]
    _, b_side = B[key]
    ta = {(t['entity'], t['start']): t for t in a_side['turns']}
    tb = {(t['entity'], t['start']): t for t in b_side['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if a['bulb'] or a['ops'] is None or b['ops'] is None or k[1] > split:
            continue
        group = 'inchangés' if a['calls'] == b['calls'] else 'changés'
        g = tot[group]
        g[0] += 1; g[1] += a['ops']; g[2] += b['ops']; g[3] += a.get('cuts') or 0; g[4] += b.get('cuts') or 0
        rows.append((b['ops'] - a['ops'], (b.get('cuts') or 0) - (a.get('cuts') or 0), u['fight'], a['round'], u['name'], group, a['ops'], b['ops']))
for group, (n, oa, ob, ca, cb) in tot.items():
    if n:
        print(f'{group:9s} tours {n:5d}  ops {oa / 1e6:9.1f} M -> {ob / 1e6:9.1f} M ({100 * (ob / oa - 1):+.3f} %)  COUPURE {ca} -> {cb}')
rows.sort(reverse=True)
print('plus fortes hausses :')
for d, dc, fight, rnd, name, group, oa, ob in rows[:N]:
    print(f'  {fight} T{rnd} {name:13s} {group:9s} {oa / 1e6:6.2f} -> {ob / 1e6:6.2f} M ({d / 1e6:+.2f})  COUPURE {dc:+d}')
print('plus fortes baisses :')
for d, dc, fight, rnd, name, group, oa, ob in rows[-5:]:
    print(f'  {fight} T{rnd} {name:13s} {group:9s} {oa / 1e6:6.2f} -> {ob / 1e6:6.2f} M ({d / 1e6:+.2f})  COUPURE {dc:+d}')
