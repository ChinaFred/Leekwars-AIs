// @version:5.8
// file version: 7
import { aliveEnemies } from "../Classes/Context/Targets.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { playBulbTurn } from "./BulbTurn.js"
import { isAllySummon } from "./TeamRoles.js"

/**
 * Invocation de bulbes, jouée EN FIN DE TOUR avec les PT que le plan n'a pas utilisés : elle ne retire jamais un tir au
 * plan. Sans puce d'invocation dans l'équipement, rien ne se passe (aucun appel d'API, aucun changement de comportement).
 * Appel : `me.summon(chip, cell, () => playBulbTurn(profil des bulbes))` (doc officielle `leekwars.d.ts`) : la fonction est l'IA du
 * bulbe, rejouée à chaque tour du bulbe dans le module de l'invocateur (variables globales partagées : il lit les ordres et les
 * plans du chef, `TeamOrders.ts`, `TeamPlans.ts`), sous la gouverne du chef élu (`TeamRoles.ts`). Sans elle le moteur renvoie -1 (`ChipClass.summon` :
 * fonction absente) : 65 invocations sur 65 à -1 dans 8 combats (55082099 à 55082504), Kassbi n'a jamais eu de bulbe.
 * Moteur (`State.summonEntity`) : -2 PT, -3 recharge, -4 case hors portée, hors vue ou occupée, -5 limite d'invocations vivantes de
 * l'équipe atteinte (`Fight.SUMMON_LIMIT`, 8 selon la doc) : c'est la seule borne appliquée ici (`summonLimit`). Non vérifié en
 * combat : l'effet `Effect.SUMMON` (14 si la constante est absente), le jeu du bulbe, la valeur réelle de `Fight.SUMMON_LIMIT`.
 */

/** Codes de retour d'une invocation (`Fight.Use`, valeurs de `FightConstants.java` du moteur). */
const SUMMON_RESULTS: Readonly<Record<number, string>> = {
	0: "FAILED", [-1]: "INVALID_TARGET (AI function, cell or chip refused)", [-2]: "NOT_ENOUGH_TP", [-3]: "INVALID_COOLDOWN",
	[-4]: "INVALID_POSITION", [-5]: "TOO_MANY_SUMMONS"
}

export const SUMMON_EFFECT_FALLBACK = 14

/**
 * Repli de la limite d'invocations si `Fight.SUMMON_LIMIT` est absent ou invalide : 8, valeur de la doc officielle (page SUMMON_LIMIT ;
 * page summon : `USE_TOO_MANY_SUMMONS` « if your team already has the maximum number of living summons (SUMMON_LIMIT, i.e. 8) »).
 */
export const SUMMON_LIMIT_FALLBACK = 8

function summonEffect(): number {
	return typeof Effect !== "undefined" && Effect.SUMMON !== undefined ? Effect.SUMMON : SUMMON_EFFECT_FALLBACK
}

export function isSummonChip(chip: Chip): boolean {
	const effect = summonEffect()
	return chip.features.some((feature) => feature.type === effect)
}

/** Puce d'invocation prête et payable avec les PT restants, la moins chère d'abord ; null sinon. */
export function readySummonChip(me: Me): Chip | null {
	let best: Chip | null = null
	for (const chip of me.chips) {
		if (!isSummonChip(chip) || chip.currentCooldown > 0 || chip.cost > me.tp) continue
		if (best === null || chip.cost < best.cost) best = chip
	}
	return best
}

function before(a: readonly number[], b: readonly number[]): boolean {
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return a[i]! < b[i]!
	}
	return false
}

/**
 * Case d'invocation : libre, dans la portée de la puce (et en vue si elle l'exige), la plus proche de l'ennemi visé
 * (le bulbe arrive en soutien), à égalité la plus proche de moi puis la plus petite (x, y) : choix déterministe.
 */
export function summonCell(me: Me, chip: Chip, enemies: readonly Entity[]): Cell | null {
	const from = me.cell
	let best: Cell | null = null
	let bestKey: [number, number, number, number] | null = null
	const reach = chip.maxRange
	for (let dx = -reach; dx <= reach; dx++) {
		for (let dy = -reach; dy <= reach; dy++) {
			const range = Math.abs(dx) + Math.abs(dy)
			if (range < chip.minRange || range > reach) continue
			const cell = Field.cellFromXY(from.x + dx, from.y + dy)
			if (cell === null || cell.obstacle || !cell.empty) continue
			if (chip.needsLos && !Field.lineOfSight(from, cell)) continue
			let toEnemy = Number.POSITIVE_INFINITY
			for (const enemy of enemies) {
				toEnemy = Math.min(toEnemy, Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y))
			}
			const key: [number, number, number, number] = [toEnemy, range, cell.x, cell.y]
			if (bestKey === null || before(key, bestKey)) {
				best = cell
				bestKey = key
			}
		}
	}
	return best
}

/** Limite d'invocations vivantes de l'équipe, celle du jeu : `Fight.SUMMON_LIMIT` (entier > 0), sinon `SUMMON_LIMIT_FALLBACK`. */
export function summonLimit(): number {
	const limit: unknown = Fight.SUMMON_LIMIT
	return typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : SUMMON_LIMIT_FALLBACK
}

/** Nombre de bulbes alliés vivants (`isAllySummon` : `Entity.summoned`, ou `instanceof Bulb`). */
function activeBulbs(): number {
	return Fight.getAllies().filter((ally) => isAllySummon(ally) && ally.life > 0).length
}

/**
 * Invoque un bulbe (qui jouera avec `bulbProfile`) avec les PT restants si une puce est prête ; renvoie vrai si le bulbe a été
 * invoqué (retour > 0).
 */
export function summonBulbIfSpare(me: Me, bulbProfile: LeekProfile): boolean {
	const chip = readySummonChip(me)
	if (chip === null) return false
	if (typeof me.summon !== "function") {
		log(`[Team] summon: chip ${chip.name} ready but summon() is not available`, LOG_CONTEXT.STRATEGY)
		return false
	}
	if (activeBulbs() >= summonLimit()) return false
	const cell = summonCell(me, chip, aliveEnemies())
	if (cell === null) {
		log(`[Team] summon: no free cell in range for ${chip.name}`, LOG_CONTEXT.STRATEGY)
		return false
	}
	const result = me.summon(chip, cell, () => playBulbTurn(bulbProfile))
	if (result > 0) {
		log(() => `[Team] summon: ${chip.name} on (${cell.x},${cell.y}) -> ${result}, tp left ${me.tp}`, LOG_CONTEXT.STRATEGY)
		return true
	}
	log(() => `[Team] summon failed: ${chip.name} on (${cell.x},${cell.y}) -> ${result} ${SUMMON_RESULTS[result] ?? "unknown code"}, ` +
		`tp left ${me.tp}`, LOG_CONTEXT.STRATEGY)
	return false
}
