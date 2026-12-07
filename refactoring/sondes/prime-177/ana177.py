"""Fiche 180 : lecture du banc bench180.mjs.  python3 ana180.py <sortie.jsonl>... [--liste] [--bulbes] [--pairs A,B;...]
Par échantillon (validés classés, validés tests, non validés à état certain) : par côté dégâts du tour 1, tours « unanimous turn 1 »,
profondeurs, unités de travail ; par côté contre la référence (premier côté) : tours changés (fidèles), plus/moins de dégâts ;
par paire : tours où le plan rendu de l'un est battu par celui de l'autre à son propre score (même profondeur, mémoire fidèle)."""
import json, re, sys, collections, statistics
LIST = '--liste' in sys.argv
BULBS = '--bulbes' in sys.argv
STEP = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) (?:allies [-\d.]+ \([-\d.]+\) )?danger ([\d.e+-]+) s (-?[\d.]+)( won)?( kills)?(?: lethal ([\d.]+))?')
PROF = re.compile(r'depth (\d+), (\d+) plans, (\d+) work units')
def first(line):
    m = STEP.search(line or '')
    if m is None: return None
    return dict(dmg=float(m.group(4)), heal=float(m.group(5)), s=float(m.group(7)), won=bool(m.group(8)), kills=bool(m.group(8) or m.group(9)),
                lethal=m.group(10) is not None, body=m.group(3), cells=f'{m.group(1)}>{m.group(2)}')
heads, units, rows = [], [], []
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': heads.append(d); continue
        units.append(d)
        # Séparation mutuelle : premier tour (poireau ou bulbe) où deux côtés appellent des actions différentes ; la mémoire des deux
        # rejeux est la même jusqu'à ce tour compris.
        ev = sorted([(r['start'], r['sides']) for r in d.get('rows', [])] + [(b['start'], b['sides']) for b in d.get('bulbs', [])], key=lambda x: x[0])
        def split(i, j, ev=ev):
            for start, sd in ev:
                a, b = sd[i], sd[j]
                if a is None or b is None or a.get('calls') != b.get('calls'): return start
            return float('inf')
        n = len(d['rows'][0]['sides']) if d.get('rows') else 0
        splits = {(i, j): split(i, j) for i in range(n) for j in range(n) if i < j}
        for r in d.get('rows', []):
            r.update(fight=d['fight'], leek=d['leek'], test=d['test'], team=d['team'], splits=splits); rows.append(r)
sides = heads[0]['sides']
def mutual(r, i, j):
    i, j = min(i, j), max(i, j)
    return r['start'] <= r['splits'].get((i, j), float('inf'))
def chg(r, i, j=0):
    a, b = r['sides'][j], r['sides'][i]
    return a is not None and b is not None and (a['key'] != b['key'] or a['actions'] != b['actions'])
def unan(s): return s is not None and 'unanimous turn 1' in (s.get('profile') or '')
def work(s):
    m = PROF.search((s or {}).get('profile') or '')
    return int(m.group(3)) if m else None
def report(sel, label):
    print(f"\n{label} : {len(sel)} états")
    for i, name in enumerate(sides):
        c = collections.Counter(); ws = []
        for r in sel:
            s = r['sides'][i]
            if s is None: c['absent'] += 1; continue
            f = first(s.get('chosen'))
            if unan(s): c['unanime'] += 1
            c[f"d{s.get('depth')}"] += 1
            w = work(s)
            if w is not None: ws.append(w)
            if f is None: c['sans plan'] += 1; continue
            c['dmg'] += f['dmg']
            if f['kills']: c['kills'] += 1
            if f['lethal']: c['létaux'] += 1
            steps = re.findall(r'\[(\d+>\d+ [^\]]*)\]', s.get('beam') or '')
            if len(steps) > 1:
                c['t2n'] += 1
                if ' lethal ' in steps[1] + ' ': c['t2'] += 1
        extra = ''
        if i > 0:
            ch = [r for r in sel if chg(r, i)]
            fa = [r for r in sel if r['sides'][0] and r['sides'][i] and mutual(r, 0, i)]
            g = lambda r, k: first((r['sides'][k] or {}).get('chosen')) or {}
            more = sum(1 for r in ch if g(r, i).get('dmg', 0) > g(r, 0).get('dmg', 0) + 0.05)
            less = sum(1 for r in ch if g(r, i).get('dmg', 0) < g(r, 0).get('dmg', 0) - 0.05)
            added = sum(g(r, i).get('dmg', 0) - g(r, 0).get('dmg', 0) for r in ch)
            lk = sum(1 for r in sel if g(r, 0).get('kills') and not g(r, i).get('kills'))
            gk = sum(1 for r in sel if g(r, i).get('kills') and not g(r, 0).get('kills'))
            extra = f" | changés {len(ch)} (fidèles {sum(1 for r in fa if r in ch)}/{len(fa)}), +dmg {more}, -dmg {less}, Δdmg {added:+.1f}, kills -{lk} +{gk}"
        print(f"  {name:4s} dmg {c['dmg']:.0f} kills {c['kills']} létaux {c['létaux']} t2 mortel {c['t2']}/{c['t2n']} unanimes {c['unanime']} d1/2/3 {c['d1']}/{c['d2']}/{c['d3']}"
              f" travail méd {statistics.median(ws) if ws else '-'} somme {sum(ws)}{extra}")
    # Battu à son propre score : mêmes profondeurs, mémoire fidèle des deux côtés.
    for i in range(len(sides)):
        for j in range(i + 1, len(sides)):
            beat_i = beat_j = diff_depth = 0; gi = gj = 0.0; lst = []
            for r in sel:
                a, b = r['sides'][i], r['sides'][j]
                if a is None or b is None or not mutual(r, i, j) or a.get('total') is None or b.get('total') is None: continue
                if a.get('depth') != b.get('depth'):
                    diff_depth += 1; continue
                if a['total'] < b['total'] - 0.05: beat_i += 1; gi += b['total'] - a['total']; lst.append((r, i, j))
                elif b['total'] < a['total'] - 0.05: beat_j += 1; gj += a['total'] - b['total']; lst.append((r, j, i))
            print(f"  {sides[i]} battu par {sides[j]} : {beat_i} (Σ {gi:.1f}) ; {sides[j]} battu par {sides[i]} : {beat_j} (Σ {gj:.1f}) ; profondeurs différentes {diff_depth}")
    if LIST:
        for i in range(1, len(sides)):
            for r in [r for r in sel if chg(r, i)]:
                g = lambda k: first((r['sides'][k] or {}).get('chosen')) or {}
                fmt = lambda k: f"{g(k).get('cells','-')} {g(k).get('body','')[:50]} dmg {g(k).get('dmg',0)} tot {(r['sides'][k] or {}).get('total')} d{(r['sides'][k] or {}).get('depth')}"
                print(f"    [{sides[i]}] {r['fight']}:{r['round']} {r['leek']}{'' if mutual(r, 0, i) else ' (après div.)'} : {fmt(0)}  =>  {fmt(i)}")
excl = collections.Counter(c for u in units for c in u['excluded'])
print(f"versions {[h['played'] for h in heads]} : {sum(h['fights'] for h in heads)} combats, {len(units)} poireaux, tours {sum(u['turns'] for u in units)}, validés {sum(u['valid'] for u in units)} ; côtés {sides}")
print('  non rejouables :', sum(1 for u in units if u.get('unplayable')), '; exclus :', ', '.join(f'{k} {v}' for k, v in excl.most_common(3)))
report([r for r in rows if r['valid'] and not r['test']], 'VALIDÉS, combats classés')
report([r for r in rows if r['valid'] and r['test']], 'VALIDÉS, combats de test')
report([r for r in rows if not r['valid'] and r['sure']], 'NON VALIDÉS, état de départ certain (équipe surtout)')
if BULBS:
    bulbs = [dict(b, fight=u['fight'], test=u['test']) for u in units for b in u.get('bulbs', []) if b['sure']]
    for i in range(1, len(sides)):
        ch = [b for b in bulbs if b['sides'][0] and b['sides'][i] and ((first(b['sides'][0]['chosen']) or {}).get('body') != (first(b['sides'][i]['chosen']) or {}).get('body') or b['sides'][0]['calls'] != b['sides'][i]['calls'])]
        fa = [b for b in bulbs if b['sides'][0] and b['sides'][i] and b['sides'][0]['faithful'] and b['sides'][i]['faithful']]
        tot = lambda k, f: sum((first((b['sides'][k] or {}).get('chosen')) or {}).get(f, 0) for b in bulbs)
        un = lambda k: sum(1 for b in bulbs if unan(b['sides'][k]))
        print(f"\nBULBES {sides[i]} contre {sides[0]} : {len(bulbs)} tours, changés {len(ch)}, fidèles {sum(1 for b in fa if b in ch)}/{len(fa)} ;"
              f" dégâts {tot(0, 'dmg'):.0f} -> {tot(i, 'dmg'):.0f} ; unanimes {un(0)} -> {un(i)} ; mises à mort {tot(0, 'kills')} -> {tot(i, 'kills')}")
