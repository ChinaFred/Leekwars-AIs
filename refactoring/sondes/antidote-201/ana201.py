"""Fiche 201 : par côté d'un banc, tours de poireau, tours dont l'étape choisie lance l'antidote (support:...antidote), tours choisis avec
« poison » (poison posé qui tombe), avec « cleanse » ; tours dont les appels diffèrent de B, et ceux-là avec ou sans antidote.
python3 -I ana201.py <banc.jsonl> [--list]"""
import json, re, sys, collections
path = sys.argv[1]
listing = '--list' in sys.argv
stats = collections.defaultdict(collections.Counter)
changed = []
for line in open(path):
    u = json.loads(line)
    sides = u['sides']
    if 'B' not in sides or 'N' not in sides or 'turns' not in sides['B'] or 'turns' not in sides['N']:
        continue
    base = {(t['round'], t['entity']): t for t in sides['B']['turns'] if not t['bulb']}
    for label in ('B', 'N'):
        for t in sides[label]['turns']:
            if t['bulb']:
                continue
            c = t.get('chosen') or ''
            s = stats[label]
            s['turns'] += 1
            if re.search(r'support:[a-z_+]*antidote', c): s['antidote'] += 1
            if ' poison ' in c: s['poison'] += 1
            if ' cleanse ' in c: s['cleanse'] += 1
            if ' lethal ' in c: s['lethal'] += 1
            if label == 'N':
                b = base.get((t['round'], t['entity']))
                if b is None: continue
                if b['calls'] != t['calls']:
                    s['changed'] += 1
                    anti = 'antidote' in c
                    s['changed_antidote' if anti else 'changed_other'] += 1
                    changed.append((u['fight'], t['round'], u['name'], anti, b.get('chosen'), c))
for label in ('B', 'N'):
    print(label, dict(stats[label]))
if listing:
    for fight, rnd, name, anti, b, n in changed:
        print(f'{fight}:{rnd}:{name} antidote={anti}\n  B {b}\n  N {n}')
