"""Fiche 204 (hors dépôt) : copie d'un dist/ où chaque candidat noté sans étape (`expandTurn`, tir ordinaire et suite) est aussi construit par
`stepOf` ; `globalThis.__chk204(fast, built, état)` reçoit les deux scores. python3 -I chkfast.py <dist> <copie>"""
import os, shutil, sys
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(src, dst)
p = os.path.join(dst, 'Classes', 'Plannification', 'BeamExpand.js')
lines = open(p).read().split('\n')
main = [i for i, l in enumerate(lines) if l.strip() == 'if (played && !atLethal && read.damage > fleeing.lost)']
follow = [i for i, l in enumerate(lines) if l.strip() == 'if (played && !atLethal && followRead.damage > fleeing.lost)']
assert len(main) == 1 and len(follow) == 1, (main, follow)
# Suite d'abord (plus bas), pour garder les indices.
lines.insert(follow[0], '                        globalThis.__chk204?.(score, () => stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), viewOf(cell, danger, nearest, progress), followGroup.name), state, k, "follow");')
lines.insert(main[0], '                        globalThis.__chk204?.(score, () => stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), viewOf(cell, danger, nearest, progress), group.name), state, k, "main");')
open(p, 'w').write('\n'.join(lines))
print('contrôle posé', p)
