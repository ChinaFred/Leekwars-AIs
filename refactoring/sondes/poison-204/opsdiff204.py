"""Fiche 204 : ops des tours de poireau B contre N, séparés en tours aux appels identiques ou changés, et empoisonnés (étape choisie avec
« poison », « cleanse » ou antidote d'un côté) ou non ; part des tours dont les ops diffèrent. python3 -I opsdiff204.py <banc.jsonl>..."""
import json, sys, collections
acc = collections.defaultdict(lambda: {'n': 0, 'B': 0, 'N': 0, 'diff': 0, 'cB': 0, 'cN': 0, 'd3B': 0, 'd3N': 0})


def depth(t):
    for l in t['search']:
        if l.startswith('[Book] profile ') and ': depth ' in l:
            return int(l.split(': depth ')[1].split(',')[0])
    return None


for path in sys.argv[1:]:
    for line in open(path):
        u = json.loads(line)
        sb, sn = u['sides'].get('B'), u['sides'].get('N')
        if not sb or not sn or 'turns' not in sb or 'turns' not in sn: continue
        nt = {(t['entity'], t['round']): t for t in sn['turns'] if not t['bulb']}
        for b in sb['turns']:
            if b['bulb'] or b['ops'] is None: continue
            n = nt.get((b['entity'], b['round']))
            if n is None or n['ops'] is None: continue
            cb, cn = b.get('chosen') or '', n.get('chosen') or ''
            pois = ' poison ' in cb or ' poison ' in cn or 'antidote' in cb or 'antidote' in cn or 'cleanse' in cb
            key = ('empoisonné' if pois else 'autre', 'mêmes appels' if b['calls'] == n['calls'] else 'changés')
            a = acc[key]
            a['n'] += 1; a['B'] += b['ops']; a['N'] += n['ops']; a['diff'] += b['ops'] != n['ops']
            a['cB'] += b['cuts']; a['cN'] += n['cuts']; a['d3B'] += depth(b) == 3; a['d3N'] += depth(n) == 3
for key in sorted(acc):
    a = acc[key]
    print(f"{key[0]:10s} {key[1]:12s} tours {a['n']:5d} ops B {a['B'] / max(1, a['n']) / 1e6:.3f} M N {a['N'] / max(1, a['n']) / 1e6:.3f} M "
          f"({100 * (a['N'] / max(1, a['B']) - 1):+.2f} %), ops différentes {a['diff']}, profondeur 3 {a['d3B']} -> {a['d3N']}, coupures {a['cB']} -> {a['cN']}")
