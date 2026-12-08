"""Fiche 187 : lecture du diagnostic de killOdds (diagk.py, run187.mjs K187=1). Par catégorie (mémoire, nouveau, ignoré) et appelant : appels
et ops ; appels nouveaux : jet maximal tueur, P ; coupes de bornes candidates (seuil 0,5, borne ρ sur la moyenne) : appels coupés, ops
évitées, chances perdues, violations (borne < jet maximal exact). python3 -I kana.py <sortie.jsonl> <côté>"""
import json, sys, collections

path, side = sys.argv[1:3]
cats = collections.Counter()
catops = collections.Counter()
total = 0
rows = []
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb'] or t['ops'] is None:
            continue
        total += t['ops']
        k = t.get('k187')
        if k is None:
            continue
        for c, (n, ops) in k['cats'].items():
            cats[c] += n
            catops[c] += ops
        rows.extend(k['rows'])
print(f'ops totales (tours de poireau) {total / 1e6:.1f} M')
for c in sorted(cats, key=lambda c: -catops[c]):
    print(f'  {c:40s} appels {cats[c]:9d}  ops {catops[c] / 1e6:8.2f} M ({100 * catops[c] / total:.2f} %)  {catops[c] / max(1, cats[c]):.0f}/appel')
# rows: ratio, kills, p, bound, max, life, special, cost, force, gain, rho, n, a, rel, caller
print(f'appels nouveaux {len(rows)} ; jet maximal tueur {sum(r[1] for r in rows)} ; ops {sum(r[7] for r in rows) / 1e6:.2f} M')
spec = collections.Counter(r[6] for r in rows)
print('  items spéciaux des combos', spec.most_common(10))
def report(name, cut):
    c = [r for r in rows if cut(r)]
    lost = [r for r in c if r[1]]
    print(f'  {name:34s} coupés {len(c):8d} ({100 * len(c) / max(1, len(rows)):.1f} %), ops évitées {sum(r[7] for r in c) / 1e6:7.2f} M,'
          f' jet max tueur {len(lost)}, somme P perdue {sum(r[2] for r in lost):.2f}, P max {max([r[2] for r in lost], default=0):.3f}')
report('seuil 0,5', lambda r: r[0] < 0.5)
report('max < PV (exact)', lambda r: not r[1])
report('borne ρ (tous)', lambda r: r[3] < r[5])
report('borne ρ, sans P/S', lambda r: r[3] < r[5] and 'P' not in r[6] and 'S' not in r[6])
viol = [r for r in rows if r[3] < r[4] and 'P' not in r[6] and 'S' not in r[6]]
print(f'  violations borne ρ < jet max (sans P/S) : {len(viol)}', viol[:5])
viol2 = [r for r in rows if r[3] < r[4]]
print(f'  violations borne ρ < jet max (tous) : {len(viol2)}', viol2[:5])
neg = [r for r in rows if r[8] < 0]
print(f'  force négative : {len(neg)}')
callers = collections.Counter(r[14] for r in rows)
print('  appelants (nouveaux)', callers.most_common(8))
