"""Fiche 194 : compare des côtés d'un banc (bench186.mjs) par groupe (poireau, seul/équipe) : tours de poireau, ops moyennes, médiane des pics
par poireau, niveau 2 sauté faute d'opérations, profondeur 3 atteinte, lignes de coupure (tours de poireau et de bulbe), tours dont les appels
diffèrent du premier côté. python3 -I cmp194.py <banc.jsonl> <côté> <côté>... [--leek Kassbi] [--team] [--solo] [--turns 6-15]"""
import json, re, sys, collections
args = sys.argv[1:]
flags = [a for a in args if a.startswith('--')]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
rng = args[args.index('--turns') + 1] if '--turns' in args else None
lo, hi = (int(x) for x in rng.split('-')) if rng else (0, 10 ** 6)
pos = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] not in ('--leek', '--turns'))]
path, sides = pos[0], pos[1:]
stats = {s: collections.defaultdict(lambda: {'n': 0, 'ops': 0, 'peaks': [], 'skip2': 0, 'skip3': 0, 'd3': 0, 'cuts': 0, 'bcuts': 0, 'diff': 0,
                                               'searched': 0, 'max': 0}) for s in sides}
for line in open(path):
    u = json.loads(line)
    if leek and u['name'] != leek: continue
    if '--team' in flags and not u['team']: continue
    if '--solo' in flags and u['team']: continue
    base = u['sides'].get(sides[0])
    if not base or 'turns' not in base: continue
    ref = {(t['entity'], t['round']): t for t in base['turns']}
    for s in sides:
        d = u['sides'].get(s)
        if not d or 'turns' not in d: continue
        g = stats[s][(u['name'] if leek else 'tous', 'équipe' if u['team'] else 'seul')]
        peak = 0
        for t in d['turns']:
            if not (lo <= t['round'] <= hi): continue
            if t['bulb']:
                g['bcuts'] += t['cuts']; continue
            if t['ops'] is None: continue
            g['n'] += 1; g['ops'] += t['ops']; peak = max(peak, t['ops']); g['max'] = max(g['max'], t['ops'])
            g['cuts'] += t['cuts']
            r = ref.get((t['entity'], t['round']))
            if r is not None and r['calls'] != t['calls']: g['diff'] += 1
            for l in t['search']:
                m = re.match(r'\[Book\] profile .*?: depth (\d+)', l)
                if m:
                    g['searched'] += 1
                    if int(m.group(1)) == 3: g['d3'] += 1
                    if 'skipped level 2: remaining ops' in l: g['skip2'] += 1
                    if 'skipped level 3: remaining ops' in l: g['skip3'] += 1
                    break
        g['peaks'].append(peak)
def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0
keys = sorted(set(k for s in sides for k in stats[s]))
for k in keys:
    print('==', k)
    for s in sides:
        g = stats[s][k]
        n = max(g['n'], 1)
        print(f"   {s:6s} tours {g['n']:5d}  ops {g['ops'] / n / 1e6:.3f} M  pic médian {med(g['peaks']) / 1e6:.2f} M  max {g['max'] / 1e6:.2f} M  "
              f"niveau 2 sauté {g['skip2']:3d} ({100 * g['skip2'] / n:.1f} %)  niveau 3 sauté {g['skip3']:3d}  profondeur 3 {g['d3']:4d} ({100 * g['d3'] / n:.1f} %)  "
              f"coupures {g['cuts']:4d} (+ bulbes {g['bcuts']})  appels changés {g['diff']}")
