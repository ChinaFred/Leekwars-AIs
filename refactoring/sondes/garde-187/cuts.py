"""Fiche 187 : lignes COUPURE/SEARCH CUT par côté (tours de poireau et de bulbe), et par origine si les lignes sont gardées.
python3 -I cuts.py <sortie>:<côté> ..."""
import json, re, sys, os, collections
ONLY = None
if os.environ.get('ONLY'):
    ONLY = set((json.loads(l)['fight'], json.loads(l)['leek']) for l in open(os.environ['ONLY']))
for spec in sys.argv[1:]:
    path, side = spec.split(':')
    leek = bulb = 0
    origins = collections.Counter()
    keys = set()
    for line in open(path):
        u = json.loads(line)
        if ONLY is not None and (u['fight'], u['leek']) not in ONLY:
            continue
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            keys.update(t.keys())
            c = t.get('cuts') or 0
            if t['bulb']:
                bulb += c
            else:
                leek += c
            for l in t.get('search', []) or []:
                m = re.search(r'COUPURE \[([^\]]*)\]', l)
                if m:
                    origins[('bulbe ' if t['bulb'] else '') + m.group(1)] += 1
    print(f'{side:4s} {path:28s} COUPURE poireau {leek} bulbe {bulb} total {leek + bulb}')
    if origins:
        print('   ', origins.most_common(12))
print('champs', sorted(keys))
