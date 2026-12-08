"""Ops, coupures et lignes de recherche d'un tour dans plusieurs bancs : python3 -I turnops.py <combat> <tour> <fichier> <côté> ..."""
import json, sys
fight, rnd = sys.argv[1], int(sys.argv[2])
args = sys.argv[3:]
for i in range(0, len(args), 2):
    path, side = args[i], args[i + 1]
    for line in open(path):
        u = json.loads(line)
        if u['fight'] != fight or side not in u['sides'] or 'turns' not in u['sides'][side]:
            continue
        for t in u['sides'][side]['turns']:
            if t['bulb'] or t['round'] != rnd:
                continue
            print(f"{side} {u['name']} T{rnd} ops {t['ops'] / 1e6 if t['ops'] else None:.2f} M coupures {t['cuts']} {t['chosen']}")
            for l in t.get('search') or []:
                if 'profile' in l or 'ops:' in l or 'skipped' in l:
                    print('    ', l[:400])
