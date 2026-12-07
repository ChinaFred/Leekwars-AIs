"""Fiche 179 : mises à mort prévues perdues ou gagnées par tour (règle de `ordre-327/kills.py`), avec les lignes choisies."""
import json, sys


def walk(t):
    pos = dict(t['positions'])
    out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None:
                pos[call[5:]] = pos.pop(here)
            continue
        if '@' in call:
            out.append((call, pos.get(call.split('@', 1)[1])))
    return out


def kills(t):
    d = t['dmg'] or 0.0
    return {(e['id'], e['summon'], e['life']) for _, e in walk(t) if e and e['team'] != t['team'] and e['life'] <= d}


for path in sys.argv[1:]:
    for line in open(path):
        r = json.loads(line)
        if 'unplayable' in r['a'] or 'unplayable' in r['b']:
            continue
        A = {(t['entity'], t['start']): t for t in r['a']['turns']}
        B = {(t['entity'], t['start']): t for t in r['b']['turns']}
        for key in sorted(set(A) & set(B)):
            a, b = A[key], B[key]
            ka, kb = kills(a), kills(b)
            if ka != kb:
                print(r['version'], r['fight'], 'T' + str(a['round']), a['name'], 'perdues', sorted(ka - kb), 'gagnées', sorted(kb - ka))
                print('   A', a['calls'], (a['chosen'] or '')[15:170])
                print('   B', b['calls'], (b['chosen'] or '')[15:170])
