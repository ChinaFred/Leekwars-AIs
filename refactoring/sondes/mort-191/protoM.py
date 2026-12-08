"""Prototype de la fiche 191 (base mesurée), dérivé de celui de la 177 porté sur la version 40 (hors commit) : prime de mise à mort sur les PV de la cible au tour réel.
python3 -I protoK.py <dossier src/Classes/Plannification> [--core]   (--core : variante Kc, sans BeamSummon ni BeamWalk)"""
import sys, os
D = sys.argv[1]
CL, AL, CS, AS = (sys.argv[2:6])
CORE = True


def edit(path, old, new, count=1):
    path = os.path.join(D, path)
    s = open(path).read()
    n = s.count(old)
    assert n == count, (path, old[:80], n)
    open(path, 'w').write(s.replace(old, new.replace('__CL__', CL).replace('__AL__', AL).replace('__CS__', CS).replace('__AS__', AS)))


edit('BeamFacts.ts', "/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */\nexport function eatenOf(",
     """/** Prototype 191 : base mesurée de la prime de mise à mort (au-delà de l'horizon), part de l'ennemi sur nos cases au tour réel. */
const KILL_BASES = new WeakMap<BeamEnv, Map<number, number>>()
function killBasesOf(env: BeamEnv): Map<number, number> {
	const out = new Map<number, number>()
	const roots = env.roots
	if (roots === undefined || env.partsAt === undefined) return out
	const sums = new Map<number, number>()
	const cells = [env.me.cell]
	for (const ally of Fight.getAllies()) if (ally.id !== env.me.id && ally.life > 0) cells.push(ally.cell)
	for (const cell of cells) for (const part of env.partsAt(cell, 0, roots)) sums.set(part.enemyId, (sums.get(part.enemyId) ?? 0) + part.damage)
	let leeks = 0
	for (const e of roots) if (e.life > 0 && e.enemy.summoned !== true) leeks++
	for (const e of roots) {
		if (!(e.life > 0)) continue
		const part = sums.get(e.enemy.id) ?? 0
		if (e.enemy.summoned === true) out.set(e.enemy.id, __CS__ + __AS__ * part)
		else if (leeks > 1) out.set(e.enemy.id, __CL__ + __AL__ * part)
	}
	return out
}
export function killBaseOf(env: BeamEnv, enemy: { readonly enemy: Entity; readonly life: number; readonly support?: true }): number {
	if (enemy.support === true) return 0
	let bases = KILL_BASES.get(env)
	if (bases === undefined) KILL_BASES.set(env, bases = killBasesOf(env))
	return bases.get(enemy.enemy.id) ?? enemy.life
}

/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */
export function eatenOf(""")
edit('BeamEnv.ts', "\t/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */\n\treadonly supports?",
     "\t/** Prototype 191 : ennemis de la racine. */\n\treadonly roots?: readonly SimEnemy[]\n\t/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */\n\treadonly supports?")
edit('BookPlanner.ts', "shieldAt: shieldsAt, ", "shieldAt: shieldsAt, roots: rootEnemies, ")
edit('BeamTypes.ts', "export interface ReadWin {\n\treadonly chance: number; readonly damage: number; readonly regained: number;",
     "export interface ReadWin {\n\treadonly chance: number; readonly damage: number; readonly regained: number; readonly killed: number;")

edit('BeamStep.ts', "\tNO_DEAD, type StateFacts, agilityOf,", "\tNO_DEAD, type StateFacts, killBaseOf, agilityOf,")
edit('BeamStep.ts', """			...(follow === undefined ? {} : { killed: (kills ? first : 0) + (followKills ? second : 0) }),
			...(regained > 0 ? {
				regained, ...(kills || followKills ? {
					killed: (kills ? first - (p.target!.regained ?? 0) : 0) + (followKills ? second - (follow!.target.regained ?? 0) : 0)
				} : {})
			} : {})
		}""", """			...(kills || followKills ? { killed: (kills ? killBaseOf(env, p.target!) : 0) + (followKills ? killBaseOf(env, follow!.target) : 0) } : {}),
			...(regained > 0 ? { regained } : {})
		}""")
edit('BeamStep.ts', """		// Somme de zone (fiche 145) : la prime de mise à mort reste sur les cibles tuées, pas sur les PV retirés aux autres ennemis.
		if (zone !== null && outcome.kills && outcome.killed === undefined) outcome = { ...outcome, killed: first }
""", "")
edit('BeamStep.ts', "killed: wonFirst + wonSecond - wonRegained,", "killed: killBaseOf(env, p.target!) + (follow === undefined ? 0 : killBaseOf(env, follow.target)),")

edit('BeamExpand.ts', "if (facts.regaining) { scratch.regained = read.regained; scratch.killed = read.killed }",
     "if (facts.regaining) scratch.regained = read.regained\n\t\t\t\t\t\t\tscratch.killed = read.killed")
edit('BeamExpand.ts', "if (facts.regaining) { scratch.regained = win.regained; scratch.killed = win.damage - win.regained }",
     "if (facts.regaining) scratch.regained = win.regained\n\t\t\t\t\t\t\t\tscratch.killed = win.killed")

edit('BeamExpandReads.ts', "\ttype StateFacts, blowOf,", "\ttype StateFacts, killBaseOf, blowOf,")
edit('BeamExpandReads.ts', "return { chance: odds.chance, damage: hit, regained, ", "return { chance: odds.chance, damage: hit, regained, killed: killBaseOf(env, target), ")
edit('BeamExpandReads.ts', """				combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(ordered ? { ordered: damage } : {}),""",
     """				combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(kills ? { killed: killBaseOf(env, target) } : {}), ...(ordered ? { ordered: damage } : {}),""")
edit('BeamExpandReads.ts', "...(kills && regained > 0 ? { killed: damage - regained } : {}),", "...(kills ? { killed: killBaseOf(env, target) } : {}),")

edit('BeamFollow.ts', "import { type StateFacts, ", "import { killBaseOf, type StateFacts, ")
edit('BeamFollow.ts', "killed: first - (target.regained ?? 0) + (blow.before >= other.life && odds === null ? second - (other.regained ?? 0) : 0), followSure,",
     "killed: killBaseOf(env, target) + (blow.before >= other.life && odds === null ? killBaseOf(env, other) : 0), followSure,")
edit('BeamFollow.ts', "chance: odds.chance, damage: first + hit, regained: facts.regaining ? eatenOf(target, first) + eatenOf(other, hit) : 0, ...ordered, last,",
     "chance: odds.chance, damage: first + hit, regained: facts.regaining ? eatenOf(target, first) + eatenOf(other, hit) : 0, killed: killBaseOf(env, target) + killBaseOf(env, other), ...ordered, last,")

edit('BeamRefine.ts', "killed: win.damage - win.regained,", "killed: win.killed,")

edit('BeamEnd.ts', "import { type StateFacts, ", "import { killBaseOf, type StateFacts, ")
edit('BeamEnd.ts', "const killed = (p.target!.support === true ? 0 : p.target!.life) + (p.follow === undefined || p.follow.target.support === true ? 0 : p.follow.target.life)",
     "const killed = killBaseOf(env, p.target!) + (p.follow === undefined ? 0 : killBaseOf(env, p.follow.target))")

if not CORE:
    edit('BeamSummon.ts', "import { careStatsOf, ", "import { killBaseOf, careStatsOf, ")
    edit('BeamSummon.ts', "...(kills && regained > 0 ? { killed: turn.damage - regained } : {})", "...(kills ? { killed: killBaseOf(env, scene.foes[turn.target]!) } : {})")
    edit('BeamWalk.ts', "import { targetOf, unhealedOf } from \"./BeamFacts.js\"", "import { killBaseOf, targetOf, unhealedOf } from \"./BeamFacts.js\"")
    edit('BeamWalk.ts', "values.push(shot > 0 ? objective.score({ ...NOTHING, damage: Math.min(enemy.life, shot), kills: shot >= enemy.life }) : 0)",
         "values.push(shot > 0 ? objective.score({ ...NOTHING, damage: Math.min(enemy.life, shot), kills: shot >= enemy.life, ...(shot >= enemy.life ? { killed: killBaseOf(env, enemy) } : {}) }) : 0)")
print('prototype appliqué', 'Kc' if CORE else 'K')
