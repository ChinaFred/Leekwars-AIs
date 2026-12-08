"""Fiche 177 relancée sur la v40 : sur les tours fidèles changés des poireaux (même règle que ana185.py), espérance des mises à mort du tour
joué (sûre : 1, tentative : P) qui baisse et qui monte. python3 -I killsplit.py <a.jsonl> <côté a> <b.jsonl> <côté b>"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is not None and 'turns' in s:
            out[(u['fight'], u['leek'])] = s
    return out


def ex(t):
    h = t.get('hook')
    if h is None:
        return 0.0
    if h['won'] or h['kills']:
        return 1.0
    return h['chance'] or 0.0


A, B = load(pa, sa), load(pb, sb)
down = up = 0.0
nd = nu = 0
for key in set(A) & set(B):
    ta = {(t['entity'], t['start']): t for t in A[key]['turns']}
    tb = {(t['entity'], t['start']): t for t in B[key]['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if a['bulb'] or a['causes'] or b['causes'] or a['error'] or b['error'] or k[1] > split or a['calls'] == b['calls']:
            continue
        d = ex(b) - ex(a)
        if d < -1e-9:
            down += d
            nd += 1
        elif d > 1e-9:
            up += d
            nu += 1
print(f'{sb} : baisse {down:+.2f} sur {nd} tours, hausse {up:+.2f} sur {nu} tours, net {down + up:+.2f}')
