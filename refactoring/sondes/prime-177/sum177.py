"""Fiche 177 : résumé du banc N (état de départ) contre K (prime sur les PV au tour réel), par version et par échantillon.
Ne compte que les tours à mémoire fidèle (aucun des deux rejeux n'a encore quitté l'autre, tours de bulbe compris), sauf mention.
  python3 sum177.py out/<v>.jsonl ... [--liste]"""
import json, re, sys, collections
LIST = '--liste' in sys.argv
STEP = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) (?:allies [-\d.]+ \([-\d.]+\) )?danger ([\d.e+-]+) s (-?[\d.]+)( won)?( kills)?(?: lethal ([\d.]+))?')
NAMES = {'fc603c3': 'v32', '151eb40': 'v33', '6fc2e34': 'v29', '8d17b57': 'v30', '5b0c33d': 'v31', '5dfbcdf': 'v20', '8806e96': 'v15',
         'ad5cf35': 'v34', '95d0d4d': 'v35'}
def first(line):
    m = STEP.search(line or '')
    if m is None: return None
    return dict(dmg=float(m.group(4)), kills=bool(m.group(8) or m.group(9)), body=f'{m.group(1)}>{m.group(2)} {m.group(3)}'[:70])
def plan_of(side):
    """Issue du tour joué : étape choisie, ou (sans ligne chosen) le plan du livre absent (repli)."""
    if side is None: return None
    f = first(side.get('chosen'))
    if f is not None: return f
    return dict(dmg=None, kills=False, body=f"({(side.get('plan') or '').split('plan ')[-1] or 'sans plan'}) {' '.join(side.get('calls') or [])[:50]}")
stats = collections.OrderedDict()
listing = []
SIDE = int(next((a.split('=')[1] for a in sys.argv if a.startswith('--side=')), 1))
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    head = None
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': head = d; continue
        if 'rows' not in d: continue
        version = NAMES.get(head['played'], head['played'])
        label = head['sides'][SIDE]
        ev = sorted([(r['start'], r['sides']) for r in d['rows']] + [(b['start'], b['sides']) for b in d.get('bulbs', [])], key=lambda x: x[0])
        split = next((s for s, sd in ev if sd[0] is None or sd[SIDE] is None or sd[0].get('calls') != sd[SIDE].get('calls')), float('inf'))
        for r in d['rows']:
            a, b = r['sides'][0], r['sides'][SIDE]
            if a is None or b is None: continue
            sample = ('validé ' + ('test' if d['test'] else 'classé')) if r['valid'] else ('certain' if r['sure'] else None)
            if sample is None: continue
            if d['team'] and r['valid']: sample += ' équipe'
            elif d['team']: sample = 'certain équipe'
            key = (version, sample)
            st = stats.setdefault(key, collections.Counter())
            faithful = r['start'] <= split
            st['tours'] += 1
            if not faithful: st['non fidèles'] += 1; continue
            st['fidèles'] += 1
            changed = a['key'] != b['key'] or a['actions'] != b['actions']
            pa, pb = plan_of(a), plan_of(b)
            if pa and pa['kills']: st['kills N'] += 1
            if pb and pb['kills']: st['kills K'] += 1
            if not changed: continue
            st['changés'] += 1
            da, db = pa['dmg'], pb['dmg']
            tag = ''
            if pb['dmg'] is None or pa['dmg'] is None: st['plan du livre absent'] += 1; tag = 'repli'
            else:
                st['Δdmg'] += db - da
                if db > da + 0.05: st['+dmg'] += 1
                elif db < da - 0.05: st['-dmg'] += 1
            if pa['kills'] and not pb['kills']: st['kill perdu'] += 1; tag += ' KILL PERDU'
            if pb['kills'] and not pa['kills']: st['kill gagné'] += 1; tag += ' kill gagné'
            listing.append(f"{version} {sample:20s} {d['fight']}:{r['round']} {d['leek']:12s} N {pa['dmg'] if pa['dmg'] is not None else '-':>6}{' K' if pa['kills'] else '  '} {pa['body'][:48]:48s} | K {pb['dmg'] if pb['dmg'] is not None else '-':>6}{' K' if pb['kills'] else '  '} {pb['body'][:48]:48s} {tag}")
        # Bulbes : tours de bulbe fidèles, changés, dégâts et mises à mort (ligne chosen du bulbe).
        bst = stats.setdefault((version, 'bulbes'), collections.Counter())
        for bt in d.get('bulbs', []):
            a, b = bt['sides'][0], bt['sides'][SIDE]
            if a is None or b is None or not bt['sure']: continue
            bst['tours'] += 1
            if bt['start'] > split: bst['non fidèles'] += 1; continue
            bst['fidèles'] += 1
            pa, pb = first(a.get('chosen')), first(b.get('chosen'))
            if pa and pa['kills']: bst['kills N'] += 1
            if pb and pb['kills']: bst['kills K'] += 1
            if a.get('calls') != b.get('calls') or (pa or {}).get('body') != (pb or {}).get('body'):
                bst['changés'] += 1
                bst['Δdmg'] += (pb or {}).get('dmg', 0) - (pa or {}).get('dmg', 0)
                listing.append(f"{version} bulbe {d['fight']}:{bt['round']} #{bt['entity']} N {(pa or {}).get('dmg')} {(pa or {}).get('body')} | K {(pb or {}).get('dmg')} {(pb or {}).get('body')}")
cols = ['tours', 'fidèles', 'changés', '+dmg', '-dmg', 'Δdmg', 'plan du livre absent', 'kills N', 'kills K', 'kill perdu', 'kill gagné']
print(f'côté {label} contre {head["sides"][0]}')
print('version échantillon'.ljust(32) + ' '.join(c[:10].rjust(10) for c in cols))
for (version, sample), st in stats.items():
    print(f'{version:5s} {sample:26s}' + ' '.join((f"{st[c]:+.1f}" if c == 'Δdmg' else str(st[c])).rjust(10) for c in cols))
tot = collections.OrderedDict()
for (version, sample), st in stats.items():
    group = 'bulbes' if sample == 'bulbes' else ('validés' if sample.startswith('validé') else 'état certain (non validés)')
    tot.setdefault(group, collections.Counter()).update(st)
    tot.setdefault('poireaux, tout' if group != 'bulbes' else 'bulbes, tout', collections.Counter()).update(st)
print('TOTAL')
for group, st in tot.items():
    print(f'      {group:26s}' + ' '.join((f"{st[c]:+.1f}" if c == 'Δdmg' else str(st[c])).rjust(10) for c in cols))
if LIST:
    print()
    for line in listing: print(line)
