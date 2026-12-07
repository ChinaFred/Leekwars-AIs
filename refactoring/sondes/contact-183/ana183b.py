"""Fiche 183 : détails du banc complet (cmp183) : tours changés par actions, dégâts du poireau, ops par tour (rapport B/A), coupures."""
import json, sys, collections, statistics as st

rows = [json.loads(l) for f in sys.argv[1:] for l in open(f) if l.strip()]
leek_changed = []
bulb_changed = collections.Counter()
ratios = {'leek': [], 'bulb': []}
deltas = {'leek': [], 'bulb': []}
cuts = []
summon_rows = []
for r in rows:
    A = {(t['entity'], t['start']): t for t in r['a']['turns']}
    B = {(t['entity'], t['start']): t for t in r['b']['turns']}
    for key in sorted(set(A) & set(B)):
        a, b = A[key], B[key]
        kind = 'bulb' if a['bulb'] else 'leek'
        if a['ops'] and b['ops']:
            ratios[kind].append(b['ops'] / a['ops'])
            deltas[kind].append(b['ops'] - a['ops'])
        if a['cut'] != b['cut']:
            cuts.append((r['version'], r['fight'], a['round'], a['name'], a['cut'], b['cut'], a['ops'], b['ops']))
        if a['calls'] != b['calls']:
            if kind == 'leek':
                leek_changed.append((r['version'], r['fight'], a['round'], a['dmg'] or 0, b['dmg'] or 0, a['chosen'], b['chosen'], a['calls'], b['calls']))
            else:
                bulb_changed[(r['version'], a['name'])] += 1
        sa = [c for c in a['calls'] if '_bulb@' in c]; sb = [c for c in b['calls'] if '_bulb@' in c]
        if sa != sb:
            summon_rows.append((r['version'], r['fight'], a['round'], sa, sb, a['dmg'] or 0, b['dmg'] or 0))

print(f"tours de poireau changés (actions) : {len(leek_changed)} ; dégâts prévus {sum(x[3] for x in leek_changed):.0f} -> {sum(x[4] for x in leek_changed):.0f}")
for v in sorted({x[0] for x in leek_changed}):
    xs = [x for x in leek_changed if x[0] == v]
    print(f"  {v}: {len(xs)} changés, dégâts {sum(x[3] for x in xs):.0f} -> {sum(x[4] for x in xs):.0f}")
print("tours de bulbe changés (actions) :", dict(bulb_changed))
for kind in ('leek', 'bulb'):
    rs = sorted(ratios[kind]); ds = sorted(deltas[kind])
    q = lambda xs, p: xs[min(len(xs) - 1, int(p * len(xs)))]
    print(f"ops {kind} : {len(rs)} tours, rapport B/A médiane {st.median(rs):.4f}, p90 {q(rs, 0.9):.4f}, p99 {q(rs, 0.99):.4f}, max {rs[-1]:.3f} ; "
          f"écart médian {st.median(ds):.0f}, p90 {q(ds, 0.9):.0f}, max {ds[-1]:.0f}, min {ds[0]:.0f}")
print(f"coupures différentes : {len(cuts)} tours (A > B : {sum(c[4] > c[5] for c in cuts)}, B > A : {sum(c[5] > c[4] for c in cuts)})")
for c in cuts[:30]: print("  ", c)
print(f"invocations différentes : {len(summon_rows)}")
for s in summon_rows: print("  ", s)
