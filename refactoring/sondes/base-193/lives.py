"""Fiche 193 : PV de chaque entité au début de chaque tour d'un poireau, et ses appels, lus dans une sortie de banc.
python3 -I lives.py <sortie.jsonl> <côté> <combat> <poireau>"""
import json, sys
path, side, fight, name = sys.argv[1:5]
for line in open(path):
    u = json.loads(line)
    if u['fight'] != fight or u['name'] != name:
        continue
    for t in u['sides'][side]['turns']:
        if t['bulb']:
            continue
        pos = {e['id']: e['life'] for _, e in t['positions']}
        print(t['round'], dict(sorted(pos.items())), ' '.join(t['calls'][:8]))
