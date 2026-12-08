"""Copie un build et pose le crochet `__chosen119` après la ligne `[Book] chosen` de BookPlanner.js : python3 hook.py <dist> <copie>"""
import shutil, sys, os
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(src, dst)
p = os.path.join(dst, 'Classes', 'Plannification', 'BookPlanner.js')
lines = open(p).read().split('\n')
at = [i for i, l in enumerate(lines) if '[Book] chosen' in l]
assert len(at) == 1, at
lines.insert(at[0] + 1, '        globalThis.__chosen119?.(first);')
open(p, 'w').write('\n'.join(lines))
print('crochet posé', p, at[0] + 2)
