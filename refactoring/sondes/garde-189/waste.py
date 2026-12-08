"""Fiche 189 : opérations des niveaux jetés (niveau tenté au-delà de la profondeur atteinte : arrêté ou coupé avec moins de 2 parents
complets), tours de poireau. python3 -I waste.py <sortie>:<côté> ..."""
import json, re, sys, collections
for spec in sys.argv[1:]:
    path, side = spec.rsplit(':', 1)
    waste = collections.Counter()
    count = collections.Counter()
    total = 0
    turns = 0
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            if t['bulb'] or t['ops'] is None:
                continue
            turns += 1
            total += t['ops']
            prof = next((l for l in t.get('search') or [] if l.startswith('[Book] profile')), None)
            ops = next((l for l in t.get('search') or [] if l.startswith('[Book] ops:')), None)
            if prof is None or ops is None:
                continue
            depth = int(re.search(r'depth (\d+)', prof).group(1))
            for m in re.finditer(r' (\d):(\d+)n/(\d+)(!?)', ops):
                lv, nodes, o, cut = int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4)
                if lv > depth:
                    key = f'niveau {lv} jeté ({"coupé" if cut else "arrêté"}, {nodes} n)'
                    waste[key] += o
                    count[key] += 1
    print(f'{side} {path} : {turns} tours, ops {total / 1e6:.1f} M')
    for k in sorted(waste):
        print(f'   {k:36s} tours {count[k]:5d}  ops {waste[k] / 1e6:8.1f} M ({100 * waste[k] / total:.2f} %)')
    print(f'   total jeté {sum(waste.values()) / 1e6:.1f} M ({100 * sum(waste.values()) / total:.2f} %)')
