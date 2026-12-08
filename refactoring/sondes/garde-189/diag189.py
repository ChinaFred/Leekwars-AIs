"""Fiche 189 : crochets de mesure de la garde par parent, posés APRÈS instrumentation (sans coût modélisé : __J.n sauvé et remis).
python3 -I diag189.py <dist-hi> <mode>   mode : g (garde telle quelle) ou n (garde mesurée mais jamais appliquée)."""
import os, sys
root, mode = sys.argv[1], sys.argv[2]
p = os.path.join(root, 'Classes', 'Plannification', 'BookBeam.js')
src = open(p).read()
lines = src.split('\n')


def find(pred, start=0):
    for i in range(start, len(lines)):
        if pred(lines[i]):
            return i
    raise SystemExit('ancre absente')


# 1. Début de chaque parent : niveau, parents complets, plus cher, reste, ops.
i = find(lambda l: l.strip() == 'for (const node of (__J.n += 1, beam)) {')
g = find(lambda l: 'remainingOps()) < (__J.n += 1, dearest)' in l, i)
assert g - i <= 3, (i, g)
lines.insert(i + 1, '                { const __s = __J.n; globalThis.__g189?.pre(k, complete, dearest, env.budget.remainingOps(), env.budget.ops(), node); __J.n = __s; }')
g += 1
# 2. Garde : en mode n, elle est notée mais n'arrête pas le niveau.
assert 'stopped = (__J.n += 1, true)' in lines[g + 1] and lines[g + 3].strip() == 'break;', lines[g + 1:g + 4]
if mode == 'n':
    lines[g + 1] = '                    { const __s = __J.n; globalThis.__g189?.would(k, complete); __J.n = __s; }'
    lines[g + 2] = ''
    lines[g + 3] = ''
else:
    lines.insert(g + 1, '                    { const __s = __J.n; globalThis.__g189?.would(k, complete); __J.n = __s; }')
# 3. Fin de chaque parent : son coût, ses étapes lues.
j = find(lambda l: l.strip() == '(__J.n += 3, complete++);', g)
lines.insert(j + 1, '                { const __s = __J.n; globalThis.__g189?.post(k, complete, env.budget.ops() - before, sink.length, next.length); __J.n = __s; }')
# 4. Coupure du budget pendant un niveau.
c = find(lambda l: 'cut = (__J.n += 1, (__J.n += 1, error).message)' in l, j)
lines.insert(c + 1, '            { const __s = __J.n; globalThis.__g189?.cut(k, complete, env.budget.ops(), cut); __J.n = __s; }')
open(p, 'w').write('\n'.join(lines))
# 5. Zone, variantes et ennemis vivants du tour simulé (expandBasis).
q = os.path.join(root, 'Classes', 'Plannification', 'BeamExpandReads.js')
ql = open(q).read().split('\n')
a = next(n for n, l in enumerate(ql) if 'const alive = ' in l and 'state).enemies' in l and 'filter' in l)
ql.insert(a + 1, '    globalThis.__z189?.(zone.cells.length, variants.length, alive.length, k);')
open(q, 'w').write('\n'.join(ql))
print('crochets 189 posés', mode, p)
