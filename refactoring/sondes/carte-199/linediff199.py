"""Fiche 199 (hors dépôt) : lignes de recherche qui diffèrent entre les côtés R et F d'un tour (entité 0) d'un banc fusionné.
python3 -I linediff199.py <fusionné> <combat> <poireau> <tour>"""
import json, sys
path, fight, name, rnd = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
for line in open(path):
    u = json.loads(line)
    if u['fight'] != fight or u['name'] != name: continue
    sides = {s: [t for t in u['sides'][s]['turns'] if t['round'] == rnd and t['entity'] == 0][0] for s in ('R', 'F')}
    a, b = sides['R']['search'], sides['F']['search']
    print(len(a), len(b))
    for i, (x, y) in enumerate(zip(a, b)):
        if x != y:
            print('R', i, x[:300])
            print('F', i, y[:300])
