"""Fiche 200 (hors dépôt) : lancers d'une puce (appel `<puce>@`) par côté d'un banc, et tours où elle est lancée. python3 -I casts200.py <banc.jsonl> <puce>"""
import collections, json, sys
path, chip = sys.argv[1], sys.argv[2]
count = collections.Counter()
for line in open(path):
    u = json.loads(line)
    for side, d in u['sides'].items():
        for t in d.get('turns', []):
            n = sum(1 for c in t['calls'] if c.startswith(chip + '@'))
            if n:
                count[side] += n
                print(side, u['fight'], u['name'], t['round'], [c for c in t['calls'] if not c.startswith('say')])
print(dict(count))
