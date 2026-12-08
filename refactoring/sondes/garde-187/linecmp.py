"""Fiche 187 : écart par texte de ligne d'un fichier entre deux profils par ligne (deux dists). python3 -I linecmp.py <out.jsonl> <côté a> <dist-hl a>
<côté b> <dist-hl b> <fichier> [N]"""
import json, os, sys, collections
out, sa, da, sb, db, fname = sys.argv[1:7]
n = int(sys.argv[7]) if len(sys.argv) > 7 else 30


def load(side, dist):
    files = json.load(open(os.path.join(dist, 'files.json')))
    acc = collections.Counter()
    for line in open(out):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'lines' not in s:
            continue
        for k, v in s['lines'].items():
            acc[int(k)] += v
    res = collections.Counter()
    cache = {}
    for site, v in acc.items():
        fi, ln = divmod(site, 5000)
        rel = files[fi]
        if not rel.endswith(fname):
            continue
        if rel not in cache:
            cache[rel] = open(os.path.join(dist.replace('dist-hl', 'dist-h'), rel)).read().split('\n')
        text = cache[rel][ln - 1].strip() if ln - 1 < len(cache[rel]) else '?'
        res[text[:150]] += 0.6 * v / 1e6
    return res


a, b = load(sa, da), load(sb, db)
print(f'{fname} : A {sum(a.values()):.2f} M, B {sum(b.values()):.2f} M')
rows = sorted(set(a) | set(b), key=lambda k: -(b.get(k, 0) - a.get(k, 0)))
for k in rows[:n]:
    print(f'{b.get(k, 0) - a.get(k, 0):+7.2f}  A {a.get(k, 0):6.2f}  B {b.get(k, 0):6.2f}  {k}')
print('...')
for k in rows[-6:]:
    print(f'{b.get(k, 0) - a.get(k, 0):+7.2f}  A {a.get(k, 0):6.2f}  B {b.get(k, 0):6.2f}  {k}')
