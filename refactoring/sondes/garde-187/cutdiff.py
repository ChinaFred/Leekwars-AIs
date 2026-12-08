"""Fiche 187 : tours de poireau dont le nombre de lignes COUPURE/SEARCH CUT diffère entre deux côtés ; motifs des lignes en plus et en moins.
python3 -I cutdiff.py <a.jsonl> <côté a> <b.jsonl> <côté b> [exemples]"""
import json, re, sys, collections
pa, sa, pb, sb = sys.argv[1:5]
show = int(sys.argv[5]) if len(sys.argv) > 5 else 0


def load(path, side):
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for i, t in enumerate(s['turns']):
            if t['bulb']:
                continue
            lines = [l for l in (t.get('search') or []) if re.search('COUPURE|SEARCH CUT', l)]
            d[(u['fight'], u['leek'], i)] = (t.get('cuts') or 0, lines, t['ops'], t['round'])
    return d


A = load(pa, sa)
B = load(pb, sb)
common = set(A) & set(B)
more = collections.Counter()
less = collections.Counter()
n_more = n_less = 0
ex = []


def norm(l):
    l = re.sub(r'\d[\d ,.]*', '#', l)
    return l[:110]


for k in sorted(common):
    ca, la, oa, ra = A[k]
    cb, lb, ob, rb = B[k]
    if ca == cb:
        continue
    if cb > ca:
        n_more += 1
    else:
        n_less += 1
    sa_ = collections.Counter(norm(l) for l in la)
    sb_ = collections.Counter(norm(l) for l in lb)
    for m, n in (sb_ - sa_).items():
        more[m] += n
    for m, n in (sa_ - sb_).items():
        less[m] += n
    if len(ex) < show:
        ex.append((k, ra, ca, cb, oa, ob))
print(f'tours communs {len(common)} ; plus de lignes chez B {n_more} ; moins {n_less}')
print('lignes en plus chez B :')
for m, n in more.most_common(10):
    print(f'  {n:4d}  {m}')
print('lignes en moins chez B :')
for m, n in less.most_common(10):
    print(f'  {n:4d}  {m}')
for e in ex:
    print(e)
