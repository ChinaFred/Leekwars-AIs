"""Fiche 200 (hors dépôt) : versions, côtés et nombre de poireaux d'un banc. python3 -I peek200.py <banc.jsonl>..."""
import collections, json, sys
for path in sys.argv[1:]:
    versions = collections.Counter()
    sides = set()
    for line in open(path):
        u = json.loads(line)
        versions[u.get('version')] += 1
        sides |= set(u['sides'])
    print(path.rsplit('/', 1)[-1], dict(versions), sorted(sides))
