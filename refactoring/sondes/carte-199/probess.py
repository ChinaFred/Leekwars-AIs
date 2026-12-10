"""Fiche 199 : sondes dans splashSignature (copie profilée) : ss:loop = ops du parcours des cases visées (après les majorants), appels,
et (3e nombre) parcours qui trouvent un niveau. python3 -I probess.py <dist-hip>"""
import os, sys
p = os.path.join(sys.argv[1], 'Classes', 'Context', 'ThreatOutcome.js')
lines = open(p).read().split('\n')
a = next(i for i, l in enumerate(lines) if 'const { items, infos, splash, weights, hits } = ' in l)
b = next(i for i in range(a, len(lines)) if lines[i].strip() == 'return (__J.n += 1, extra);')
lines[b] = "    { const e = (globalThis.__P['ss:loop'] ??= [0, 0, 0]); e[0] += globalThis.__meter.total() - __t0; e[1]++; if (extra > 0) e[2]++ }\n" + lines[b]
lines[a] = "    const __t0 = globalThis.__meter.total();\n" + lines[a]
open(p, 'w').write('\n'.join(lines))
print('sondes posées', p)
