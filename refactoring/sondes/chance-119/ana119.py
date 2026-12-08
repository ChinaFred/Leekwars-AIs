"""Fiche 119 : résumé du banc, côté 0 (référence) contre côté SIDE, tours de poireau à mémoire fidèle (validés, ou à état certain).
Mise à mort au tour joué : l'étape choisie tue sa cible en moyenne (`outcome.kills`, crochet `__chosen119`).
  python3 ana119.py out/*.jsonl [--side=1] [--liste]"""
import json, re, sys, collections
LIST = '--liste' in sys.argv
SIDE = int(next((a.split('=')[1] for a in sys.argv if a.startswith('--side=')), 1))
NAMES = {'fc603c3': 'v32', '151eb40': 'v33', '6fc2e34': 'v29', '8d17b57': 'v30', '5b0c33d': 'v31', 'ad5cf35': 'v34', '95d0d4d': 'v35', 'cd3be2c': 'v36'}
DMG = re.compile(r'dmg ([\d.]+)')
def dmg(side):
    m = DMG.search((side or {}).get('chosen') or '')
    return None if m is None else float(m.group(1))
stats = collections.OrderedDict()
listing = []
heads = {}
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    head = None
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': head = d; continue
        if 'rows' not in d: continue
        version = NAMES.get(head['played'], head['played'])
        heads[version] = head['sides']
        ev = sorted([(r['start'], r['sides']) for r in d['rows']] + [(b['start'], b['sides']) for b in d.get('bulbs', [])], key=lambda x: x[0])
        split = next((s for s, sd in ev if sd[0] is None or sd[SIDE] is None or sd[0].get('calls') != sd[SIDE].get('calls')), float('inf'))
        for r in d['rows']:
            a, b = r['sides'][0], r['sides'][SIDE]
            if a is None or b is None: continue
            sample = 'validés' if r['valid'] else ('certains' if r['sure'] else None)
            if sample is None: continue
            st = stats.setdefault(sample, collections.Counter())
            st['tours'] += 1
            if r['start'] > split: st['non fidèles'] += 1; continue
            st['fidèles'] += 1
            ha, hb = a.get('hook'), b.get('hook')
            if ha and ha['kills']: st['tue A'] += 1
            if hb and hb['kills']: st['tue B'] += 1
            if ha and ha['won']: st['won A'] += 1
            if hb and hb['won']: st['won B'] += 1
            if ha and ha['won'] and not ha['certain']: st['won A P<1'] += 1
            if hb and hb['won'] and not hb['certain']: st['won B P<1'] += 1
            if hb and hb.get('chance') is not None: st['B 0<P<1'] += 1
            if ha and ha['lethal']: st['mortel A'] += 1
            if hb and hb['lethal']: st['mortel B'] += 1
            changed = a['key'] != b['key'] or a['actions'] != b['actions']
            if not changed: continue
            st['changés'] += 1
            da, db = dmg(a), dmg(b)
            tag = ''
            if da is None or db is None: st['sans livre'] += 1; tag = 'repli'
            else:
                st['Δdmg'] += db - da
                if db > da + 0.05: st['+dmg'] += 1
                elif db < da - 0.05: st['-dmg'] += 1
            ka, kb = bool(ha and ha['kills']), bool(hb and hb['kills'])
            if ka and not kb: st['kill perdu'] += 1; tag += ' KILL PERDU'
            if kb and not ka: st['kill gagné'] += 1; tag += ' kill gagné'
            def desc(h, side):
                if h is None: return f"{(side.get('chosen') or '-')[15:80]}"
                p = '' if h.get('chance') is None else f" P={h['chance']:.2f}"
                return f"#{h['target']} PV {h['life'] if h['life'] is None else round(h['life'], 1)} net {h['net']:.1f}{' K' if h['kills'] else ''}{' W' if h['won'] else ''}{' C' if h['certain'] else ''}{' L' if h['lethal'] else ''}{p} | {(side.get('chosen') or '-')[15:70]}"
            listing.append(f"{version} {sample:8s} {d['fight']}:{r['round']} {d['leek']:12s} {'équipe' if d['team'] else ''}{tag}\n    A {desc(ha, a)}\n    B {desc(hb, b)}")
cols = ['tours', 'fidèles', 'changés', '+dmg', '-dmg', 'Δdmg', 'sans livre', 'tue A', 'tue B', 'kill perdu', 'kill gagné', 'won A', 'won B', 'won A P<1', 'won B P<1', 'B 0<P<1', 'mortel A', 'mortel B']
print('côtés', heads)
print('échantillon'.ljust(10) + ' '.join(c[:10].rjust(10) for c in cols))
for sample, st in stats.items():
    print(f'{sample:10s}' + ' '.join((f"{st[c]:+.1f}" if c == 'Δdmg' else str(st[c])).rjust(10) for c in cols))
if LIST:
    print()
    for line in listing: print(line)
