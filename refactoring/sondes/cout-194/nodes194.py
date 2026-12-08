"""Fiche 194 : parents développés par niveau (ligne [Book] ops, « k:Nn ») et causes de coupure du livre, par côté, sur les tours de poireau.
python3 -I nodes194.py <banc.jsonl> <côté>... [--leek Kassbi] [--team|--solo]"""
import json, re, sys, collections
args = sys.argv[1:]
flags = [a for a in args if a.startswith('--')]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
pos = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] != '--leek')]
path, sides = pos[0], pos[1:]
stats = {s: {'turns': 0, 'nodes': collections.Counter(), 'levels': collections.Counter(), 'causes': collections.Counter()} for s in sides}
for line in open(path):
    u = json.loads(line)
    if leek and u['name'] != leek: continue
    if '--team' in flags and not u['team']: continue
    if '--solo' in flags and u['team']: continue
    for s in sides:
        d = u['sides'].get(s)
        if not d or 'turns' not in d: continue
        g = stats[s]
        for t in d['turns']:
            if t['bulb']: continue
            g['turns'] += 1
            for x in t.get('search') or []:
                m = re.search(r'\[Book\] ops: .*?levels (.*?), tables', x)
                if m:
                    for k, n in re.findall(r'(\d):(\d+)n/', m.group(1)):
                        g['nodes'][k] += int(n); g['levels'][k] += 1
                m = re.search(r'SEARCH CUT \[livre\] cause=(.*?) ops=', x)
                if m:
                    g['causes'][re.sub(r'\d+', 'N', m.group(1))] += 1
for s in sides:
    g = stats[s]
    print(s, 'tours', g['turns'], 'niveaux', {k: (g['levels'][k], g['nodes'][k]) for k in sorted(g['levels'])})
    for c, n in g['causes'].most_common(8): print('   ', n, c)
