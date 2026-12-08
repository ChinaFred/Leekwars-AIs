"""Fiche 189 : règles de garde comparées en classifieur sur les parents d'une sortie de banc sans garde (diag189.py mode n) : pour chaque
parent i >= 1 d'un niveau (k >= 1), la règle prédit son coût à partir des parents déjà développés ; part = « go » si prédiction <= reste.
Issue : tient si le parent est complet (coût <= reste), coupé sinon. python3 -I pred189.py <sortie.jsonl> <côté>"""
import json, sys, collections, statistics
path, side = sys.argv[1], sys.argv[2]


def levels(ev):
    out = []
    cur = None
    for e in ev:
        if e[0] == 'p':
            if cur is None or cur[0] != e[1] or e[2] == 0:
                cur = (e[1], [])
                out.append(cur)
            cur[1].append({'pre': e, 'post': None, 'cut': None})
        elif e[0] == 'q':
            cur[1][-1]['post'] = e
        elif e[0] == 'c':
            if cur is not None and cur[0] == e[1] and cur[1] and cur[1][-1]['post'] is None:
                cur[1][-1]['cut'] = e
    return out


def units(z, how):
    cells, variants, alive = z[0], z[1], z[2]
    if how == 'cva':
        return max(1, cells * variants * alive)
    if how == 'cv':
        return max(1, cells * variants)
    if how == 'c':
        return max(1, cells)
    if how == 'c1va':
        return max(1, cells * (1 + variants * alive))
    raise ValueError(how)


RULES = {}
RULES['dearest'] = lambda done, z: max(c for c, _ in done)
RULES['mean'] = lambda done, z: statistics.mean(c for c, _ in done)
RULES['last'] = lambda done, z: done[-1][0]
for how in ('cva', 'cv', 'c', 'c1va'):
    RULES[f'min_j {how}'] = (lambda h: lambda done, z: min(c * max(1, units(z, h) / units(zj, h)) for c, zj in done))(how)
    RULES[f'max_j {how}'] = (lambda h: lambda done, z: max(c * max(1, units(z, h) / units(zj, h)) for c, zj in done))(how)
    RULES[f'rate {how}'] = (lambda h: lambda done, z: max(c / units(zj, h) for c, zj in done) * units(z, h))(how)

res = {name: collections.Counter() for name in RULES}
wasted = collections.Counter()
missed_ops = collections.Counter()
n = 0
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb'] or not t.get('g189'):
            continue
        for k, parents in levels(t['g189']):
            done = []
            for i, p in enumerate(parents):
                pre, post = p['pre'], p['post']
                if post is None and p['cut'] is None:
                    break
                z = post[6] if post is not None else (p['cut'][5] if len(p['cut']) > 5 else None)
                if i >= 1 and done and z is not None:
                    R = pre[4]
                    cost = post[3] if post is not None else float('inf')
                    fits = post is not None and cost <= R
                    n += 1
                    for name, rule in RULES.items():
                        go = rule(done, z) <= R
                        res[name][('go' if go else 'stop', 'tient' if fits else 'coupé')] += 1
                        if go and not fits:
                            wasted[name] += R
                        if not go and fits:
                            missed_ops[name] += cost
                if post is None:
                    break
                if post[6] is not None:
                    done.append((post[3], post[6]))
                elif post[3] < 1000:
                    pass
print(f'{n} décisions (parents i >= 1 complets avec zone lue)')
print(f'{"règle":16s} go/tient go/coupé stop/tient stop/coupé  ops perdues (go coupé) M  ops des parents manqués M')
for name in RULES:
    r = res[name]
    print(f'{name:16s} {r[("go", "tient")]:7d} {r[("go", "coupé")]:9d} {r[("stop", "tient")]:10d} {r[("stop", "coupé")]:10d}  {wasted[name] / 1e6:10.1f}  {missed_ops[name] / 1e6:10.1f}')
