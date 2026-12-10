"""Fiche 199 (hors dépôt) : lignes du livre d'un tour des deux côtés d'un banc fusionné. python3 -I show199.py <fusionné> <combat> <poireau> <tour>"""
import json, re, sys
path, fight, name, rnd = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
for line in open(path):
    u = json.loads(line)
    if u['fight'] != fight or u['name'] != name: continue
    for side in ('R', 'F'):
        for t in u['sides'][side]['turns']:
            if t['round'] != rnd: continue
            print(side, 'entité', t['entity'], 'bulbe', t['bulb'], 'ops', t['ops'], 'cuts', t['cuts'], t['calls'], t.get('diverged'))
            for s in t['search']:
                if re.match(r'\[Book\] (ops|profile|planning|parents|guard)|\[Guard\]|parent', s): print('    ', s[:230])
