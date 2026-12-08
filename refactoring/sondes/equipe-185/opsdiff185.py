"""Écarts d'ops par tour de poireau entre deux côtés (tours fidèles, mêmes appels avant), par équipe ou seul, et ce que porte le tour.
python3 -I opsdiff185.py <fichiers.jsonl>... A B"""
import json, sys, collections, statistics
paths, SA, SB = sys.argv[1:-2], sys.argv[-2], sys.argv[-1]
units = {}
for path in paths:
    for line in open(path):
        u = json.loads(line)
        k = (u['fight'], u['leek'])
        if k in units:
            units[k]['sides'].update(u['sides'])
        else:
            units[k] = u
rows = []
by = collections.defaultdict(lambda: [0, 0, 0, 0])
for u in units.values():
    sa, sb = u['sides'].get(SA), u['sides'].get(SB)
    if sa is None or sb is None or 'turns' not in sa or 'turns' not in sb:
        continue
    A = {(t['entity'], t['start']): t for t in sa['turns']}
    B = {(t['entity'], t['start']): t for t in sb['turns']}
    keys = sorted(set(A) & set(B), key=lambda k: k[1])
    split = next((k[1] for k in keys if A[k]['calls'] != B[k]['calls']), float('inf'))
    for k in keys:
        a, b = A[k], B[k]
        if a['bulb'] or a['ops'] is None or b['ops'] is None:
            continue
        faithful = k[1] <= split
        tag = ('équipe' if u['team'] else 'seul') + (' fidèle' if faithful else ' écarté')
        s = by[tag]
        s[0] += 1; s[1] += a['ops']; s[2] += b['ops']; s[3] += (a['cuts'] != b['cuts'])
        if faithful:
            hb = b.get('hook') or {}
            rows.append((b['ops'] - a['ops'], u['fight'], u['name'], a['round'], a['ops'], b['ops'], a['cuts'], b['cuts'], hb.get('chance'), hb.get('spared'), (b.get('chosen') or '')[15:120]))
for tag, (n, oa, ob, c) in sorted(by.items()):
    print(f'{tag:16s} tours {n:5d} ops {SA} {oa / max(n, 1) / 1e6:.3f} M {SB} {ob / max(n, 1) / 1e6:.3f} M ({(ob / max(oa, 1) - 1) * 100:+.1f} %), coupures changées {c}')
rows.sort(reverse=True)
print('plus fortes hausses (tours fidèles) :')
for r in rows[:15]:
    print(f'  {r[0] / 1e6:+.2f} M {r[1]} {r[2]} T{r[3]} {r[4] / 1e6:.2f} -> {r[5] / 1e6:.2f} coupures {r[6]}->{r[7]} P {r[8]} équipe {r[9]} | {r[10]}')
d = [r[0] for r in rows]
if d:
    print(f'écart médian {statistics.median(d) / 1e6:+.3f} M, moyen {statistics.mean(d) / 1e6:+.3f} M, tours plus chers {sum(x > 0 for x in d)}/{len(d)}')
