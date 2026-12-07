"""Coût modélisé avant / après par tour (sorties `ops.mjs --turns`) : python3 ops.py ops-before.txt ops-after.txt"""
import re, sys, statistics
LINE = re.compile(r'^  (\d+):(\d+) (\S+) : modèle ([\d\u202f\u00a0 ]+)(?:,| —|$)(.*)$')
def read(path):
    out = {}
    for line in open(path):
        m = LINE.match(line.rstrip('\n'))
        if m is None: continue
        value = int(re.sub(r'[^\d]', '', m.group(4)))
        out[(m.group(1), int(m.group(2)), m.group(3))] = (value, 'non validé' not in m.group(5))
    return out
a, b = read(sys.argv[1]), read(sys.argv[2])
keys = sorted(set(a) & set(b))
both = [k for k in keys if a[k][1] and b[k][1]]
for label, sel in (('tous les tours rejoués', keys), ('tours validés des deux côtés', both)):
    if not sel: continue
    ratios = [b[k][0] / a[k][0] for k in sel if a[k][0] > 0]
    sa = sum(a[k][0] for k in sel); sb = sum(b[k][0] for k in sel)
    print(f'{label} : {len(sel)} tours ; somme {sa:,} -> {sb:,} ({100 * (sb / sa - 1):+.2f} %) ; rapport médian {statistics.median(ratios):.4f}'
          f' (min {min(ratios):.3f}, max {max(ratios):.3f}) ; médiane {statistics.median(a[k][0] for k in sel):,.0f} -> {statistics.median(b[k][0] for k in sel):,.0f}')
