"""Tours validés changés du banc 176, par poireau et selon la fidélité de la mémoire (avant / après divergence) : python3 split.py <sortie.jsonl>"""
import json, re, sys, collections
STEP = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) (?:allies [-\d.]+ \([-\d.]+\) )?danger ([\d.e+-]+) s (-?[\d.]+)')
def dmg(line):
    m = STEP.search(line or ''); return 0.0 if m is None else float(m.group(4))
agg = collections.defaultdict(lambda: [0, 0, 0, 0.0])
for line in open(sys.argv[1]):
    d = json.loads(line)
    if d['kind'] != 'unit': continue
    for r in d.get('rows', []):
        if r.get('valid') is False or not (r['keyChanged'] or r['actionsChanged']): continue
        x = dmg((r['b'] or {}).get('chosen')) - dmg((r['a'] or {}).get('chosen'))
        k = (d['leek'], 'fidèle' if r['faithful'] else 'après divergence')
        a = agg[k]; a[0] += 1; a[1] += x > 0.05; a[2] += x < -0.05; a[3] += x
for k, (n, p, m, s) in sorted(agg.items()): print(f'{k[0]:13} {k[1]:17} tours {n:2}  plus {p:2}  moins {m:2}  dégâts {s:+8.1f}')
tot = [sum(v[i] for v in agg.values()) for i in range(4)]
print('total', tot)
for f in ('fidèle', 'après divergence'):
    t = [sum(v[i] for k, v in agg.items() if k[1] == f) for i in range(4)]; print(f, t)
