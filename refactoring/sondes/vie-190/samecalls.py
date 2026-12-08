"""Fiche 190 : tours de poireau fidèles aux mêmes appels dont l'étape choisie (crochet __chosen119) diffère entre deux côtés : cible, mise à
mort, chance P, dégâts prévus. python3 -I samecalls.py <a.jsonl> <côté a> <b.jsonl> <côté b>"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is not None and 'turns' in s:
            out[(u['fight'], u['leek'])] = (u, s)
    return out


def expect(h):
    if h is None:
        return 0.0
    return 1.0 if h['won'] or h['kills'] else h['chance'] or 0.0


A, B = load(pa, sa), load(pb, sb)
n = 0
for key in sorted(set(A) & set(B)):
    u, sa_ = A[key]
    _, sb_ = B[key]
    ta = {(t['entity'], t['start']): t for t in sa_['turns']}
    tb = {(t['entity'], t['start']): t for t in sb_['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if a['bulb'] or a['causes'] or b['causes'] or a['error'] or b['error'] or k[1] > split or a['calls'] != b['calls']:
            continue
        ha, hb = a.get('hook'), b.get('hook')
        fa = None if ha is None else (ha['target'], ha['kills'], ha['won'], ha['chance'], round(ha['damage'], 1))
        fb = None if hb is None else (hb['target'], hb['kills'], hb['won'], hb['chance'], round(hb['damage'], 1))
        if fa != fb:
            n += 1
            print(f"{u['fight']} T{a['round']} {u['name']} : {fa} -> {fb} (espérance {expect(ha):.2f} -> {expect(hb):.2f})")
print(f'{n} tours aux mêmes appels dont l\'étape choisie diffère')
