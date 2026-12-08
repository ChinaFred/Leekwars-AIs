"""Fusionne des sorties de banc d'un côté chacune (même poireau, même combat) en une sortie à plusieurs côtés.
python3 -I merge.py <sortie> <a.jsonl> <b.jsonl> ..."""
import json, sys
out, paths = sys.argv[1], sys.argv[2:]
units = {}
for path in paths:
    for line in open(path):
        u = json.loads(line)
        key = (u['fight'], u['leek'])
        if key in units:
            units[key]['sides'].update(u['sides'])
        else:
            units[key] = u
with open(out, 'w') as f:
    for u in units.values():
        f.write(json.dumps(u) + '\n')
print(len(units), 'unités')
