"""Fiche 195 : tours fidèles changés des poireaux (règle de ana185.py) classés corrigés ou dégradés : espérance de mise à mort du tour joué (sûre 1,
tentative P) puis dégâts prévus (P × PV + (1 − P) × dégâts) ; chance de mort de l'étape choisie. python3 -I fixbad195.py <a.jsonl>... A B"""
import json, sys, collections
args = sys.argv[1:]
SA, SB = args[-2], args[-1]
units = {}
for path in args[:-2]:
    for line in open(path):
        u = json.loads(line)
        k = (u['fight'], u['leek'])
        if k in units:
            units[k]['sides'].update(u['sides'])
        else:
            units[k] = u


def ek(t):
    h = t.get('hook') or {}
    if h.get('won') or h.get('kills'):
        return 1.0
    return h.get('chance') or 0.0


def dmg(t):
    h = t.get('hook') or {}
    if h.get('chance') is not None and h.get('follow') is None and h.get('life') is not None:
        return h['chance'] * h['life'] + (1 - h['chance']) * h['damage']
    return h.get('damage') or 0.0


st = collections.Counter()
for u in units.values():
    sa, sb = u['sides'].get(SA), u['sides'].get(SB)
    if sa is None or sb is None or 'unplayable' in sa or 'unplayable' in sb:
        continue
    A = {(t['entity'], t['start']): t for t in sa['turns']}
    B = {(t['entity'], t['start']): t for t in sb['turns']}
    keys = sorted(set(A) & set(B), key=lambda k: k[1])
    split = next((k[1] for k in keys if A[k]['calls'] != B[k]['calls'] or A[k]['error'] or B[k]['error']), float('inf'))
    for key in keys:
        a, b = A[key], B[key]
        if a['causes'] or b['causes'] or a['error'] or b['error'] or a['bulb'] or key[1] > split or a['calls'] == b['calls']:
            continue
        st['changés'] += 1
        da, db = (a.get('hook') or {}).get('death') or 0, (b.get('hook') or {}).get('death') or 0
        st['Σ mort A'] += da
        st['Σ mort B'] += db
        if db > da + 1e-9:
            st['mort plus haute'] += 1
        if db < da - 1e-9:
            st['mort plus basse'] += 1
        ka, kb = ek(a), ek(b)
        if abs(kb - ka) > 1e-9:
            st['corrigés' if kb > ka else 'dégradés'] += 1
        elif abs(dmg(b) - dmg(a)) > 1e-6:
            st['corrigés' if dmg(b) > dmg(a) else 'dégradés'] += 1
        else:
            st['égaux'] += 1
for k in sorted(st):
    v = st[k]
    print(f'  {k:20s} {v:.2f}' if isinstance(v, float) else f'  {k:20s} {v}')
