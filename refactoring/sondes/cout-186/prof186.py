"""Fiche 186 : copie un build instrumenté (dist-hi) et emballe des fonctions de premier niveau pour mesurer leurs ops modélisées inclusives
(globalThis.__prof, posé par run186.mjs ; appels imbriqués de la même fonction comptés une fois). python3 -I prof186.py <dist-hi> <copie>
Un nom suivi de * : la fonction rendue est aussi emballée (nom + '()'), et '(killed)' si le 5e argument vaut true."""
import os, re, shutil, sys

src, dst = sys.argv[1], sys.argv[2]
TARGETS = {
    'Classes/Plannification/BeamKill.js': ['sureKill', 'killOdds', 'followSureKill', 'followKillOdds', 'oddsOf', 'rollOf', 'finishedOf', 'forceOf', 'aimedOf', 'killMemoOf'],
    'Classes/Plannification/BeamStep.js': ['stepReaderOf*', 'friendlyOf', 'zoneOf', 'hurtOf'],
    'Classes/Plannification/BeamTeam.js': ['sparedOf'],
    'Classes/Plannification/BeamExpand.js': ['expandTurn'],
    'Classes/Plannification/BeamExpandReads.js': ['expandBasis', 'expandReaders'],
    'Classes/Plannification/BeamRefine.js': ['refineGroups', 'bestSupport', 'bestSummon', 'bestRetreat', 'retain'],
    'Classes/Plannification/BeamNext.js': ['nextState'],
    'Classes/Plannification/BeamFollow.js': ['followReaders'],
    'Classes/Plannification/BeamFacts.js': ['withoutFallen', 'withFreed', 'shieldedExposure', 'stateDanger', 'factsOf', 'freedGain', 'targetOf', 'agilityOf', 'countsOf', 'blowOf'],
    'Classes/Plannification/BeamGuard.js': ['guardReadOf', 'guardValueOf'],
    'Classes/Plannification/BookBeam.js': ['runBeam', 'childOf'],
}
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(src, dst)
for rel, names in TARGETS.items():
    p = os.path.join(dst, rel)
    if not os.path.exists(p):
        print("fichier absent", rel)
        continue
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
        mode = '1' if wrapret else '0'
        tail.append('%sfunction %s(...a) { return globalThis.__prof("%s", %s__p, this, a, %s); }' % ('export ' if exported else '', name, name, name, mode))
    open(p, 'w').write(text + '\n' + '\n'.join(tail) + '\n')
print('profil posé', dst)
