"""Fiche 179 : tours de POIREAU changés au banc complet : coupures, ops A et B, lignes choisies ; et répartition des écarts d'ops des poireaux.
usage : python3 leeks179.py cmp-v33.jsonl [...]"""
import json, sys, collections

rows = [json.loads(l) for f in sys.argv[1:] for l in open(f) if l.strip()]
diffs = collections.Counter()
for r in rows:
    if 'unplayable' in r['a'] or 'unplayable' in r['b']:
        continue
    A = {(t['entity'], t['start']): t for t in r['a']['turns']}
    B = {(t['entity'], t['start']): t for t in r['b']['turns']}
    for key in sorted(set(A) & set(B)):
        a, b = A[key], B[key]
        if a['bulb']:
            continue
        d = (b['ops'] or 0) - (a['ops'] or 0)
        diffs['0' if d == 0 else ('petit' if abs(d) < 1000 else 'grand')] += 1
        if a['calls'] != b['calls']:
            print(r['version'], r['fight'], 'T' + str(a['round']), a['name'], 'cut', a['cut'], b['cut'], 'ops', a['ops'], b['ops'])
            print('   A', a['chosen'][:220])
            print('   B', b['chosen'][:220])
            bulbs = [p for p in a['positions'] if p[1]['summon'] and p[1]['team'] == a['team']]
            print('   bulbes alliés vivants', bulbs)
print(dict(diffs))
