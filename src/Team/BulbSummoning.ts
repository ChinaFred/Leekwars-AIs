// @version:5.8
// file version: 1
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Invocation de bulbes, jouée EN FIN DE TOUR avec les PT que le plan n'a pas utilisés : elle ne retire jamais un tir au
 * plan. Sans puce d'invocation dans l'équipement, rien ne se passe (aucun appel d'API, aucun changement de comportement).
 * Le bulbe invoqué joue `Main/Kassbi_Bulb.ts` sous la gouverne du chef élu (`TeamRoles.ts`).
 *
 * Hypothèses non vérifiées en combat réel (à confirmer par `Main/Probe_Team.ts`) : une puce d'invocation porte un effet de
 * type `Effect.SUMMON` (14 si la constante TypeScript est absente) ; l'appel est `me.summon(chip, cell)` (`Summoner`) ; la puce se lance
 * dans sa portée (minRange..maxRange, distance de Manhattan) sur une case libre. Comment le jeu associe l'IA du bulbe
 * (`Kassbi_Bulb`) à l'invocation reste à établir : l'appel ne la désigne pas encore.
 */
/**
 * Lancement d'invocation : nom et signature NON confirmés en TypeScript (`summon(chip, cell, ai)` en LeekScript). Hors du type
 * `Me` : `Entity.summon` y est déjà l'indicateur d'invocation (booléen), le nom ne peut pas servir aux deux.
 */
interface Summoner { summon?: (chip: Chip, cell: Cell) => number }

export const SUMMON_EFFECT_FALLBACK = 14

/** Bulbes alliés vivants au plus (invocations de toute l'équipe) : au-delà, on n'en invoque plus. */
export const MAX_ACTIVE_BULBS = 3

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

/** Nombre de bulbes alliés vivants (0 si le jeu ne marque pas les invocations : la limite du jeu et la recharge restent). */
function activeBulbs(): number {
	return Fight.getAllies().filter((ally) => ally.summon === true && ally.life > 0).length
}

/** Invoque un bulbe avec les PT restants si une puce est prête ; renvoie vrai si l'invocation a été lancée. */
export function summonBulbIfSpare(me: Me): boolean {
	const chip = readySummonChip(me)
	if (chip === null) return false
	const summoner = me as unknown as Summoner
	if (typeof summoner.summon !== "function") {
		log(`[Team] summon: chip ${chip.name} ready but summon() is not available`, LOG_CONTEXT.STRATEGY)
		return false
	}
	if (activeBulbs() >= MAX_ACTIVE_BULBS) return false
	const cell = summonCell(me, chip, aliveEnemies())
	if (cell === null) {
		log(`[Team] summon: no free cell in range for ${chip.name}`, LOG_CONTEXT.STRATEGY)
		return false
	}
	const result = summoner.summon(chip, cell)
	log(() => `[Team] summon: ${chip.name} on (${cell.x},${cell.y}) -> ${result}, tp left ${me.tp}`, LOG_CONTEXT.STRATEGY)
	return true
}
