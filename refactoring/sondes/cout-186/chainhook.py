"""Pose, après instrumentation, l'appel globalThis.__chain186?.(node, catalog.book.items) après le crochet __chosen119 de BookPlanner.js."""
import os, sys
p = os.path.join(sys.argv[1], 'Classes', 'Plannification', 'BookPlanner.js')
lines = open(p).read().split('\n')
at = [i for i, l in enumerate(lines) if '__chosen119' in l]
assert len(at) == 1, at
lines.insert(at[0] + 1, '        globalThis.__chain186?.(node, catalog.book.items);')
open(p, 'w').write('\n'.join(lines))
print('crochet de chaîne posé', p)
