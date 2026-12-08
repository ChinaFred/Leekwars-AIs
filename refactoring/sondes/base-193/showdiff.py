"""Fiche 193 : tours où deux sorties de banc jouent autrement (appels différents), avec choix, crochet, ops et coupures de chaque côté.
python3 -I showdiff.py <a.jsonl>:<côté> <b.jsonl>:<côté>"""
import json, sys
(pa, sa), (pb, sb) = [a.split(':') for a in sys.argv[1:3]]


def load(path, side):
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            d[(u['fight'], u['name'], t['entity'], t['start'])] = (u['version'], t)
    return d


A, B = load(pa, sa), load(pb, sb)
for k in sorted(set(A) & set(B)):
    (v, a), (_, b) = A[k], B[k]
    if a['calls'] == b['calls']:
        continue
    print(f"v{v} {k[0]}:T{a['round']} {k[1]} #{k[2]}{' bulbe' if a['bulb'] else ''}")
    for label, t in ((sa, a), (sb, b)):
        h = t.get('hook') or {}
        print(f"   {label:6s} ops {t['ops']} cuts {t['cuts']} | {(t.get('chosen') or '-')[15:170]}")
        print(f"          {' '.join(t['calls'][:10])} | hook t={h.get('target')} kills={h.get('kills')} P={h.get('chance')} score={h.get('score')}")
        for line in t.get('search') or []:
            if 'ops:' in line or 'profile' in line:
                print('          ', line[:230])
