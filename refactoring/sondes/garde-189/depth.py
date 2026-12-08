"""Fiche 189 : profondeur atteinte et parents par niveau gardé, tours de poireau, comparés à la référence (premier côté).
python3 -I depth.py <sortie>:<côté> ..."""
import json, re, sys, collections
specs = [a.rsplit(':', 1) for a in sys.argv[1:]]
data = []
for path, side in specs:
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for i, t in enumerate(s['turns']):
            if t['bulb']:
                continue
            prof = next((l for l in t.get('search') or [] if l.startswith('[Book] profile')), None)
            ops = next((l for l in t.get('search') or [] if l.startswith('[Book] ops:')), None)
            if prof is None or ops is None:
                continue
            depth = int(re.search(r'depth (\d+)', prof).group(1))
            levels = {int(m.group(1)): int(m.group(2)) for m in re.finditer(r' (\d):(\d+)n/\d+', ops)}
            d[(u['fight'], u['leek'], i)] = (depth, sum(n for k, n in levels.items() if 1 <= k <= depth))
    data.append(d)
common = set(data[0])
for d in data[1:]:
    common &= set(d)
ref = data[0]
for (path, side), d in zip(specs, data):
    hist = collections.Counter(d[k][0] for k in common)
    deeper = sum(1 for k in common if d[k][0] > ref[k][0])
    shallower = sum(1 for k in common if d[k][0] < ref[k][0])
    parents = sum(d[k][1] for k in common)
    print(f'{side:4s} tours {len(common)} profondeurs {dict(sorted(hist.items()))} plus profond {deeper} moins profond {shallower}'
          f' parents gardés (niveaux 1 à la profondeur) {parents}')
