"""Fiche 186 : pose, après instrumentation (sans coût modélisé), globalThis.__d186?.(rapport dégâts moyens / PV, odds) après chaque lecture
de la chance de tuer de readOf (BeamExpandReads.js) et de stepReaderOf (BeamStep.js, cible sans suite). python3 -I diag186.py <dist-hi>"""
import os, sys
P = os.path.join(sys.argv[1], 'Classes', 'Plannification')

def patch(name, marker, line):
    p = os.path.join(P, name)
    lines = open(p).read().split('\n')
    at = [i for i, l in enumerate(lines) if l.lstrip().startswith(marker)]
    assert len(at) == 1, (name, at)
    lines.insert(at[0] + 1, line)
    open(p, 'w').write('\n'.join(lines))

patch('BeamExpandReads.js', 'const odds = ', '        if (!(sure || ending)) globalThis.__d186?.(blow.before / target.life, odds, "read");')
patch('BeamStep.js', 'const odds = ', '    if (!(won || ending || blow === null || killed) && follow === undefined && !sure) globalThis.__d186?.(blow.before / p.target.life, odds, "step");')
print('diag posé', P)
