"""Fiche 190, étape 4 : prototype de la 177 (prime sur les PV de la cible au tour réel) porté sur l'état d'arrivée de la 190 (hors commit).
La prime d'une cible est pesée par sa chance de vie, comme ses dégâts (poids de la 190 : `targetWeight`, `followWeight`, `weight`, `living`).
python3 -I protoKc190.py <dossier src/Classes/Plannification> [--core]   (--core : variante Kc, sans BeamSummon ni BeamWalk)"""
import sys, os
D = sys.argv[1]
CORE = '--core' in sys.argv


def edit(path, old, new, count=1):
    path = os.path.join(D, path)
    s = open(path).read()
    n = s.count(old)
    assert n == count, (path, old[:80], n)
    open(path, 'w').write(s.replace(old, new))


edit('BeamFacts.ts', "/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */\nexport function eatenOf(",
     """/** Prototype 177 : base de la prime de mise à mort, PV de la cible au tour réel (`BeamEnv.lives`) ; bulbe de soutien : 0. */
export function killBaseOf(env: BeamEnv, enemy: { readonly enemy: Entity; readonly life: number; readonly support?: true }): number {
	return enemy.support === true ? 0 : env.lives?.get(enemy.enemy.id) ?? enemy.life
}

/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */
export function eatenOf(""")
edit('BeamEnv.ts', "\t/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */\n\treadonly supports?",
     "\t/** Prototype 177 : PV de chaque ennemi au tour réel. */\n\treadonly lives?: ReadonlyMap<number, number>\n\t/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */\n\treadonly supports?")
edit('BookPlanner.ts', "shieldAt: shieldsAt, ", "shieldAt: shieldsAt, lives: new Map(rootEnemies.map((enemy) => [enemy.enemy.id, enemy.life])), ")
edit('BeamTypes.ts', "export interface ReadWin {\n\treadonly chance: number; readonly damage: number; readonly regained: number;",
     "export interface ReadWin {\n\treadonly chance: number; readonly damage: number; readonly regained: number; readonly killed: number;")

edit('BeamStep.ts', "\tNO_DEAD, type StateFacts, agilityOf,", "\tNO_DEAD, type StateFacts, killBaseOf, agilityOf,")
edit('BeamStep.ts', """			...(follow === undefined ? {} : { killed: (kills ? firstGain : 0) + (followKills ? secondGain : 0) }),
			...(regained > 0 ? {
				regained, ...(kills || followKills ? {
					killed: (kills ? (first - (p.target!.regained ?? 0)) * targetWeight : 0) + (followKills ? (second - (follow!.target.regained ?? 0)) * followWeight : 0)
				} : {})
			} : {})
		}""", """			...(kills || followKills ? {
				killed: (kills ? killBaseOf(env, p.target!) * targetWeight : 0) + (followKills ? killBaseOf(env, follow!.target) * followWeight : 0)
			} : {}),
			...(regained > 0 ? { regained } : {})
		}""")
edit('BeamStep.ts', """		// Somme de zone (fiche 145) : la prime de mise à mort reste sur les cibles tuées, pas sur les PV retirés aux autres ennemis.
		if (zone !== null && outcome.kills && outcome.killed === undefined) outcome = { ...outcome, killed: firstGain }
""", "")
edit('BeamStep.ts', "killed: wonFirst * wonWeight + wonSecond - wonRegained,",
     "killed: killBaseOf(env, p.target!) * wonWeight + (follow === undefined ? 0 : killBaseOf(env, follow.target)),")

edit('BeamExpand.ts', "if (facts.regaining) { scratch.regained = read.regained; scratch.killed = read.killed }",
     "if (facts.regaining) scratch.regained = read.regained\n\t\t\t\t\t\t\tscratch.killed = read.killed")
edit('BeamExpand.ts', "if (facts.regaining) { scratch.regained = win.regained; scratch.killed = win.damage - win.regained }",
     "if (facts.regaining) scratch.regained = win.regained\n\t\t\t\t\t\t\t\tscratch.killed = win.killed")

edit('BeamExpandReads.ts', "\ttype StateFacts, blowOf,", "\ttype StateFacts, killBaseOf, blowOf,")
edit('BeamExpandReads.ts', "return { chance: odds.chance, damage: hit, regained, ", "return { chance: odds.chance, damage: hit, regained, killed: killBaseOf(env, target), ")
edit('BeamExpandReads.ts', """				combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(ordered ? { ordered: damage } : {}),""",
     """				combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(kills ? { killed: killBaseOf(env, target) * weight } : {}),
				...(ordered ? { ordered: damage } : {}),""")
edit('BeamExpandReads.ts', "...(kills && regained > 0 ? { killed: (hit - eaten) * weight } : {}),", "...(kills ? { killed: killBaseOf(env, target) * weight } : {}),")

edit('BeamFollow.ts', "import { type StateFacts, ", "import { killBaseOf, type StateFacts, ")
edit('BeamFollow.ts', "killed: (first - (target.regained ?? 0)) * targetWeight + (blow.before >= other.life && odds === null ? (second - (other.regained ?? 0)) * followWeight : 0),",
     "killed: killBaseOf(env, target) * targetWeight + (blow.before >= other.life && odds === null ? killBaseOf(env, other) * followWeight : 0),")
edit('BeamFollow.ts', "regained: facts.regaining ? eatenOf(target, first) * targetWeight + eatenOf(other, hit) : 0, ...ordered, last,",
     "regained: facts.regaining ? eatenOf(target, first) * targetWeight + eatenOf(other, hit) : 0,\n\t\t\t\t\t\tkilled: killBaseOf(env, target) * targetWeight + killBaseOf(env, other), ...ordered, last,")

edit('BeamRefine.ts', "killed: win.damage - win.regained,", "killed: win.killed,")

edit('BeamEnd.ts', "import { type StateFacts, ", "import { killBaseOf, type StateFacts, ")
edit('BeamEnd.ts', "const killed = (p.target!.support === true ? 0 : p.target!.life) + (p.follow === undefined || p.follow.target.support === true ? 0 : p.follow.target.life)",
     "const killed = killBaseOf(env, p.target!) + (p.follow === undefined ? 0 : killBaseOf(env, p.follow.target))")

if not CORE:
    edit('BeamSummon.ts', "import { careStatsOf, ", "import { killBaseOf, careStatsOf, ")
    edit('BeamSummon.ts', "...(kills && regained > 0 ? { killed: damage - regained } : {})", "...(kills ? { killed: killBaseOf(env, scene.foes[turn.target]!) * living } : {})")
    edit('BeamWalk.ts', "import { targetOf, unhealedOf } from \"./BeamFacts.js\"", "import { killBaseOf, targetOf, unhealedOf } from \"./BeamFacts.js\"")
    edit('BeamWalk.ts', "values.push(shot > 0 ? objective.score({ ...NOTHING, damage: Math.min(enemy.life, shot), kills: shot >= enemy.life }) : 0)",
         "values.push(shot > 0 ? objective.score({ ...NOTHING, damage: Math.min(enemy.life, shot), kills: shot >= enemy.life, ...(shot >= enemy.life ? { killed: killBaseOf(env, enemy) } : {}) }) : 0)")
print('prototype appliqué sur la 190', 'Kc' if CORE else 'K')
