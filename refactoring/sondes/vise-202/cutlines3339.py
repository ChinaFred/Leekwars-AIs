"""Fiche 202 (hors dépôt) : lignes de coupure d'un tour (combat, poireau, tour) dans deux bancs. python3 -I cutlines3339.py <a>:<côté> <b>:<côté> <combat> <poireau> <tour>"""
import json, sys
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in sys.argv[1:3])
fight, leek, rnd = sys.argv[3], sys.argv[4], int(sys.argv[5])
for path, side in ((pa, sa), (pb, sb)):
    print('==', side)
    for line in open(path):
        u = json.loads(line)
        if u['fight'] != fight or u['name'] != leek or side not in u['sides']:
            continue
        for t in u['sides'][side]['turns']:
            if t['round'] == rnd:
                print(' bulbe' if t['bulb'] else ' poireau', t['entity'], 'ops', t['ops'])
                for s in t['search']:
                    if s.startswith('COUPURE') or s.startswith('[Book] profile') or s.startswith('[Book] ops') or 'skipped' in s:
                        print('   ', s[:260])
