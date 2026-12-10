"""Fiche 196 : tours de poireau marqués létaux (étape choisie, crochet du banc) et chance de mort, par côté ; tours dont l'étape choisie porte
« poison » ; morts de nos poireaux (action 5 du combat) et marque létale de leur dernier tour joué, par côté.
python3 -I lethal196.py <banc.jsonl> <côté>... [--leek Kassbi] [--team|--solo]"""
import json, os, re, sys, collections
args = sys.argv[1:]
flags = [a for a in args if a.startswith('--')]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
pos = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] != '--leek')]
path, sides = pos[0], pos[1:]
S = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad'
DIRS = ['/home/user/Leekwars-AIs/LWGarden/Data/hq-fights', S + '/fights36', S + '/fights39']
deaths_cache = {}


def deaths(fid):
    if fid in deaths_cache: return deaths_cache[fid]
    out = set()
    for d in DIRS:
        p = os.path.join(d, fid, 'fight.json')
        if os.path.exists(p):
            x = json.load(open(p)); x = x.get('data', x)
            out = {a[1] for a in x['actions'] if a[0] == 5}
            break
    deaths_cache[fid] = out
    return out


stats = {s: collections.Counter() for s in sides}
chance = {s: 0.0 for s in sides}
last = {s: collections.Counter() for s in sides}
listing = []
for line in open(path):
    u = json.loads(line)
    if leek and u['name'] != leek: continue
    if '--team' in flags and not u['team']: continue
    if '--solo' in flags and u['team']: continue
    dead = u['leek'] in deaths(u['fight'])
    row = []
    for s in sides:
        d = u['sides'].get(s)
        if not d or 'turns' not in d: continue
        turns = [t for t in d['turns'] if not t['bulb'] and t.get('hook')]
        for t in turns:
            h = t['hook']
            stats[s]['tours'] += 1
            if h.get('lethal'):
                stats[s]['létaux'] += 1
                chance[s] += h.get('death') or 0
            if t.get('chosen') and ' poison ' in t['chosen'] + ' ':
                stats[s]['poison'] += 1
                if h.get('lethal'): stats[s]['poison létaux'] += 1
        if dead and turns:
            t = max(turns, key=lambda t: t['round'])
            last[s]['morts'] += 1
            if t['hook'].get('lethal'): last[s]['dernier tour létal'] += 1
            row.append((s, t['round'], t['hook'].get('lethal'), round(t['hook'].get('death') or 0, 2), re.sub(r' dmg .*? danger', ' … danger', t['chosen'] or '')[15:120]))
    if row: listing.append((u['fight'], u['name'], row))
for s in sides:
    print(s, dict(stats[s]), 'Σ chance de mort %.2f' % chance[s], dict(last[s]))
if '--liste' in flags:
    for fid, name, row in listing:
        a = [r for r in row if r[0] == sides[0]]
        b = [r for r in row if r[0] == sides[-1]]
        if a and b and (a[0][2] != b[0][2] or a[0][4] != b[0][4]):
            print(fid, name, *row)
