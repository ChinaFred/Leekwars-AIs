"""Fiche 119, commit 2 : banc fusionné. out/<v>.jsonl (BASE, C1, avec auto-validation) + out3/<v>.jsonl (C2, K, Kc, sans).
Compare deux côtés A et B (noms) sur les tours de poireau validés ou certains, à mémoire fidèle (aucun des deux rejeux n'a encore quitté l'autre).
Mise à mort au tour joué : `outcome.kills` (mort sûre, ou moyenne ≥ PV avant le commit 2) ou une chance de tuer (`TurnStep.win`, commit 2).
  python3 ana2.py A B [--liste] [--versions a,b]"""
import json, re, sys, collections, os
B = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f119/bench/"
NAMES = {'fc603c3': 'v32', '151eb40': 'v33', '6fc2e34': 'v29', '8d17b57': 'v30', '5b0c33d': 'v31', 'ad5cf35': 'v34', '95d0d4d': 'v35', 'cd3be2c': 'v36', '5dfbcdf': 'v20'}
args = [a for a in sys.argv[1:] if not a.startswith('--')]
SA, SB = args[0], args[1]
LIST = '--liste' in sys.argv
DMG = re.compile(r'dmg ([\d.]+)')


def load(path):
    head, units = None, {}
    if not os.path.exists(path):
        return None, {}
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head':
            head = d
            continue
        units[(d['fight'], d['leek'])] = d
    return head, units


def dmg_of(side):
    h = side.get('hook')
    m = DMG.search(side.get('chosen') or '')
    line = None if m is None else float(m.group(1))
    if h is not None and h.get('chance') is not None and h.get('follow') is None and h.get('life') is not None:
        return h['chance'] * h['life'] + (1 - h['chance']) * h['damage']
    return line


def tue(h):
    return bool(h and (h['kills'] or h.get('chance') is not None))


stats = collections.OrderedDict()
listing = []
for v, name in NAMES.items():
    h1, u1 = load(B + f"out/{v}.jsonl")
    h3, u3 = load(B + f"out3/{v}.jsonl")
    if h3 is None:
        continue
    names = (h1['sides'] if h1 else []) + h3['sides']
    if SA not in names or SB not in names:
        continue
    ia, ib = names.index(SA), names.index(SB)
    for key, d3 in u3.items():
        if 'rows' not in d3:
            continue
        d1 = u1.get(key)
        if d1 is not None and 'rows' not in d1:
            continue
        rows1 = {r['start']: r for r in (d1['rows'] if d1 else [])}
        bulbs1 = {b['start']: b for b in (d1.get('bulbs', []) if d1 else [])}
        def merged(r3, r1):
            return (r1['sides'] if r1 is not None else [None, None]) + r3['sides']
        ev = []
        for r in d3['rows']:
            ev.append((r['start'], merged(r, rows1.get(r['start']))))
        for b in d3.get('bulbs', []):
            ev.append((b['start'], merged(b, bulbs1.get(b['start']))))
        ev.sort(key=lambda x: x[0])
        split = next((s for s, sd in ev if sd[ia] is None or sd[ib] is None or sd[ia].get('calls') != sd[ib].get('calls')), float('inf'))
        for r in d3['rows']:
            r1 = rows1.get(r['start'])
            sides = merged(r, r1)
            a, b = sides[ia], sides[ib]
            if a is None or b is None:
                continue
            valid = r1 is not None and r1['valid']
            sure = r['sure'] and (r1 is None or r1['sure'])
            sample = 'validés' if valid else ('certains' if sure else None)
            if sample is None:
                continue
            st = stats.setdefault(sample, collections.Counter())
            st['tours'] += 1
            if r['start'] > split:
                st['non fidèles'] += 1
                continue
            st['fidèles'] += 1
            ha, hb = a.get('hook'), b.get('hook')
            if tue(ha): st['tue A'] += 1
            if tue(hb): st['tue B'] += 1
            if ha and ha['won']: st['won A'] += 1
            if hb and hb['won']: st['won B'] += 1
            if ha and ha['won'] and not ha['certain']: st['won A P<1'] += 1
            if hb and hb['won'] and not hb['certain']: st['won B P<1'] += 1
            if ha and ha.get('chance') is not None: st['A 0<P<1'] += 1
            if hb and hb.get('chance') is not None: st['B 0<P<1'] += 1
            if ha and ha['lethal']: st['mortel A'] += 1
            if hb and hb['lethal']: st['mortel B'] += 1
            changed = a['key'] != b['key'] or a['actions'] != b['actions']
            if not changed:
                continue
            st['changés'] += 1
            da, db = dmg_of(a), dmg_of(b)
            tag = ''
            if da is None or db is None:
                st['sans livre'] += 1
                tag = 'repli'
            else:
                st['Δdmg'] += db - da
                if db > da + 0.05: st['+dmg'] += 1
                elif db < da - 0.05: st['-dmg'] += 1
            ka, kb = tue(ha), tue(hb)
            if ka and not kb: st['kill perdu'] += 1; tag += ' KILL PERDU'
            if kb and not ka: st['kill gagné'] += 1; tag += ' kill gagné'
            def desc(h, side):
                if h is None: return f"{(side.get('chosen') or '-')[15:90]}"
                p = '' if h.get('chance') is None else f" P={h['chance']:.2f}"
                life = '-' if h['life'] is None else round(h['life'], 1)
                return f"#{h['target']} PV {life} dmg {h['damage']:.1f}{' K' if h['kills'] else ''}{' W' if h['won'] else ''}{' C' if h['certain'] else ''}{' L' if h['lethal'] else ''}{p} | {(side.get('chosen') or '-')[15:95]}"
            listing.append(f"{name} {sample:8s} {key[0]}:{r['round']} {key[1]:13s} {'équipe' if d3['team'] else ''}{tag}\n    A {desc(ha, a)}\n    B {desc(hb, b)}")
cols = ['tours', 'fidèles', 'changés', '+dmg', '-dmg', 'Δdmg', 'sans livre', 'tue A', 'tue B', 'kill perdu', 'kill gagné', 'won A', 'won B', 'won A P<1', 'won B P<1', 'A 0<P<1', 'B 0<P<1', 'mortel A', 'mortel B']
print(f'A = {SA}, B = {SB}')
print('échantillon'.ljust(10) + ' '.join(c[:10].rjust(10) for c in cols))
for sample, st in stats.items():
    print(f'{sample:10s}' + ' '.join((f"{st[c]:+.1f}" if c == 'Δdmg' else str(st[c])).rjust(10) for c in cols))
if LIST:
    print()
    for line in listing:
        if '--kills' in sys.argv and 'KILL' not in line and 'kill' not in line:
            continue
        print(line)
