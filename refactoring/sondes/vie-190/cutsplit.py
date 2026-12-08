"""Fiche 190 : lignes COUPURE/SEARCH CUT de deux côtés, réparties en tours de poireau fidèles (aucun écart d'appels avant, même règle que
ana185.py), non fidèles, et tours de bulbe ; puis les tours fidèles dont le compte change. python3 -I cutsplit.py <a> <côté a> <b> <côté b>"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s and 'turns' in s:
            out[(u['fight'], u['leek'])] = (u, s)
    return out


A, B = load(pa, sa), load(pb, sb)
tot = {'fidèle': [0, 0], 'non fidèle': [0, 0], 'bulbe': [0, 0]}
rows = []
for key in set(A) & set(B):
    u, a_side = A[key]
    ta = {(t['entity'], t['start']): t for t in a_side['turns']}
    tb = {(t['entity'], t['start']): t for t in B[key][1]['turns']}
    keys = sorted(set(ta) | set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if k in ta and k in tb and (ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error'])), float('inf'))
    for k in keys:
        for side, T in ((0, ta), (1, tb)):
            t = T.get(k)
            if t is not None:
                g = 'bulbe' if t['bulb'] else ('fidèle' if k[1] <= split else 'non fidèle')
                tot[g][side] += t['cuts'] or 0
        if k in ta and k in tb and not ta[k]['bulb'] and k[1] <= split and (ta[k]['cuts'] or 0) != (tb[k]['cuts'] or 0):
            rows.append((u['fight'], ta[k]['round'], u['name'], ta[k]['cuts'], tb[k]['cuts'], ta[k]['ops'], tb[k]['ops'], ta[k]['calls'] == tb[k]['calls']))
print(tot)
for f, r, n, ca, cb, oa, ob, same in sorted(rows):
    print(f'  {f} T{r} {n:14s} COUPURE {ca} -> {cb}  ops {oa / 1e6:.2f} -> {ob / 1e6:.2f} M  {"mêmes appels" if same else "changé"}')
