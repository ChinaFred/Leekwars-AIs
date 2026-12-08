"""Tour d'un poireau au banc, chaque côté : python3 -I rep3.py <fichier.jsonl>... -- <combat>:<poireau>:<manche> ...
Affiche le choix, le crochet (cible, PV, dégâts, mise à mort, chance, équipe) et si le tour est fidèle (mêmes appels avant, tous côtés)."""
import json, sys
i = sys.argv.index('--')
paths, wanted = sys.argv[1:i], sys.argv[i + 1:]
units = {}
for path in paths:
    for line in open(path):
        u = json.loads(line)
        k = (u['fight'], u['name'])
        units.setdefault(k, {'version': u['version'], 'sides': {}})['sides'].update(u['sides'])
for w in wanted:
    fight, name, rnd = w.split(':')
    u = units.get((fight, name))
    if u is None:
        print(w, 'absent')
        continue
    print(f"{w} v{u['version']}")
    sides = {label: side for label, side in u['sides'].items() if 'turns' in side}
    leek = None
    for label, side in sides.items():
        for t in side['turns']:
            if not t['bulb'] and str(t['round']) == rnd:
                leek = t['entity']
    for label, side in sorted(sides.items()):
        turns = side['turns']
        t = next((t for t in turns if t['entity'] == leek and str(t['round']) == rnd), None)
        if t is None:
            print(f'  {label}: tour absent')
            continue
        before = [(x['entity'], x['start'], x['calls']) for x in turns if x['start'] < t['start']]
        h = t.get('hook') or {}
        print(f"  {label}: causes {t['causes']} | {(t.get('chosen') or '-')[15:260]}")
        print(f"      cible #{h.get('target')} PV {h.get('life')} dmg {h.get('damage')} kills {h.get('kills')} won {h.get('won')} P {h.get('chance')} dernier {h.get('last')} équipe {h.get('spared')} | appels {t['calls']}")
        side['_before'] = before
    ref = None
    for label, side in sorted(sides.items()):
        if '_before' in side:
            if ref is None:
                ref = side['_before']
            print(f"  {label}: avant identique au 1er côté : {side['_before'] == ref}")
