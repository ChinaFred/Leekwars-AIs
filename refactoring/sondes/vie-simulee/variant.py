"""Fiche 176 : règle actuelle, taux appris et variante du stratège min(1, 0,8 x taux / 0,503) sur les mêmes tours (v20 et après, E >= 100,
survivants, plafonnés écartés). Biais = vie prévue - vie réelle (perte reçue - perte prévue). python3 variant.py rows.jsonl"""
import json, sys, math, collections
rows = [json.loads(l) for l in open(sys.argv[1])]
data = []
for r in rows:
    if r['E'] is None or r.get('Lend') is None or r.get('ended') or r['planCell'] != r.get('cellEnd') or r['causes']: continue
    if r['version'] < 20 or r['E'] < 100 or r['died']: continue
    if abs(r['loss'] - r['Lend']) <= 2 and r['loss'] < r['E']: continue
    rate = r['loss'] / r['E']
    g = r['G'] - min(r['oldPoison'], r['poisonTicks'])
    data.append((r, rate, g))
FORMS = {'0,8 x E': lambda r, t: 0.8 * r['E'], 'taux x E': lambda r, t: t * r['E'], 'min(1, 0,8 x taux / 0,503) x E': lambda r, t: min(1, 0.8 * t / 0.503) * r['E']}
groups = collections.defaultdict(list)
for r, t, g in data:
    groups['tous'].append((r, t, g)); groups['seul' if r['solo'] else 'équipe'].append((r, t, g))
for name, sel in groups.items():
    print(f'{name} (n {len(sel)})')
    for form, f in FORMS.items():
        errs = [g - f(r, t) for r, t, g in sel]
        print(f'   {form:34} biais {sum(errs) / len(errs):+7.1f}  RMSE {math.sqrt(sum(e * e for e in errs) / len(errs)):6.1f}')
