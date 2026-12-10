"""Fiche 204 (copie de opspois201.py) : ops modélisées et lignes de coupure des tours de poireau où un poison est sur moi au tour joué (étape choisie de B avec
« poison », ou de N avec « poison » ou « cleanse ») contre les autres tours, côtés B et N. python3 -I opspois201.py <banc.jsonl>..."""
import json, sys, collections
acc = collections.defaultdict(lambda: {'n': 0, 'B': 0, 'N': 0, 'cB': 0, 'cN': 0})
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
            key = 'empoisonné' if ' poison ' in cb or ' poison ' in cn or 'antidote' in cb or 'antidote' in cn else 'autre'
            a = acc[key]
            a['n'] += 1; a['B'] += b['ops']; a['N'] += n['ops']; a['cB'] += b['cuts']; a['cN'] += n['cuts']
for key, a in acc.items():
    print(f"{key}: tours {a['n']}, ops B {a['B'] / max(1, a['n']) / 1e6:.3f} M, N {a['N'] / max(1, a['n']) / 1e6:.3f} M "
          f"({100 * (a['N'] / max(1, a['B']) - 1):+.2f} %), coupures {a['cB']} -> {a['cN']}")
