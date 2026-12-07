// @version:5.8
// file version: 4
import { type StateFacts, blowOf, factsOf, openingShareOf, wins } from "./BeamFacts.js"
import type { BeamResult, FreedParts, Plan, SimEnemy } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import type { DeathCurve } from "./BookObjective.js"

/**
 * Fin du combat (fiche 156). Moteur leek-wars-generator (`Fight.startFight`, `Order.next`) : les tours tournent tant que le compteur ne
 * dépasse pas `State.MAX_TURNS` (64), et le compteur avance quand l'ordre de jeu revient à la première entité : toutes jouent la manche 64,
 * puis le combat s'arrête, nul si deux équipes vivent (PV non comparés : combat 55352226, Kassbi 724 PV, Bulbiwan 7, nul). Le faisceau ne
 * simule donc aucun tour après mon dernier ; la phase adverse qui suit mon dernier tour ne compte que les ennemis qui jouent après moi dans la
 * manche (`endedEnv`) ; l'étape de ce dernier tour vaut l'issue (`endScore`) : la victoire à sa chance, ma mort à la sienne, rien d'autre.
 */

/** Tours d'un combat si `Fight.MAX_TURNS` manque (tests, banc) : moteur leek-wars-generator, `State.MAX_TURNS` = 64. */
export const MAX_TURNS_FALLBACK = 64

/** `Fight.MAX_TURNS` (entier > 0), sinon `MAX_TURNS_FALLBACK`. */
export function fightMaxTurns(): number {
	const max: unknown = Fight.MAX_TURNS
	return typeof max === "number" && Number.isInteger(max) && max > 0 ? max : MAX_TURNS_FALLBACK
}

/**
 * Chance de tuer en UN tour selon x = dégâts moyens prévus sur la cible / ses PV : P = u / (1 + u), u = (x / `half`)^`slope`, 0 sous x = 1
 * (forme et coupure de `LEEK_DEATH`). MESURÉ (fiche 156) sur les tours de nos poireaux de J9 à la version 2 (de569fe à 4dde5ee, 240 combats,
 * 2 005 tours à un seul ennemi vivant où l'étape choisie tire) : x < 1 : 0 mort sur 1 825 (0 sur 28 entre 0,8 et 1) ; x de 1 à 1,1 (dégâts
 * plafonnés, sans victoire) : 12 sur 20 ; x ≥ 1,1 (victoire) : 156 sur 160. Une chance sur deux à 1,04 fois les PV.
 */
export const KILL_CHANCE: DeathCurve = { half: 1.04, slope: 35 }

/**
 * Chance de tuer pour le rapport `ratio` (dégâts moyens / PV, `KILL_CHANCE`) : 0 sous 1 (aucune mort mesurée), 1 à l'infini. La coupure garde
 * le départage du danger (`BeamRank.betterStep`) entre deux étapes sans victoire : sans elle, une chance infime (1e-23, combat 55335912 tour 64)
 * passait devant une case sans danger.
 */
export function killChance(ratio: number): number {
	if (!(ratio >= 1)) return 0
	const odds = Math.pow(ratio / KILL_CHANCE.half, KILL_CHANCE.slope)
	return Number.isFinite(odds) ? odds / (1 + odds) : 1
}

/** Fin du combat dans l'horizon du faisceau (`BeamEnv.end`). */
export interface FightEnd {
	/** Tour simulé de mon dernier tour (0 = le tour joué) : `MAX_TURNS − Fight.turn`. */
	readonly last: number
	/** Ennemis vivants qui ont joué avant moi dans la manche (rang `turnOrder` plus petit que le mien) : ils ne jouent plus après mon dernier tour. */
	readonly before: ReadonlySet<number>
}

/** Rang dans l'ordre de jeu (`Entity.turnOrder`, 30 opérations) ; null : illisible (mock, entité morte). */
function rankOf(entity: Entity): number | null {
	const rank = entity.turnOrder
	return typeof rank === "number" && Number.isInteger(rank) && rank > 0 ? rank : null
}

/**
 * Fin du combat si l'horizon de `depth` tours l'atteint depuis le tour `turn` (sinon null, rien n'est lu) : mon dernier tour simulé et les
 * ennemis de `enemies` qui jouent avant moi dans la manche. Rang illisible (le mien ou le sien) : l'ennemi est compté après moi (il menace encore).
 * Un tour au-delà du dernier n'existe pas dans le moteur (mock, numéro de tour arbitraire) : lecture illisible, null.
 */
export function fightEndOf(me: Entity, enemies: readonly Entity[], turn: number, maxTurns: number, depth: number): FightEnd | null {
	const last = maxTurns - turn
	if (!(last >= 0 && last < depth)) return null
	const before = new Set<number>()
	const mine = rankOf(me)
	if (mine !== null) {
		for (const enemy of enemies) {
			if (!(enemy.life > 0)) continue
			const rank = rankOf(enemy)
			if (rank !== null && rank < mine) before.add(enemy.id)
		}
	}
	return { last, before }
}

/**
 * `env` dont les lectures du danger de la phase adverse qui suit mon dernier tour (`end.last`) n'ont plus les ennemis de `end.before` : danger
 * (leur part retirée, plancher 0, coffres gardés), parts, poison, fraction de perte et parts relues sans les corps. Les autres tours, inchangés.
 * Sans ennemi avant moi : `env` et la fin seulement.
 */
export function endedEnv(env: BeamEnv, end: FightEnd | null): BeamEnv {
	if (end === null) return env
	if (end.before.size === 0) return { ...env, end }
	const { last, before } = end
	const gone = [...before]
	const { dangerAt, partAt, partsAt, poisonAt, lossRateAt, freedAt } = env
	const kept = <T extends { readonly enemyId: number }>(list: readonly T[]): T[] => list.filter((part) => !before.has(part.enemyId))
	return {
		...env, end,
		dangerAt: (cell, k, enemies) => {
			let danger = dangerAt(cell, k, enemies)
			if (k !== last || partAt === undefined) return danger
			for (const id of gone) danger -= partAt(cell, id, k, enemies)
			return Math.max(0, danger)
		},
		...(partAt === undefined ? {} : {
			partAt: (cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[]) => k === last && before.has(enemyId) ? 0 : partAt(cell, enemyId, k, enemies)
		}),
		...(partsAt === undefined ? {} : {
			partsAt: (cell: Cell, k: number, enemies: readonly SimEnemy[]) => k === last ? kept(partsAt(cell, k, enemies)) : partsAt(cell, k, enemies)
		}),
		...(poisonAt === undefined ? {} : {
			poisonAt: (cell: Cell, k: number, enemies: readonly SimEnemy[]) => k === last ? kept(poisonAt(cell, k, enemies)) : poisonAt(cell, k, enemies)
		}),
		...(lossRateAt === undefined ? {} : {
			lossRateAt: (cell: Cell, k: number, enemies: readonly SimEnemy[], removed: readonly number[]) =>
				lossRateAt(cell, k, enemies, k === last ? [...removed, ...gone] : removed)
		}),
		...(freedAt === undefined ? {} : {
			freedAt: (cell: Cell, k: number, dead: readonly number[], enemies: readonly SimEnemy[]): FreedParts | null => {
				const freed = freedAt(cell, k, dead, enemies)
				if (k !== last || freed === null) return freed
				// Danger en plus des seuls survivants qui jouent après moi : leurs parts relues moins leurs parts de la carte.
				const parts = kept(freed.parts)
				let gain = 0
				for (const part of parts) gain += part.damage
				for (const part of partsAt?.(cell, k, enemies) ?? []) if (!before.has(part.enemyId) && !dead.includes(part.enemyId)) gain -= part.damage
				return { gain: Math.max(0, gain), parts }
			}
		})
	}
}

/** Ce que l'ennemi perd avant la fin : direct, plus le 1er tick de poison s'il joue encore après moi (le tick tombe au début de son tour). */
function lossOf(end: FightEnd, enemy: SimEnemy, blow: ReturnType<typeof blowOf>): number {
	return end.before.has(enemy.enemy.id) ? blow.now : blow.before
}

/**
 * Chance que l'étape `p` de mon dernier tour gagne le combat : sa cible (et celle de sa suite) meurt et aucun autre ennemi ne reste (`wins`) ;
 * produit des chances de tuer (`killChance`) de chaque cible. Un ennemi que mon poison déjà posé tue au début de son prochain tour (mort pour
 * `facts`) vit encore s'il a joué avant moi dans la manche : il n'a plus de tour. 0 sans fin, sans cible ou si l'étape ne peut pas gagner.
 */
export function winChance(env: BeamEnv, facts: StateFacts, p: Plan): number {
	const end = env.end
	if (end === undefined || p.target === null) return 0
	let alive = facts.alive
	for (const enemy of facts.enemies) if (enemy.life > 0 && end.before.has(enemy.enemy.id) && facts.dead.includes(enemy.enemy.id)) alive++
	const judged = alive === facts.alive ? facts : { ...facts, alive }
	const follow = p.follow
	if (!(follow === undefined ? wins(judged, p.target) : wins(judged, p.target, follow.target))) return 0
	let chance = killChance(lossOf(end, p.target, blowOf(p.target, p.combo, p.net)) / p.target.life)
	if (follow !== undefined) chance *= killChance(lossOf(end, follow.target, blowOf(follow.target, follow.combo, follow.net)) / follow.target.life)
	return chance
}

/**
 * Score de l'étape `p` de mon dernier tour, hors coût de ma mort (`BeamStep.stepOf` le retranche, `deathOf`) : la victoire au poids de la mise
 * à mort de l'objectif sur les PV des cibles, × sa chance (`winChance`). Dégâts sans victoire, danger sans mort, soins, soutiens, invocation et
 * progrès : 0, le combat s'arrête.
 */
export function endScore(env: BeamEnv, facts: StateFacts, p: Plan): number {
	const chance = winChance(env, facts, p)
	if (!(chance > 0)) return 0
	// PV des cibles, sans ceux d'un bulbe de soutien (fiche 160 : sa mort ne vaut que ce qu'elle retire).
	const killed = (p.target!.support === true ? 0 : p.target!.life) + (p.follow === undefined || p.follow.target.support === true ? 0 : p.follow.target.life)
	// Promesse d'ouverture (fiche 174) : la mise à mort du tour simulé 2 à sa part tenue.
	const share = openingShareOf(env, p.state, p.k)
	return chance * env.objective.score({
		damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: true, killed, won: true, tpSpent: 0, boostsCast: 0, ...(share !== 1 ? { share } : {})
	})
}

/**
 * Journal (contexte PLANNING) de la fin dans l'horizon : mon tour et le dernier, tours simulés, ennemis qui ne jouent plus après mon dernier tour,
 * chance de victoire de l'étape du dernier tour de l'enchaînement retenu (« not reached » : coupé avant). Une lecture d'état, à l'écriture.
 */
export function endLine(env: BeamEnv, result: BeamResult, enemies: readonly Entity[], turn: number, maxTurns: number): string {
	const end = env.end!
	const names = enemies.filter((enemy) => end.before.has(enemy.id)).map((enemy) => `${enemy.name} #${enemy.id}`)
	const step = result.best?.steps[end.last]
	const chance = step === undefined ? "not reached" : winChance(env, factsOf(env, step.plan.state), step.plan).toPrecision(2)
	return `[Book] fight end: turn ${turn}/${maxTurns}, ${end.last + 1} simulated turn${end.last > 0 ? "s" : ""}, ` +
		`played before me: ${names.length === 0 ? "none" : names.join(", ")}; last turn win chance ${chance}`
}
