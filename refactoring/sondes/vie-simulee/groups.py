"""Fiche 176 : biais et erreur par groupe (version, classé/test, seul/équipe), vie prévue avec soins réels - vie réelle, survivants,
exposition >= 100 : règle actuelle (0,8 x E) et perte attendue du score (taux x E). python3 groups.py rows.jsonl"""
import json, sys, math, statistics as st, collections
groups = collections.defaultdict(list)
for l in open(sys.argv[1]):
    r = json.loads(l)
    if r['E'] is None or r.get('Lend') is None or r.get('ended') or r['died'] or r['planCell'] != r.get('cellEnd') or r['causes']: continue
    if r['E'] < 100 or (abs(r['loss'] - r['Lend']) <= 2 and r['loss'] < r['E']): continue
    g = r['G'] - min(r['oldPoison'], r['poisonTicks'])
    rate = r['loss'] / r['E']
    v = r['version']
    key = (v if v >= 15 else 'v1-14', 'test' if r['test'] else 'classé', 'seul' if r['solo'] else 'équipe')
    groups[key].append((g - 0.8 * r['E'], g - rate * r['E'], r['fold'], r['name']))
def line(title, rows):
    a = [x[0] for x in rows]; b = [x[1] for x in rows]
    folds = len(set(x[2] for x in rows))
    return (f"{title:34} {folds:3d} {len(rows):4d} | {st.mean(a):+6.0f} {st.median(a):+6.0f} {math.sqrt(st.mean(x*x for x in a)):5.0f} {sum(x<0 for x in a):4d}"
            f" | {st.mean(b):+6.0f} {st.median(b):+6.0f} {math.sqrt(st.mean(x*x for x in b)):5.0f} {sum(x<0 for x in b):4d}")
print(f"{'groupe':34} {'cbt':>3} {'n':>4} | 0,8 x E : biais méd. RMSE bas | taux x E : biais méd. RMSE bas")
for k in sorted(groups, key=str): print(line(str(k), groups[k]))
for name in ('Kassbi', 'GrosPoivreau', 'Poireautecteur', 'AIcoleek', 'PsyKeDiLeek'):
    for solo in ('seul', 'équipe'):
        rows = [x for k, v in groups.items() if k[0] != 'v1-14' and k[2] == solo for x in v if x[3] == name]
        if rows: print(line(f"v15+ {name} {solo}", rows))
