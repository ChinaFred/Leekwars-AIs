"""Fiche 203 : combats d'un poireau par version (journal « Version : N ») dans les dossiers du banc, équipe ou seul, et son maximum d'opérations
(cœurs de fight.json). python3 -I units203.py <nom> <dossier>..."""
import json, os, re, sys, collections
name = sys.argv[1]
count = collections.Counter()
ids = collections.defaultdict(list)
for d in [a for a in sys.argv[2:] if not a.startswith("--")]:
    for f in sorted(os.listdir(d)):
        if not f.isdigit(): continue
        p = os.path.join(d, f, 'logs.json')
        if not os.path.exists(p): continue
        s = open(p).read()
        m = re.search(r'Version : (\d+) \((\w+)\)', s)
        if m is None: continue
        try: fight = json.load(open(os.path.join(d, f, 'fight.json')))
        except Exception: continue
        leeks = fight['data']['leeks']
        me = [l for l in leeks if l['name'] == name]
        if not me: continue
        team = len([l for l in leeks if l['team'] == me[0]['team'] and l['name'] not in ('puny_bulb',) and not l.get('summon')]) > 1
        key = (int(m.group(1)), 'équipe' if team else 'seul', me[0].get('cores'))
        count[key] += 1
        ids[key].append(f)
for k in sorted(count): print(k, count[k])
if '--ids' in sys.argv: print(json.dumps({str(k): v for k, v in ids.items()}))
