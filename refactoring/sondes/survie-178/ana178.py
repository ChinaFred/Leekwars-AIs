"""Fiche 178 : lecture du banc bench178.mjs.  python3 ana178.py <items.json> <sortie.jsonl>... [--liste] [--bulbes]
Pour chaque variante contre la référence (premier côté) : tours changés, dégâts du tour 1, tours létaux retenus et leur chance de mort,
mises à mort au tour joué (marqueur « kills » du prototype), soin et bouclier sans tir ; par échantillon (validés classés / tests ; non
validés à état certain)."""
import json, re, sys, collections
items = json.load(open(sys.argv[1]))
COST = {c['name']: c['cost'] for c in items['chips']['chips'].values()}
LIST = '--liste' in sys.argv
BULBS = '--bulbes' in sys.argv
STEP = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) (?:allies [-\d.]+ \([-\d.]+\) )?danger ([\d.e+-]+) s (-?[\d.]+)( won)?( kills)?(?: lethal ([\d.]+))?')
def first(line):
    m = STEP.search(line or '')
    if m is None: return None
    body = m.group(3)
    sup = re.search(r'support:(\S+)', body)
    return dict(dmg=float(m.group(4)), heal=float(m.group(5)), danger=float(m.group(6)), s=float(m.group(7)), won=bool(m.group(8)),
                kills=bool(m.group(8) or m.group(9)), lethal=m.group(10) is not None, p=float(m.group(10)) if m.group(10) else 0.0,
                sups=sup.group(1).split('+') if sup else [], body=body, cells=f'{m.group(1)}>{m.group(2)}')
heads, units, rows = [], [], []
for path in [a for a in sys.argv[2:] if not a.startswith('--')]:
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': heads.append(d); continue
        units.append(d)
        for r in d.get('rows', []):
            r['fight'] = d['fight']; r['leek'] = d['leek']; r['test'] = d['test']; r['team'] = d['team']; rows.append(r)
sides = heads[0]['sides']
def changed(r, i):
    a, b = r['sides'][0], r['sides'][i]
    return a is not None and b is not None and (a['key'] != b['key'] or a['actions'] != b['actions'])
def report(sel, label):
    print(f"\n{label} : {len(sel)} états")
    stat = []
    for i, name in enumerate(sides):
        c = collections.Counter(); ps = []
        for r in sel:
            s = r['sides'][i]
            f = first((s or {}).get('chosen'))
            if f is None: c['sans plan'] += 1; continue
            c['dmg'] += f['dmg']
            care = sum(COST.get(x, 0) for x in f['sups'])
            if f['dmg'] == 0: c['tours sans tir'] += 1
            if f['dmg'] == 0 and care > 0: c['PT soin+bouclier sans tir'] += care
            if f['lethal']: c['létaux retenus'] += 1; ps.append(f['p'])
            if f['kills']: c['mises à mort'] += 1
            if f['won']: c['victoires'] += 1
        ch = [r for r in sel if changed(r, i)] if i > 0 else []
        fa = [r for r in sel if r['sides'][0] and r['sides'][i] and r['sides'][0]['faithful'] and r['sides'][i]['faithful']]
        stat.append((name, c, ps, ch, fa))
    for name, c, ps, ch, fa in stat:
        extra = '' if name == sides[0] else f" ; tour 1 changé {len(ch)} ({100 * len(ch) / max(1, len(sel)):.1f} %), à mémoire fidèle {sum(1 for r in fa if r in ch)}/{len(fa)}"
        print(f"  {name:7s} dégâts {c['dmg']:.1f} ; sans tir {c['tours sans tir']} ; PT soin+bouclier sans tir {c['PT soin+bouclier sans tir']} ; létaux {c['létaux retenus']}"
              f" (chances {', '.join(f'{p:.2f}' for p in sorted(ps))}) ; mises à mort {c['mises à mort']} ; victoires {c['victoires']}{extra}")
    for i, name in enumerate(sides):
        if i == 0: continue
        _, _, _, ch, _ = stat[i]
        g = lambda r, k: first((r['sides'][k] or {}).get('chosen')) or {}
        more = sum(1 for r in ch if g(r, i).get('dmg', 0) > g(r, 0).get('dmg', 0) + 0.05)
        less = sum(1 for r in ch if g(r, i).get('dmg', 0) < g(r, 0).get('dmg', 0) - 0.05)
        added = sum(g(r, i).get('dmg', 0) - g(r, 0).get('dmg', 0) for r in ch)
        lost_kill = [r for r in sel if g(r, 0).get('kills') and not g(r, i).get('kills')]
        new_kill = [r for r in sel if g(r, i).get('kills') and not g(r, 0).get('kills')]
        new_lethal = [r for r in sel if g(r, i).get('lethal') and not g(r, 0).get('lethal')]
        gone_lethal = [r for r in sel if g(r, 0).get('lethal') and not g(r, i).get('lethal')]
        print(f"  {name} contre {sides[0]} : plus de dégâts {more}, moins {less}, dégâts ajoutés {added:+.1f} ; mises à mort perdues {len(lost_kill)}, gagnées {len(new_kill)} ;"
              f" létaux ajoutés {len(new_lethal)}, retirés {len(gone_lethal)}")
        if LIST:
            fmt = lambda f: '-' if not f else f"{f['cells']} {f['body'][:60]} dmg {f['dmg']} danger {f['danger']:.0f} s {f['s']}{' TUE' if f['kills'] else ''}{' LÉTAL %.2f' % f['p'] if f['lethal'] else ''}"
            for r in ch:
                print(f"      {r['fight']}:{r['round']} {r['leek']}{'' if r['sides'][i]['faithful'] else ' (après divergence)'} : {fmt(g(r, 0))}  =>  {fmt(g(r, i))}")
excl = collections.Counter(c for u in units for c in u['excluded'])
print(f"versions {[h['played'] for h in heads]} : {sum(h['fights'] for h in heads)} combats, {len(units)} poireaux, tours {sum(u['turns'] for u in units)}, validés {sum(u['valid'] for u in units)} ; côtés {sides}")
print('  exclus :', ', '.join(f'{k} {v}' for k, v in excl.most_common(4)), '; non rejouables :', sum(1 for u in units if u.get('unplayable')))
report([r for r in rows if r['valid'] and not r['test']], 'VALIDÉS, combats classés')
report([r for r in rows if r['valid'] and r['test']], 'VALIDÉS, combats de test')
report([r for r in rows if not r['valid']], 'NON VALIDÉS, état de départ certain (équipe surtout)')
if BULBS:
    bulbs = [dict(b, fight=u['fight'], test=u['test']) for u in units for b in u.get('bulbs', [])]
    for i, name in enumerate(sides):
        if i == 0: continue
        ch = [b for b in bulbs if (first(b['sides'][0]['chosen']) or {}).get('body') != (first(b['sides'][i]['chosen']) or {}).get('body') or b['sides'][0]['calls'] != b['sides'][i]['calls']]
        fa = [b for b in bulbs if b['sides'][0]['faithful'] and b['sides'][i]['faithful']]
        tot = lambda k, f: sum((first(b['sides'][k]['chosen']) or {}).get(f, 0) for b in bulbs)
        print(f"\nBULBES {name} contre {sides[0]} : {len(bulbs)} tours, changés {len(ch)}, à mémoire fidèle {sum(1 for b in fa if b in ch)}/{len(fa)} ;"
              f" dégâts {tot(0, 'dmg'):.1f} -> {tot(i, 'dmg'):.1f} ; létaux retenus {tot(0, 'lethal')} -> {tot(i, 'lethal')} ; mises à mort {tot(0, 'kills')} -> {tot(i, 'kills')}")
        if LIST:
            for b in ch[:60]:
                print(f"      {b['fight']}:{b['round']} #{b['entity']}{'' if b['sides'][i]['faithful'] else ' (après divergence)'} : {(b['sides'][0]['chosen'] or '-')[15:140]}  =>  {(b['sides'][i]['chosen'] or '-')[15:140]}")
