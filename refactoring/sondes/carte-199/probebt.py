"""Fiche 199 : sondes dans bestThreat d'une copie profilée (dist-hip) : ops du rangement par distance (bt:bucket, distanceInfo compris) et du
parcours des paires (bt:scan, plans compris). python3 -I probebt.py <dist-hip>"""
import os, sys
p = os.path.join(sys.argv[1], 'Classes', 'Context', 'ThreatOutcome.js')
lines = open(p).read().split('\n')
def find(pred, start=0):
    for i in range(start, len(lines)):
        if pred(lines[i]): return i
    raise SystemExit('absent')
a = find(lambda l: '(__J.n += 1, distances).length = (__J.n += 1, 0));' in l)
b = find(lambda l: l.strip().startswith('let best = ') and 'EMPTY_PLAN' in l, a)
c = find(lambda l: l.strip().startswith('scan: for (const distance of'), b)
d = find(lambda l: l.strip().startswith('for (const distance of (__J.n += 1, distances)) {'), c + 1)
P = "const __P = globalThis.__P, __m = globalThis.__meter;"
lines[d] = "    { const e = (globalThis.__P['bt:scan'] ??= [0, 0, 0]); e[0] += globalThis.__meter.total() - __t1; e[1]++ }\n" + lines[d]
lines[c] = "    const __t1 = globalThis.__meter.total();\n" + lines[c]
lines[b] = "    { const e = (globalThis.__P['bt:bucket'] ??= [0, 0, 0]); e[0] += globalThis.__meter.total() - __t0; e[1]++ }\n" + lines[b]
lines[a] = "    const __t0 = globalThis.__meter.total();\n" + lines[a]
open(p, 'w').write('\n'.join(lines))
print('sondes posées', p)
