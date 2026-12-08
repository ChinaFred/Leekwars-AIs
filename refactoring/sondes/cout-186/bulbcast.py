"""Tours de bulbe fidèles où le nombre de lancers sur les poireaux ennemis change entre deux côtés (même règle que ana185.py).
python3 -I bulbcast.py <a.jsonl> <côté a> <b.jsonl> <côté b>"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]

def walk(t):
    pos = dict(t['positions'])
    out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None:
                pos[call[5:]] = pos.pop(here)
            continue
        if '@' in call and not call.startswith('summon'):
            out.append((call, pos.get(call.split('@', 1)[1])))
    return out

def load(path, side):
    return {(u['fight'], u['leek']): u['sides'][side] for u in (json.loads(l) for l in open(path)) if side in u['sides'] and 'turns' in u['sides'][side]}

A, B = load(pa, sa), load(pb, sb)
for unit in sorted(set(A) & set(B)):
    ta = {(t['entity'], t['start']): t for t in A[unit]['turns']}
    tb = {(t['entity'], t['start']): t for t in B[unit]['turns']}
    keys = sorted(set(ta) & set(tb), key=lambda k: k[1])
    split = next((k[1] for k in keys if ta[k]['calls'] != tb[k]['calls'] or ta[k]['error'] or tb[k]['error']), float('inf'))
    for k in keys:
        a, b = ta[k], tb[k]
        if not a['bulb'] or k[1] > split or a['causes'] or b['causes'] or a['error'] or b['error']:
            continue
        na = sum(1 for _, e in walk(a) if e is not None and e['team'] != a['team'] and not e['summon'])
        nb = sum(1 for _, e in walk(b) if e is not None and e['team'] != b['team'] and not e['summon'])
        if na != nb:
            print(unit, 'bulbe', k[0], 'T', a['round'], f'{sa} {na} {a["calls"]} | {sb} {nb} {b["calls"]}')
