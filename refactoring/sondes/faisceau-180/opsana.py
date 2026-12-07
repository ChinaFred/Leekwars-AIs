"""Coût modélisé (banc bench180.mjs --costs) : python3 opsana.py <sortie.jsonl>... [--liste]
Par côté : tours du poireau (ops de fin de tour : médiane, 9e décile, max ; profondeurs ; lignes COUPURE par cause ; tours unanimes ;
dégâts du tour 1) ; tours de bulbe (ops de fin de tour, max ; COUPURE). Écart par tour contre la référence (premier côté)."""
import json, re, sys, collections, statistics
rows, bulbs, heads = [], [], []
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': heads.append(d); continue
        for r in d.get('rows', []): r.update(fight=d['fight'], leek=d['leek']); rows.append(r)
        for b in d.get('bulbs', []): b.update(fight=d['fight'], leek=d['leek']); bulbs.append(b)
sides = heads[0]['sides']
STEP = re.compile(r'dmg ([\d.]+)')
def q(v, p): v = sorted(v); return v[min(len(v) - 1, int(p * len(v)))] if v else 0
def cause(line):
    for k in ['niveau développé en partie', "plus assez d'opérations", "plafond d'opérations", 'garde de temps', 'repli', 'carte de danger', 'boost PM', 'sortie du chef']:
        if k in line: return k
    return line[:40]
print(f"{len(set(r['fight'] for r in rows))} combats, {len(rows)} tours du poireau, {len(bulbs)} tours de bulbe ; côtés {sides}")
for i, name in enumerate(sides):
    ops = [r['sides'][i]['ops'] for r in rows if r['sides'][i] and r['sides'][i].get('ops') is not None]
    dep = collections.Counter((r['sides'][i] or {}).get('depth') for r in rows)
    cuts = collections.Counter(cause(c) for r in rows for c in (r['sides'][i] or {}).get('cuts', []))
    turns_cut = sum(1 for r in rows if (r['sides'][i] or {}).get('cuts'))
    unan = sum(1 for r in rows if 'unanimous' in ((r['sides'][i] or {}).get('profile') or ''))
    dmg = sum(float(m.group(1)) for r in rows for m in [STEP.search((r['sides'][i] or {}).get('chosen') or '')] if m)
    bops = [b['sides'][i]['ops'] for b in bulbs if b['sides'][i] and b['sides'][i].get('ops') is not None]
    bcuts = collections.Counter(cause(c) for b in bulbs for c in (b['sides'][i] or {}).get('cuts', []))
    print(f"\n{name}: poireau ops méd {statistics.median(ops):,.0f} d9 {q(ops, .9):,.0f} max {max(ops):,.0f} somme {sum(ops):,.0f} ; profondeurs {dict(sorted(dep.items(), key=lambda x: str(x[0])))} ;"
          f" unanimes {unan} ; dégâts tour 1 {dmg:.0f}")
    print(f"   COUPURE : {turns_cut} tours, {dict(cuts)}")
    if bops: print(f"   bulbes : ops méd {statistics.median(bops):,.0f} d9 {q(bops, .9):,.0f} max {max(bops):,.0f} ; COUPURE {dict(bcuts)}")
    if i > 0:
        d = [r['sides'][i]['ops'] - r['sides'][0]['ops'] for r in rows if r['sides'][i] and r['sides'][0] and r['sides'][i].get('ops') is not None and r['sides'][0].get('ops') is not None]
        ch = sum(1 for r in rows if r['sides'][i] and r['sides'][0] and (r['sides'][i]['key'] != r['sides'][0]['key'] or r['sides'][i]['actions'] != r['sides'][0]['actions']))
        fa = [r for r in rows if r['sides'][i] and r['sides'][0] and r['sides'][i]['faithful'] and r['sides'][0]['faithful']]
        chf = sum(1 for r in fa if r['sides'][i]['key'] != r['sides'][0]['key'] or r['sides'][i]['actions'] != r['sides'][0]['actions'])
        print(f"   contre {sides[0]} : écart par tour méd {statistics.median(d):+,.0f} moyenne {statistics.mean(d):+,.0f} ; tours changés {ch} (fidèles {chf}/{len(fa)})")
