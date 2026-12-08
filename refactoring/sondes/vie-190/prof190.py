"""Fiche 190 : comme prof186.py (fiche 186), cibles du coût de la chance de vie. Copie un build instrumenté (dist-hi) et emballe des fonctions de
premier niveau pour mesurer leurs ops modélisées inclusives (globalThis.__prof, posé par run186.mjs). python3 -I prof190.py <dist-hi> <copie>"""
import os, re, shutil, sys

src, dst = sys.argv[1], sys.argv[2]
TARGETS = {
    'Classes/Plannification/BeamKill.js': ['stepOddsOf', 'livingOf', 'missedWeight', 'sureKill', 'killOdds'],
    'Classes/Plannification/BeamStep.js': ['stepReaderOf*', 'zoneOf', 'weightsOf'],
    'Classes/Plannification/BeamTeam.js': ['sparedOf'],
    'Classes/Plannification/BeamExpand.js': ['expandTurn'],
    'Classes/Plannification/BeamExpandReads.js': ['expandBasis', 'expandReaders'],
    'Classes/Plannification/BeamNext.js': ['nextState', 'alivesAfter', 'beyondDamage'],
    'Classes/Plannification/BeamSummon.js': ['bulbsRound', 'bulbValue'],
    'Classes/Plannification/BeamFollow.js': ['followReaders'],
    'Classes/Plannification/BookBeam.js': ['runBeam'],
}
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(src, dst)
for rel, names in TARGETS.items():
    p = os.path.join(dst, rel)
    text = open(p).read()
    tail = []
    for raw in names:
        wrapret = raw.endswith('*')
        name = raw.rstrip('*')
        m = re.search(r'^(export )?function %s\(' % re.escape(name), text, re.M)
        if m is None:
            print('absent', rel, name)
            continue
        exported = m.group(1) is not None
        text = text[:m.start()] + 'function %s__p(' % name + text[m.end():]
        tail.append('%sfunction %s(...a) { return globalThis.__prof("%s", %s__p, this, a, %s); }' % ('export ' if exported else '', name, name, name,
                                                                                                    '1' if wrapret else '0'))
    open(p, 'w').write(text + '\n' + '\n'.join(tail) + '\n')
print('profil posé', dst)
