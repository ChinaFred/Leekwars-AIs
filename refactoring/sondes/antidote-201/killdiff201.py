"""Fiche 201 (copie de expkills.py, liste des tours dont l'espérance change). Fiche 177 relancée sur la v40 : espérance des mises à mort prévues au tour joué (sûre : 1 par cible tuée, tentative : sa chance P), sur les
tours fidèles des poireaux (même règle que ana185.py), et sa variation sur les tours changés. python3 -I expkills.py <a.jsonl> <côté a> <b.jsonl> <côté b>"""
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


def expect(t):
    h = t.get('hook')
    if h is None:
        return 0.0
    if h['won'] or h['kills']:
        return 1.0
    return h['chance'] or 0.0


A, B = load(pa, sa), load(pb, sb)
tot = [0.0, 0.0]
chg = [0.0, 0.0]
n = 0
for key in set(A) & set(B):
    ta = {(t['entity'], t['start']): t for t in A[key]['turns']}
    tb = {(t['entity'], t['start']): t for t in B[key]['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if a['bulb'] or a['causes'] or b['causes'] or a['error'] or b['error'] or k[1] > split:
            continue
        ea, eb = expect(a), expect(b)
        tot[0] += ea; tot[1] += eb
        if a['calls'] != b['calls']:
            chg[0] += ea; chg[1] += eb; n += 1
            if abs(ea - eb) > 1e-9: print('  ', key[0], a['round'], round(ea, 2), '->', round(eb, 2), '|', (a.get('chosen') or '')[15:140], '|', (b.get('chosen') or '')[15:140])
print(f'mises à mort prévues au tour joué (Σ sûres + Σ P), tours fidèles de poireau : {sa} {tot[0]:.2f}, {sb} {tot[1]:.2f} ({tot[1] - tot[0]:+.2f})')
print(f'  dont tours changés ({n}) : {sa} {chg[0]:.2f}, {sb} {chg[1]:.2f} ({chg[1] - chg[0]:+.2f})')
