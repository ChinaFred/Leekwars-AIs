"""Coût modélisé par poireau et par plafond : python3 opsleek.py <sortie.jsonl>...
Par poireau : plafond (ligne Operations), tours, ops médiane / 9e décile / max, tours avec COUPURE, lignes COUPURE, unanimes, profondeur 3 ;
bulbes du poireau : tours, ops médiane / max, lignes COUPURE. Un côté par colonne."""
import json, re, sys, collections, statistics
rows, bulbs, heads = [], [], []
for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': heads.append(d); continue
        for r in d.get('rows', []): r.update(fight=d['fight'], leek=d['leek']); rows.append(r)
        for b in d.get('bulbs', []): b.update(fight=d['fight'], leek=d['leek']); bulbs.append(b)
sides = heads[0]['sides']
CAP = re.compile(r'Operations: \d+/(\d+)')
def q(v, p): v = sorted(v); return v[min(len(v) - 1, int(p * len(v)))] if v else 0
caps = {}
for r in rows:
    for s in r['sides']:
        m = CAP.search((s or {}).get('operations') or '')
        if m: caps[r['leek']] = int(m.group(1))
for leek in sorted({r['leek'] for r in rows}, key=lambda k: (caps.get(k, 0), k)):
    lr = [r for r in rows if r['leek'] == leek]; lb = [b for b in bulbs if b['leek'] == leek]
    print(f"\n{leek} plafond {caps.get(leek, 0)/1e6:.0f} M : {len({r['fight'] for r in lr})} combats, {len(lr)} tours, {len(lb)} tours de bulbe")
    for i, name in enumerate(sides):
        ss = [r['sides'][i] for r in lr if r['sides'][i]]
        ops = [s['ops'] for s in ss if s.get('ops') is not None]
        cut_turns = sum(1 for s in ss if s.get('cuts')); cut_lines = sum(len(s.get('cuts') or []) for s in ss)
        unan = sum(1 for s in ss if 'unanimous' in (s.get('profile') or '')); d3 = sum(1 for s in ss if s.get('depth') == 3)
        bs = [b['sides'][i] for b in lb if b['sides'][i]]
        bops = [s['ops'] for s in bs if s.get('ops') is not None]
        bcut = sum(len(s.get('cuts') or []) for s in bs)
        print(f"  {name}: ops méd {statistics.median(ops)/1e6:.2f} M d9 {q(ops, .9)/1e6:.2f} M max {max(ops)/1e6:.2f} M ; COUPURE {cut_turns} tours / {cut_lines} lignes ;"
              f" unanimes {unan} ; prof. 3 {d3}" + (f" | bulbes méd {statistics.median(bops)/1e6:.2f} M max {max(bops)/1e6:.2f} M COUPURE {bcut}" if bops else ''))
