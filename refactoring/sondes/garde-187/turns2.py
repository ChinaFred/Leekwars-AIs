"""Tours de poireau de combats choisis, deux côtés : ops, COUPURE, choix, lignes de recherche.
python3 -I turns2.py <a.jsonl> <côté a> <b.jsonl> <côté b> <combats,...> [tours max] [tours détaillés]"""
import json, sys
pa, sa, pb, sb, fights = sys.argv[1:6]
maxr = int(sys.argv[6]) if len(sys.argv) > 6 else 99
detail = set(int(x) for x in sys.argv[7].split(',')) if len(sys.argv) > 7 else set()
F = set(fights.split(','))

def load(p, side):
    out = {}
    for l in open(p):
        u = json.loads(l)
        if u['fight'] not in F:
            continue
        s = u['sides'][side]
        for t in s.get('turns', []):
            if t['bulb']:
                continue
            out[(u['fight'], u['name'], t['round'])] = t
    return out

A = load(pa, sa)
B = load(pb, sb)
for k in sorted(A):
    if k[2] > maxr:
        continue
    a = A[k]
    b = B.get(k)
    print(k, a['ops'], b and b['ops'], a['cuts'], b and b['cuts'], (a['chosen'] or '')[15:100], '|', (b['chosen'] or '')[15:100] if b else '')
    if k[2] in detail:
        for l in a['search']:
            if 'profile' in l or 'Book] ops' in l:
                print('   A', l[:400])
        for l in (b['search'] if b else []):
            if 'profile' in l or 'Book] ops' in l:
                print('   B', l[:400])
