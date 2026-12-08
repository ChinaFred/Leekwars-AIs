"""Prototype de la fiche 192 (hors commit), sur l'état d'arrivée (190 comprise, 6127411) : la prime de mise à mort prend la base complétée
(PV qu'un ennemi tué n'ôtera plus à mon équipe + PV qu'il ne donnera plus à son camp, au-delà de l'horizon), part de l'ennemi sur nos cases
au tour réel (comme le prototype M1 de la 191). Base actuelle (PV que le tour retire à la cible, hors PV regagnés) gardée pour : la cible
dont la mort gagne le combat (`wins`), un bulbe de soutien (fiche 160 : ni prime), et en variante c les invocations. Même périmètre que Kc
(étape, lectures, suite, raffinement) : ni le tour simulé de mes bulbes (`BeamSummon`), ni les zones de progrès (`BeamWalk`), ni `endScore`.
python3 -I proto192.py <dossier src/Classes/Plannification> <CL> <AL> <CS|current> <AS>
  b : python3 -I proto192.py … 434 0.19 74 0.53 ; c : python3 -I proto192.py … 434 0.19 current 0"""
import sys, os
D = sys.argv[1]
CL, AL, CS, AS = sys.argv[2:6]


def edit(path, old, new, count=1):
    path = os.path.join(D, path)
    s = open(path).read()
    n = s.count(old)
    assert n == count, (path, old[:90], n)
    open(path, 'w').write(s.replace(old, new))


summon = 'current' if CS == 'current' else f'{CS} + {AS} * part'
leek = 'current' if CL == 'current' else f'{CL} + {AL} * part'
summon_cur = 'true' if CS == 'current' else 'false'
leek_cur = 'true' if CL == 'current' else 'false'
edit('BeamFacts.ts', "/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */\nexport function eatenOf(",
     f"""/** Prototype 192 : part de chaque ennemi sur ma case et celles de mes alliés au tour réel (`BeamEnv.roots`), une fois par faisceau. */
const PARTS_192 = new WeakMap<BeamEnv, Map<number, number>>()
function partsOf192(env: BeamEnv): Map<number, number> {{
	let sums = PARTS_192.get(env)
	if (sums !== undefined) return sums
	sums = new Map<number, number>()
	PARTS_192.set(env, sums)
	const roots = env.roots
	if (roots === undefined || env.partsAt === undefined) return sums
	const cells = [env.me.cell]
	for (const ally of Fight.getAllies()) if (ally.id !== env.me.id && ally.life > 0) cells.push(ally.cell)
	for (const cell of cells) for (const part of env.partsAt(cell, 0, roots)) sums.set(part.enemyId, (sums.get(part.enemyId) ?? 0) + part.damage)
	return sums
}}
/** Prototype 192 : base de la prime de mise à mort ; `current` : la base actuelle (PV que le tour retire à la cible, hors PV regagnés). */
export function killBaseOf(env: BeamEnv, facts: StateFacts, enemy: SimEnemy, current: number): number {{
	if (enemy.support === true || wins(facts, enemy)) return current
	const summoned = enemy.enemy.summoned === true
	if (summoned ? {summon_cur} : {leek_cur}) return current
	const part = partsOf192(env).get(enemy.enemy.id) ?? 0
	return summoned ? {summon} : {leek}
}}

/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */
export function eatenOf(""")
edit('BeamEnv.ts', "\t/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */\n\treadonly supports?",
     "\t/** Prototype 192 : ennemis de la racine. */\n\treadonly roots?: readonly SimEnemy[]\n\t/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */\n\treadonly supports?")
edit('BookPlanner.ts', "shieldAt: shieldsAt, ", "shieldAt: shieldsAt, roots: rootEnemies, ")
edit('BeamTypes.ts', "export interface ReadWin {\n\treadonly chance: number; readonly damage: number; readonly regained: number;",
     "export interface ReadWin {\n\treadonly chance: number; readonly damage: number; readonly regained: number; readonly killed?: number;")

# Étape (et monde tué, relu par la même fonction).
edit('BeamStep.ts', """			...(follow === undefined ? {} : { killed: (kills ? first * targetWeight : 0) + (followKills ? second * followWeight : 0) }),
			...(regained > 0 ? {
				regained, ...(kills || followKills ? {
					killed: (kills ? (first - (p.target!.regained ?? 0)) * targetWeight : 0) + (followKills ? (second - (follow!.target.regained ?? 0)) * followWeight : 0)
				} : {})
			} : {})
		}""", """			...(kills || followKills ? {
				killed: (kills ? killBaseOf(env, facts, p.target!, regained > 0 ? first - (p.target!.regained ?? 0) : first) * targetWeight : 0) +
					(followKills ? killBaseOf(env, facts, follow!.target, regained > 0 ? second - (follow!.target.regained ?? 0) : second) * followWeight : 0)
			} : {}),
			...(regained > 0 ? { regained } : {})
		}""")
s = open(os.path.join(D, 'BeamStep.ts')).read()
i = s.index('from "./BeamFacts.js"')
j = s.rindex('import {', 0, i)
assert 'eatenOf' in s[j:i], s[j:i]
open(os.path.join(D, 'BeamStep.ts'), 'w').write(s[:j] + 'import { killBaseOf } from "./BeamFacts.js"\n' + s[j:])

# Lectures par classe de case.
edit('BeamExpandReads.ts', "import { walkOf } from \"./BeamWalk.js\"", "import { walkOf } from \"./BeamWalk.js\"\nimport { killBaseOf } from \"./BeamFacts.js\"")
edit('BeamExpandReads.ts', "return { chance: odds.chance, damage: hit, regained, ",
     "return { chance: odds.chance, damage: hit, regained, killed: killBaseOf(env, facts, target, facts.regaining ? hit - regained : hit), ")
edit('BeamExpandReads.ts', "combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(ordered ? { ordered: damage } : {}),",
     "combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(kills ? { killed: killBaseOf(env, facts, target, hit) * weight } : {}),\n\t\t\t\t...(ordered ? { ordered: damage } : {}),")
edit('BeamExpandReads.ts', "...(kills && regained > 0 ? { killed: (hit - eaten) * weight } : {}),",
     "...(kills ? { killed: killBaseOf(env, facts, target, regained > 0 ? hit - eaten : hit) * weight } : {}),")
edit('BeamExpand.ts', "if (facts.regaining) { scratch.regained = read.regained; scratch.killed = read.killed }",
     "if (facts.regaining) scratch.regained = read.regained\n\t\t\t\t\t\t\tscratch.killed = read.killed")
edit('BeamExpand.ts', "if (facts.regaining) { scratch.regained = win.regained; scratch.killed = win.damage - win.regained }",
     "if (facts.regaining) scratch.regained = win.regained\n\t\t\t\t\t\t\t\tscratch.killed = win.killed")

# Suite.
edit('BeamFollow.ts', "import { type StateFacts, blowOf,", "import { type StateFacts, killBaseOf, blowOf,")
edit('BeamFollow.ts', "killed: (first - (target.regained ?? 0)) * targetWeight + (blow.before >= other.life && odds === null ? (second - (other.regained ?? 0)) * followWeight : 0),",
     "killed: killBaseOf(env, facts, target, first - (target.regained ?? 0)) * targetWeight +\n\t\t\t\t\t(blow.before >= other.life && odds === null ? killBaseOf(env, facts, other, second - (other.regained ?? 0)) * followWeight : 0),")
edit('BeamFollow.ts', "regained: facts.regaining ? eatenOf(target, first) * targetWeight + eatenOf(other, hit) : 0, ...ordered, last,",
     "regained: facts.regaining ? eatenOf(target, first) * targetWeight + eatenOf(other, hit) : 0, ...ordered, last,\n"
     "\t\t\t\t\t\tkilled: killBaseOf(env, facts, target, first - (facts.regaining ? eatenOf(target, first) : 0)) * targetWeight + killBaseOf(env, facts, other, hit - (facts.regaining ? eatenOf(other, hit) : 0)),")

# Raffinement.
edit('BeamRefine.ts', "killed: win.damage - win.regained,", "killed: win.killed ?? win.damage - win.regained,")
print('prototype 192 appliqué', CL, AL, CS, AS)
