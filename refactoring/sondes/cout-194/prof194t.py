"""Fiche 194 (carte de danger à 5 ennemis : sous-fonctions de prepareOptions), copie de prof194.py. Fiche 186 : copie un build instrumenté (dist-hi) et emballe des fonctions de premier niveau pour mesurer leurs ops modélisées inclusives
(globalThis.__prof, posé par run186.mjs ; appels imbriqués de la même fonction comptés une fois). python3 -I prof186.py <dist-hi> <copie>
Un nom suivi de * : la fonction rendue est aussi emballée (nom + '()'), et '(killed)' si le 5e argument vaut true."""
import os, re, shutil, sys

src, dst = sys.argv[1], sys.argv[2]
TARGETS = {
    'Classes/Plannification/BeamKill.js': ['sureKill', 'killOdds', 'followSureKill', 'followKillOdds', 'oddsOf', 'oddsFrom', 'rollOf', 'finishedOf', 'forceOf', 'aimedOf', 'killMemoOf', 'killBaseOf', 'peakBound', 'stepOddsOf', 'fallenOf'],
    'Classes/Plannification/BeamStep.js': ['stepReaderOf*', 'friendlyOf', 'zoneOf', 'hurtOf', 'stepOf'],
    'Classes/Plannification/BeamTeam.js': ['sparedOf', 'teamOf'],
    'Classes/Plannification/BeamExpand.js': ['expandTurn'],
    'Classes/Plannification/BeamExpandReads.js': ['expandBasis', 'expandReaders'],
    'Classes/Plannification/BeamRefine.js': ['refineGroups', 'bestSupport', 'bestSummon', 'bestRetreat', 'retain'],
    'Classes/Plannification/BeamNext.js': ['nextState'],
    'Classes/Plannification/BeamFollow.js': ['followReaders'],
    'Classes/Plannification/BeamFacts.js': ['withoutFallen', 'withFreed', 'shieldedExposure', 'stateDanger', 'factsOf', 'freedGain', 'targetOf', 'agilityOf', 'countsOf', 'blowOf', 'withoutPart', 'deathAt'],
    'Classes/Plannification/BeamGuard.js': ['guardReadOf', 'guardValueOf'],
    'Classes/Plannification/BeamRetreatExit.js': ['exitChoiceOf', 'exitLoss', 'bestExitOf', 'lossOn', 'nextFrom'],
    'Classes/Plannification/BookLeap.js': ['leapsOf'],
    'Classes/Plannification/BookBeam.js': ['runBeam', 'childOf', 'laterSummonValues', 'covers', 'parentScale'],
    'Classes/Plannification/BookPlanner.js': ['planBeam'],
    'Classes/Plannification/BeamWalk.js': ['walkOf', 'zoneValues', 'supportField', 'firingCells', 'healedZone', 'allyZones', 'supportCells', 'bestShotOn', 'canCastFrom'],
    'Classes/Plannification/BeamVariants.js': ['prepareVariants', 'boostVariants', 'supportSubsets'],
    'Classes/Plannification/BeamRelease.js': ['releaseVariants'],
    'Classes/Plannification/BeamKeep.js': ['keptFor', 'stepIn', 'waitIn'],
    'Classes/Plannification/BeamAllyAids.js': ['allyOptionsOf'],
    'Classes/Context/ThreatMap.js': ['buildThreatMap', 'optionsThreat'],
    'Classes/Context/ThreatOptions.js': ['prepareOptions', 'enemyOptions', 'prepareVariant', 'bodyOption', 'shotsOf', 'withSplash', 'boostVariants'],
    'Classes/Context/Movement.js': ['computeLeapCells'],
    'Classes/Context/ReachableCells.js': ['computeReachableCells'],
    'Classes/Context/ThreatOutcome.js': ['topOf'],
    'Classes/Context/ShotPlan.js': ['infoOf'],
    'Classes/Context/ItemReach.js': ['areaOffsets'],
}
# Fonctions qui fixent le niveau k (indice de l'argument) pour tout ce qu'elles appellent.
LEVEL = {'expandTurn': 2, 'childOf': 3}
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
        if name in LEVEL:
            tail.append('%sfunction %s(...a) { const o = globalThis.__K; globalThis.__K = a[%d]; try { return globalThis.__prof("%s", %s__p, this, a, %s); } finally { globalThis.__K = o } }' % ('export ' if exported else '', name, LEVEL[name], name, name, mode))
        else:
            tail.append('%sfunction %s(...a) { return globalThis.__prof("%s", %s__p, this, a, %s); }' % ('export ' if exported else '', name, name, name, mode))
    open(p, 'w').write(text + '\n' + '\n'.join(tail) + '\n')
print('profil posé', dst)
