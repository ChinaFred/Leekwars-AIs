"""Fiche 192 : contrôle d'identité. Compare tour par tour deux sorties de banc (mêmes combats) : appels joués, ligne choisie, score du
crochet, ops modélisées. python3 -I same192.py <ref.jsonl>:<côté> <autre.jsonl>:<côté>"""
import json, sys
(pa, sa), (pb, sb) = [a.split(':') for a in sys.argv[1:3]]


def load(path, side):
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for i, t in enumerate(s['turns']):
            d[(u['fight'], u['leek'], i)] = t
    return d


A, B = load(pa, sa), load(pb, sb)
common = sorted(set(A) & set(B))
calls = chosen = score = 0
ops = []
for k in common:
    a, b = A[k], B[k]
    if a['calls'] != b['calls']:
        calls += 1
    if a.get('chosen') != b.get('chosen'):
        chosen += 1
        if chosen <= 5:
            print('  ', k, a.get('chosen'), '|', b.get('chosen'))
    ha, hb = a.get('hook') or {}, b.get('hook') or {}
    if ha.get('score') is not None and hb.get('score') is not None and abs(ha['score'] - hb['score']) > 1e-6:
        score += 1
    if a['ops'] and b['ops']:
        ops.append(b['ops'] / a['ops'])
print(f'tours communs {len(common)} ; appels différents {calls} ; ligne choisie différente {chosen} ; score du crochet différent {score} ; '
      f'ops autre/réf moyenne {sum(ops) / max(1, len(ops)):.4f}')
