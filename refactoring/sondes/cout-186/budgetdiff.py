"""Tours de poireau dont le choix diffère entre deux côtés, et part de ceux où la recherche dépend du budget (coupure, niveau sauté faute
d'ops, ou réserve globale) d'un côté au moins. python3 -I budgetdiff.py <a.jsonl> <côté a> <b.jsonl> <côté b>"""
import json, re, sys
pa, sa, pb, sb = sys.argv[1:5]

def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            if t['bulb'] or t['causes'] or t['error']:
                continue
            out[(u['fight'], u['leek'], t['start'])] = t
    return out

def budgeted(t):
    text = ' '.join(t.get('search') or [])
    return (t.get('cuts') or 0) > 0 or 'remaining ops' in text or 'global cap' in text or 'operations reserve' in text

A, B = load(pa, sa), load(pb, sb)
changed = [k for k in A if k in B and A[k]['calls'] != B[k]['calls']]
dep = [k for k in changed if budgeted(A[k]) or budgeted(B[k])]
print(f'tours communs {len(set(A) & set(B))}, choix différents {len(changed)}, dont sous contrainte de budget {len(dep)}')
for k in changed:
    if k not in dep:
        print('  hors budget :', k, A[k]['chosen'], '|', B[k]['chosen'])
for k in changed:
    if k in dep:
        continue
    earlier = [j for j in changed if j[0] == k[0] and j[1] == k[1] and j[2] < k[2]]
    print('  ', k, 'tours changés plus tôt dans le même combat :', earlier)
