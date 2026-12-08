"""Fiche 190 : étape choisie et chaîne d'un tour de poireau dans plusieurs sorties de banc.
python3 -I showturn.py <combat> <tour> <poireau> <sortie>:<côté> ..."""
import json, sys
fight, rnd, name = sys.argv[1], int(sys.argv[2]), sys.argv[3]
for spec in sys.argv[4:]:
    path, side = spec.split(':')
    for line in open(path):
        u = json.loads(line)
        if u['fight'] != fight or u['name'] != name or side not in u['sides']:
            continue
        for t in u['sides'][side]['turns']:
            if t['round'] != rnd or t['bulb']:
                continue
            print(f"{side} {' '.join(t['calls'])}")
            print(f"   {(t['chosen'] or '')[15:260]}")
            for c in t.get('chain', []):
                lives = ' '.join(f'#{i}:{round(l)}' for i, l in c['lives'])
                print(f"   k t=#{c['t']} PV {round(c['life'] or 0, 1)} p {None if c['p'] is None else round(c['p'], 3)} dernier {c['last']} {'+'.join(c['combo'])} "
                      f"dmg {round(c['dmg'], 1)} tue {c['kills']} | {lives}")
