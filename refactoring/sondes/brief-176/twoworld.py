"""Seuil létal du tour simulé 2 lu sur la vie moyenne ou sur deux mondes (il touche / il ne touche pas) : python3 twoworld.py rows.jsonl
Lignes de la fiche 176 (rows.jsonl : E exposition annoncée, loss = taux appris x E, G perte réelle de la phase adverse, Lend PV de fin de tour).
Événement jugé : PV réels après la phase adverse < s x E (le tour 2 rejouerait une exposition s fois celle du tour 1 ; s = 0,75, 1, 1,25).
Règles : 0,8 x E (avant 176), taux x E (176), deux mondes p x 1[Lend - r E < sE] + (1 - p) x 1[Lend < sE], r = G/E moyen quand il touche
(appris hors de la version jugée), p = min(1, taux / r). Score de Brier (plus bas = mieux), par version en validation croisée."""
import json, sys, math, collections
rows = [json.loads(l) for l in open(sys.argv[1])]
data = []
for r in rows:
    if r['E'] is None or r.get('Lend') is None or r.get('ended') or r['planCell'] != r.get('cellEnd') or r['causes'] or r['E'] < 100: continue
    g = r['G'] - min(r['oldPoison'], r['poisonTicks'])
    data.append(dict(v=r['version'], E=r['E'], rate=r['loss'] / r['E'], G=g, L=r['Lend'], died=r['died'], solo=r['solo'], test=r['test'], fold=r['fold']))
hit = [d for d in data if d['G'] > 0.5]
print(f"tours exposés >= 100 : {len(data)} ; il touche (perte > 0) : {len(hit)} ({100 * len(hit) / len(data):.1f} %) ; morts {sum(d['died'] for d in data)}")
print(f"  G/E quand il touche : moyenne {sum(d['G'] / d['E'] for d in hit) / len(hit):.3f}, médiane {sorted(d['G'] / d['E'] for d in hit)[len(hit) // 2]:.3f} ; "
      f"taux appris moyen {sum(d['rate'] for d in data) / len(data):.3f} ; ΣG/ΣE {sum(d['G'] for d in data) / sum(d['E'] for d in data):.3f}")
for ctx in (True, False):
    s = [d for d in data if d['solo'] == ctx]; h = [d for d in s if d['G'] > 0.5]
    print(f"  {'seul' if ctx else 'équipe'} : n {len(s)}, touche {100 * len(h) / len(s):.1f} %, G/E | touche {sum(d['G'] / d['E'] for d in h) / len(h):.3f}")
versions = sorted(set(d['v'] for d in data))
def rhit(sample):
    h = [d for d in sample if d['G'] > 0.5]; return sum(d['G'] for d in h) / sum(d['E'] for d in h)
for s in (0.75, 1.0, 1.25):
    br = collections.Counter(); n = 0; base = 0; cnt = collections.Counter()
    for v in versions:
        train = [d for d in data if d['v'] != v]; r = rhit(train)
        for d in [d for d in data if d['v'] == v]:
            ev = 1.0 if d['L'] - d['G'] < s * d['E'] else 0.0
            p = min(1.0, d['rate'] / r)
            preds = {'0,8 x E': float(d['L'] - 0.8 * d['E'] < s * d['E']), 'taux x E (176)': float(d['L'] - d['rate'] * d['E'] < s * d['E']),
                     'deux mondes': p * float(d['L'] - r * d['E'] < s * d['E']) + (1 - p) * float(d['L'] < s * d['E'])}
            for k, x in preds.items():
                br[k] += (x - ev) ** 2
                if x >= 0.5 and ev == 0: cnt[(k, 'faux létal')] += 1
                if x < 0.5 and ev == 1: cnt[(k, 'faux sûr')] += 1
            n += 1; base += ev
    print(f"s = {s} : {n} tours, événement {base:.0f} ({100 * base / n:.1f} %) ; Brier " + ", ".join(f"{k} {br[k] / n:.4f}" for k in br) +
          " ; " + ", ".join(f"{k[0]} {k[1]} {v}" for k, v in sorted(cnt.items())))

# Versions >= 20 (périmètre de la fiche 176) et bootstrap par combat de l'écart de Brier (deux mondes − taux x E), s = 1.
import random
random.seed(1)
sub = [d for d in data if d['v'] >= 20]
byf = collections.defaultdict(list)
for v in sorted(set(d['v'] for d in sub)):
    train = [d for d in data if d['v'] != v]; r = rhit(train)
    for d in [d for d in sub if d['v'] == v]:
        ev = 1.0 if d['L'] - d['G'] < d['E'] else 0.0
        p = min(1.0, d['rate'] / r)
        a = float(d['L'] - d['rate'] * d['E'] < d['E']); b = p * float(d['L'] - r * d['E'] < d['E']) + (1 - p) * float(d['L'] < d['E'])
        c = float(d['L'] - 0.8 * d['E'] < d['E'])
        byf[d['fold']].append(((a - ev) ** 2, (b - ev) ** 2, (c - ev) ** 2))
allv = [x for f in byf.values() for x in f]
print(f"v20+ : {len(allv)} tours, {len(byf)} combats ; Brier 0,8 x E {sum(x[2] for x in allv) / len(allv):.4f}, taux x E {sum(x[0] for x in allv) / len(allv):.4f}, deux mondes {sum(x[1] for x in allv) / len(allv):.4f}")
keys = list(byf); diffs = []
for _ in range(2000):
    s = [x for k in (random.choice(keys) for _ in keys) for x in byf[k]]
    diffs.append(sum(x[1] - x[0] for x in s) / len(s))
diffs.sort(); print(f"  écart deux mondes − taux x E : IC95 [{diffs[50]:+.4f} ; {diffs[1949]:+.4f}]")
