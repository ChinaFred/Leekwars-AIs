"""Fiche 177 relancée sur la v40 : classe les tours fidèles changés (même règle que ana185.py) en corrigés et dégradés, poireaux et bulbes à part.
Dégradé : mise à mort au tour joué perdue (sûre ou P → rien), sûre → P, ou, sans changement de mise à mort, moins de dégâts prévus au tour joué.
Corrigé : l'inverse. Égal : mêmes dégâts (à 0,5 près) et même mise à mort.
python3 -I cls.py <a.jsonl> <côté a> <b.jsonl> <côté b> [--liste]"""
import json, sys, collections
pa, sa, pb, sb = sys.argv[1:5]
LIST = '--liste' in sys.argv


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        out[(u['fight'], u['leek'])] = (u, s)
    return out


def planned(t):
    h = t.get('hook')
    if h is None:
        return None
    if h['won'] or h['kills']:
        return 'sure'
    if h['chance'] is not None:
        return 'P'
    return None


def dmg(t):
    h = t.get('hook')
    if h is None:
        return 0.0
    if h['chance'] is not None and h['follow'] is None and h['life'] is not None:
        return h['chance'] * h['life'] + (1 - h['chance']) * h['damage']
    return h['damage']


RANK = {None: 0, 'P': 1, 'sure': 2}
A, B = load(pa, sa), load(pb, sb)
st = collections.Counter()
delta = collections.Counter()
rows = []
for key in sorted(set(A) & set(B)):
    u, x = A[key]
    _, y = B[key]
    ta = {(t['entity'], t['start']): t for t in x['turns']}
    tb = {(t['entity'], t['start']): t for t in y['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if a['causes'] or b['causes'] or a['error'] or b['error'] or k[1] > split or a['calls'] == b['calls']:
            continue
        who = 'bulbe' if a['bulb'] else 'poireau'
        ka, kb = planned(a), planned(b)
        da, db = dmg(a), dmg(b)
        if RANK[kb] < RANK[ka]:
            verdict = 'dégradé (mise à mort)'
        elif RANK[kb] > RANK[ka]:
            verdict = 'corrigé (mise à mort)'
        elif db > da + 0.5:
            verdict = 'corrigé (dégâts)'
        elif db < da - 0.5:
            verdict = 'dégradé (dégâts)'
        else:
            verdict = 'égal'
        st[f'{who} {verdict}'] += 1
        delta[f'{who} Δ dégâts {verdict.split()[0]}'] += db - da
        rows.append(f"{who:7s} {verdict:22s} v{u['version']} {u['fight']}:T{a['round']} {u['name']} #{k[0]} {'équipe ' if u['team'] else ''}{ka}->{kb} dégâts {da:.1f} -> {db:.1f}")
for k in sorted(st):
    print(f'  {k:32s} {st[k]}')
for k in sorted(delta):
    print(f'  {k:32s} {delta[k]:+.1f}')
if LIST:
    print('\n'.join(rows))
