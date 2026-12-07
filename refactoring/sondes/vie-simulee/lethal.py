"""Fiche 176 : perte reçue selon x = exposition / PV de fin de tour (régime létal), versions >= 20, E >= 100."""
import json, sys, collections
rows = [json.loads(l) for l in open(sys.argv[1])]
B = [(0, 0.5), (0.5, 0.8), (0.8, 1.0), (1.0, 1.5), (1.5, 99)]
acc = collections.defaultdict(list)
for r in rows:
    if r['E'] is None or r.get('Lend') is None or r.get('ended') or r['planCell'] != r.get('cellEnd') or r['causes']: continue
    if r['version'] < 20 or r['E'] < 100 or r['Lend'] <= 0: continue
    capped = abs(r['loss'] - r['Lend']) <= 2 and r['loss'] < r['E']
    rate = r['loss'] / r['E'] if not capped else None
    x = r['E'] / r['Lend']
    old = min(r['oldPoison'], r['poisonTicks'])
    for lo, hi in B:
        if lo <= x < hi: acc[(lo, hi)].append(dict(died=r['died'], G=r['G'] - old, E=r['E'], rate=rate, Lend=r['Lend'], capped=capped))
for b in B:
    s = acc[b]
    if not s: continue
    surv = [d for d in s if not d['died'] and d['rate'] is not None]
    n = len(s); deaths = sum(d['died'] for d in s)
    bias_new = sum(d['rate'] * d['E'] - d['G'] for d in surv) / max(1, len(surv))
    bias_old = sum(0.8 * d['E'] - d['G'] for d in surv) / max(1, len(surv))
    life_new = sum(d['Lend'] - d['rate'] * d['E'] for d in surv) / max(1, len(surv))
    life_real = sum(d['Lend'] - d['G'] for d in surv) / max(1, len(surv))
    life_old = sum(d['Lend'] - 0.8 * d['E'] for d in surv) / max(1, len(surv))
    print(f"x {b[0]}-{b[1]}: n {n}, morts {deaths} ({deaths / n:.2f}), plafonnés {sum(d['capped'] for d in s)}, survivants mesurables {len(surv)} ; "
          f"surestimation de la perte (prédite - reçue) : 0,8 {bias_old:+.1f}, taux {bias_new:+.1f} ; PV suivants moyens réels {life_real:.0f}, taux {life_new:.0f}, 0,8 {life_old:.0f}")
