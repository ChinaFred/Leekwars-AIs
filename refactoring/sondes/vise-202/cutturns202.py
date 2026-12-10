"""Fiche 202 (hors dépôt) : tours dont le nombre de lignes de coupure change entre deux bancs, avec leurs lignes. python3 -I cutturns202.py <a>:<côté> <b>:<côté>"""
import json, re, sys
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in sys.argv[1:3])


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None:
            continue
        for t in s.get('turns', []):
            out[(u['fight'], u['name'], t['round'], t['bulb'])] = (t['cuts'] or 0, [l[:220] for l in t['search'] if re.search('COUPURE|SEARCH CUT', l)], t['ops'])
    return out


A, B = load(pa, sa), load(pb, sb)
up = down = 0
for k in sorted(set(A) & set(B)):
    if A[k][0] != B[k][0]:
        up += max(0, B[k][0] - A[k][0])
        down += max(0, A[k][0] - B[k][0])
        print(k, A[k][0], '->', B[k][0], 'ops', A[k][2], '->', B[k][2])
        for l in B[k][1]:
            print('   +', l)
print('hausse', up, 'baisse', down)
