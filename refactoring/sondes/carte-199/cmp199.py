"""Fiche 199 (hors dépôt) : fusionne deux bancs (bench186.mjs, un côté chacun) par (combat, poireau) et compare par groupe (poireau, seul/équipe) :
tours, ops moyennes, pic médian par poireau-combat, max, tours au-dessus de 1 M, niveau 1 coupé (`levels 1:…!`), profondeur 0/1/2/3, plan none,
lignes COUPURE, tours dont les appels diffèrent. python3 -I cmp199.py <réf.jsonl>:<côté> <nouveau.jsonl>:<côté> [--leek X] [--merged sortie.jsonl]"""
import json, re, sys, collections
args = sys.argv[1:]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
merged_out = args[args.index('--merged') + 1] if '--merged' in args else None
specs = [a for i, a in enumerate(args) if ':' in a and not a.startswith('--') and (i == 0 or args[i - 1] not in ('--leek', '--merged'))]
(pa, sa), (pb, sb) = (s.rsplit(':', 1) for s in specs)
def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        d = u['sides'].get(side)
        if d is None or 'turns' not in d: continue
        out[(u['fight'], u['leek'])] = (u, d)
    return out
A, B = load(pa, sa), load(pb, sb)
common = sorted(set(A) & set(B))
if merged_out:
    with open(merged_out, 'w') as f:
        for k in common:
            u = dict(A[k][0]); u['sides'] = {sa: A[k][1], sb: B[k][1]}
            f.write(json.dumps(u) + '\n')
def blank():
    return {'n': 0, 'ops': 0, 'peaks': [], 'max': 0, 'over': 0, 'l1cut': 0, 'searched': 0, 'depth': collections.Counter(), 'none': 0, 'cuts': 0,
            'bcuts': 0, 'diff': 0}
stats = {sa: collections.defaultdict(blank), sb: collections.defaultdict(blank)}
diffs = []
for k in common:
    u = A[k][0]
    if leek and u['name'] != leek: continue
    group = (u['name'], 'équipe' if u['team'] else 'seul')
    ref = {(t['entity'], t['round']): t for t in A[k][1]['turns']}
    for side, d in ((sa, A[k][1]), (sb, B[k][1])):
        g = stats[side][group]
        peak = 0
        for t in d['turns']:
            if t['bulb']:
                g['bcuts'] += t['cuts']; continue
            if t['ops'] is None: continue
            g['n'] += 1; g['ops'] += t['ops']; peak = max(peak, t['ops']); g['max'] = max(g['max'], t['ops'])
            if t['ops'] > 1000000: g['over'] += 1
            g['cuts'] += t['cuts']
            r = ref.get((t['entity'], t['round']))
            if side == sb and r is not None and r['calls'] != t['calls']:
                g['diff'] += 1; diffs.append((u['fight'], u['name'], t['round'], r['ops'], t['ops'], r['calls'], t['calls']))
            for l in t['search']:
                m = re.search(r'\[Book\] ops: .*?levels 1:(\d+)n/(\d+)(!?)', l)
                if m and m.group(3) == '!': g['l1cut'] += 1
                m = re.search(r'\[Book\] profile .*?: depth (\d+)', l)
                if m: g['searched'] += 1; g['depth'][int(m.group(1))] += 1
                if re.match(r'\[Book\] planning ops: \d+, plan none', l): g['none'] += 1
        g['peaks'].append(peak)
def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0
print(f'{len(common)} poireaux-combats communs ({len(A)} / {len(B)})')
for k in sorted(set(stats[sa]) | set(stats[sb])):
    print('==', k)
    for s in (sa, sb):
        g = stats[s][k]; n = max(g['n'], 1)
        dep = ' '.join(f"{x}:{g['depth'][x]}" for x in range(4))
        print(f"   {s:3s} tours {g['n']:4d} ops {g['ops'] / n / 1e6:.3f} M pic méd {med(g['peaks']) / 1e6:.3f} M max {g['max'] / 1e6:.2f} M >1M {g['over']:3d} "
              f"niv1 coupé {g['l1cut']:3d} ({100 * g['l1cut'] / n:.1f} %) prof [{dep}] / {g['searched']} none {g['none']:3d} coupures {g['cuts']:4d} "
              f"(+ bulbes {g['bcuts']}) appels changés {g['diff']}")
if '--diffs' in args:
    for x in diffs: print('  diff', x)
