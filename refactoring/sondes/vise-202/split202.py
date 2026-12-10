"""Fiche 202 (hors dépôt) : ops d'un poireau, tours de même profondeur séparés selon que les appels changent, et unités de travail / tables.
python3 -I split202.py <a.jsonl>:<côté> <b.jsonl>:<côté> <poireau>"""
import json, re, sys
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in sys.argv[1:3])
leek = sys.argv[3]


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        if u['name'] != leek:
            continue
        s = u['sides'].get(side)
        if s is None:
            continue
        for t in s.get('turns', []):
            if t['bulb']:
                continue
            depth, work, tables, plans = 0, 0, 0, 0
            for l in t['search']:
                m = re.search(r'depth (\d+), (\d+) plans, (\d+) work units, (\d+) tables', l)
                if m and l.startswith('[Book] profile'):
                    depth, plans, work, tables = (int(x) for x in m.groups())
            out[(u['fight'], t['round'])] = dict(ops=t['ops'] or 0, depth=depth, work=work, tables=tables, calls=t['calls'], cuts=t['cuts'] or 0)
    return out


A, B = load(pa, sa), load(pb, sb)
common = sorted(set(A) & set(B))
for name, keys in (('même profondeur, mêmes appels', [k for k in common if A[k]['depth'] == B[k]['depth'] and A[k]['calls'] == B[k]['calls']]),
                   ('même profondeur, appels changés', [k for k in common if A[k]['depth'] == B[k]['depth'] and A[k]['calls'] != B[k]['calls']]),
                   ('profondeur changée', [k for k in common if A[k]['depth'] != B[k]['depth']])):
    if not keys:
        continue
    s = lambda X, f: sum(X[k][f] for k in keys)
    same_ops = sum(1 for k in keys if A[k]['ops'] == B[k]['ops'])
    print(f'{name} ({len(keys)} tours, {same_ops} aux ops égales) : ops {s(A, "ops") / len(keys) / 1e6:.3f} M -> {s(B, "ops") / len(keys) / 1e6:.3f} M '
          f'({100 * s(B, "ops") / max(1, s(A, "ops")) - 100:+.2f} %) ; travail {s(A, "work")} -> {s(B, "work")} ({100 * s(B, "work") / max(1, s(A, "work")) - 100:+.2f} %) ; '
          f'tables {s(A, "tables")} -> {s(B, "tables")} ; coupures {s(A, "cuts")} -> {s(B, "cuts")}')
