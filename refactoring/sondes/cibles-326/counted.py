"""Cibles comptées par l'ordre d'un bulbe (ligne DBG326), A contre B : python3 counted.py <dossier> ..."""
import glob, json, os, re, sys
LINE = re.compile(r"DBG326 counted ([0-9,]*) living ([0-9,]*)")
tot = {'tours': 0, 'A': 0, 'B': 0, 'vivants': 0, 'tours élargis': 0, 'invocations écartées A': 0, 'invocations écartées B': 0}
for folder in sys.argv[1:]:
    for a_file in sorted(glob.glob(os.path.join(folder, '*-A.json'))):
        b_file = a_file[:-6] + 'B.json'
        a, b = json.load(open(a_file)), json.load(open(b_file))
        if 'turns' not in a or 'turns' not in b:
            continue
        kb = {(t['start'], t['entity']): t for t in b['turns']}
        for ta in a['turns']:
            tb = kb.get((ta['start'], ta['entity']))
            if tb is None or not ta['bulb']:
                continue
            la = next((LINE.search(l) for l in ta['lines'] if 'DBG326' in l), None)
            lb = next((LINE.search(l) for l in tb['lines'] if 'DBG326' in l), None)
            if la is None or lb is None:
                continue
            ca = [x for x in la.group(1).split(',') if x]
            cb = [x for x in lb.group(1).split(',') if x]
            living = [x for x in la.group(2).split(',') if x]
            tot['tours'] += 1
            tot['A'] += len(ca)
            tot['B'] += len(cb)
            tot['vivants'] += len(living)
            tot['invocations écartées A'] += len(living) - len(ca)
            tot['invocations écartées B'] += len(living) - len(cb)
            if len(cb) > len(ca):
                tot['tours élargis'] += 1
print(tot)
