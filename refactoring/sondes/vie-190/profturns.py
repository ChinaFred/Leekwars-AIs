"""Fiche 190 : par tour de poireau (mêmes appels jusque-là), ops des deux builds et appels de stepReaderOf/sureKill : un tour aux mêmes appels de
fonctions a la même recherche, son écart est le surcoût pur. python3 -I profturns.py <a.json> <b.json>"""
import json, sys
A = json.load(open(sys.argv[1]))['turns']
B = json.load(open(sys.argv[2]))['turns']
same = [0, 0, 0]
for a, b in zip(A, B):
    if a['calls'] != b['calls']:
        break
    if a['bulb']:
        continue
    pa, pb = a.get('prof', {}), b.get('prof', {})
    calls = lambda p: tuple(p.get(n, [0, 0])[1] for n in ('stepReaderOf', 'stepReaderOf()', 'sureKill', 'nextState', 'expandTurn'))
    eq = calls(pa) == calls(pb)
    if eq:
        same[0] += 1; same[1] += a['ops']; same[2] += b['ops']
    diff = {n: pb.get(n, [0])[0] - pa.get(n, [0])[0] for n in set(pa) | set(pb)}
    top = ', '.join(f'{n} {d / 1e3:+.1f}k' for n, d in sorted(diff.items(), key=lambda kv: -abs(kv[1]))[:5])
    print(f"T{a['round']:3d} {'même recherche' if eq else 'recherche autre'} {a['ops'] / 1e6:6.2f} -> {b['ops'] / 1e6:6.2f} M ({100 * (b['ops'] / a['ops'] - 1):+.2f} %) | {top}")
if same[0]:
    print(f'même recherche : {same[0]} tours, {same[1] / 1e6:.2f} -> {same[2] / 1e6:.2f} M ({100 * (same[2] / same[1] - 1):+.3f} %)')
