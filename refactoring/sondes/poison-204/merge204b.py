"""Fiche 204 : comme merge204.py, avec un renommage des côtés (ex. N2=N pour relire avec les scripts B/N).
python3 -I merge204b.py <a.jsonl> <b.jsonl> <sortie.jsonl> [ancien=nouveau ...]"""
import json, sys
a, b, out = sys.argv[1:4]
names = dict(x.split('=') for x in sys.argv[4:])
rows = {}
for path in (a, b):
    for line in open(path):
        u = json.loads(line)
        sides = {names.get(k, k): v for k, v in u['sides'].items()}
        key = (u['fight'], u['leek'])
        if key in rows:
            rows[key]['sides'].update(sides)
        else:
            u['sides'] = sides
            rows[key] = u
with open(out, 'w') as f:
    n = 0
    for u in rows.values():
        if len(u['sides']) == 2:
            f.write(json.dumps(u) + '\n'); n += 1
print(n, 'poireaux à deux côtés sur', len(rows))
