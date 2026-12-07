"""Fiche 179 : pour un combat et un tour de poireau changé, les tours de bulbe antérieurs dont la ligne choisie diffère (actions égales ou non).
usage : python3 before179.py cmp.jsonl <combat> <tour>"""
import json, sys

path, fight, round_ = sys.argv[1], sys.argv[2], int(sys.argv[3])
for line in open(path):
    r = json.loads(line)
    if r['fight'] != fight:
        continue
    A = {(t['entity'], t['start']): t for t in r['a']['turns']}
    B = {(t['entity'], t['start']): t for t in r['b']['turns']}
    for key in sorted(set(A) & set(B), key=lambda k: k[1]):
        a, b = A[key], B[key]
        if a['round'] > round_ or not a['bulb']:
            continue
        same = a['calls'] == b['calls']
        if a['chosen'] != b['chosen'] or not same:
            print('T' + str(a['round']), a['name'], '#' + str(a['entity']), 'actions égales' if same else 'actions changées')
            print('   A', a['chosen'][:200])
            print('   B', b['chosen'][:200])
