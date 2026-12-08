"""Fiche 194 : tours de poireau où un niveau est sauté faute d'opérations, par côté : reste, coût exigé, et ligne [Book] ops.
python3 -I skips.py <banc.jsonl> <côté>... [--leek Kassbi] [--level 2]"""
import json, re, sys
args = sys.argv[1:]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
level = args[args.index('--level') + 1] if '--level' in args else '2'
pos = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] not in ('--leek', '--level'))]
path, sides = pos[0], pos[1:]
rows = {}
for line in open(path):
    u = json.loads(line)
    if leek and u['name'] != leek: continue
    for s in sides:
        d = u['sides'].get(s)
        if not d or 'turns' not in d: continue
        for t in d['turns']:
            if t['bulb']: continue
            for l in t['search']:
                m = re.search(r'skipped level %s: remaining ops (\d+) < (\d+)' % level, l)
                if m:
                    ops = next((x for x in t['search'] if x.startswith('[Book] ops')), '')
                    rows.setdefault((u['fight'], u['name'], t['round']), {})[s] = (int(m.group(1)), int(m.group(2)), t['ops'], ops[:230])
for key in sorted(rows):
    print(key, 'team' if True else '')
    for s, (rest, need, ops, line) in rows[key].items():
        print(f'   {s:5s} reste {rest:>8d} exigé {need:>8d} ({rest / need:.2f})  tour {ops}  {line}')
