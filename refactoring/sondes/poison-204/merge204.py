"""Fiche 204 : réunit deux sorties de banc à un côté (runside.sh) en une sortie à deux côtés, par (combat, poireau).
python3 -I merge204.py <B.jsonl> <N.jsonl> <sortie.jsonl>"""
import json, sys
a, b, out = sys.argv[1:4]
rows = {}
for path in (a, b):
    for line in open(path):
        u = json.loads(line)
        key = (u['fight'], u['leek'])
        if key in rows:
            rows[key]['sides'].update(u['sides'])
        else:
            rows[key] = u
with open(out, 'w') as f:
    n = 0
    for u in rows.values():
        if len(u['sides']) == 2:
            f.write(json.dumps(u) + '\n'); n += 1
print(n, 'poireaux à deux côtés sur', len(rows))
