// @version:5.8
// file version: 1
import { aidServed } from "../Context/AidShare.js"
import { allyBoostGain, allyBoostValue, allyTurnDamage } from "./AllySupport.js"
import type { AllyTarget } from "./BeamTypes.js"
import type { SummonEnv } from "./BeamEnv.js"
import type { BookBudget } from "./BookBudget.js"
import type { Catalog } from "./BookCatalog.js"
import { type KnownDanger, advanceToward } from "./BookEnemyModel.js"
import type { BookObjective } from "./BookObjective.js"
import type { BulbAid, SimBulb, SummonOption } from "./BookSummon.js"
import { valueWeights } from "./BookSummonValue.js"

/**
 * Environnement de l'invocation du faisceau (`SummonEnv`, `BeamEnv.summon`), bâti une fois par recherche par `planBeam` (`BookPlanner.ts`,
 * sorti de lui par la fiche 182) : cases d'invocation, pas des bulbes et boosts de bulbe mémoïsés ; null sans puce d'invocation.
 */
export function summonEnvOf(
	me: Me, catalog: Catalog, objective: BookObjective, bulbObjective: BookObjective, budget: BookBudget, known: ReadonlyMap<number, KnownDanger>,
	lineOfSight: (from: Cell, to: Cell) => boolean, summonChips: readonly Chip[], summonOptions: SummonOption[], slots: number, rootBulbs: SimBulb[]
): SummonEnv | null {
	// Cases d'invocation et pas du bulbe : une case de la zone du tour (déjà lue) évite l'appel natif ; sinon `Field.cellFromXY`, une
	// fois par case pour tout le faisceau. Déplacements du bulbe (`moveToward` : pas de `advanceTowardMe`) mémoïsés. `known` est indexé
	// par identifiant de case : sa table par coordonnées est bâtie au premier appel, sur les coordonnées rangées dans ses entrées.
	const summonCellsAt = new Map<number, Cell | null>()
	let knownAt: Map<number, Cell> | null = null
	const cellAt = (x: number, y: number): Cell | null => {
		if (knownAt === null) {
			knownAt = new Map()
			for (const entry of known.values()) knownAt.set(entry.x * 4096 + entry.y, entry.cell)
		}
		const zoned = knownAt.get(x * 4096 + y)
		if (zoned !== undefined) return zoned
		const id = (x + 2048) * 4096 + y + 2048
		let cell = summonCellsAt.get(id)
		if (cell === undefined) { budget.tick(1); summonCellsAt.set(id, cell = Field.cellFromXY(x, y)) }
		return cell
	}
	const bulbMoves = new Map<number, Cell>()
	// Boost d'une puce de bulbe sur moi (hors « déjà boosté », jugé sur l'état simulé) ou sur un poireau allié : une fois par puce et allié.
	const BULB_CASTER = { bulb: true }
	const leaderBoosts = new Map<Chip, number>()
	const allyBoosts = new Map<string, number>()
	// Mes dégâts par tour à PT pleins (D̂ de la valeur moyenne d'un bulbe invoqué, `BookSummonValue.ts`) : une fois par force.
	const turnDamages = new Map<number, number>()
	const summon: SummonEnv | null = summonChips.length === 0 ? null : {
		options: summonOptions, slots, rootBulbs: rootBulbs.length, cellAt, weights: valueWeights(objective),
		damageAt: (force: number) => {
			let value = turnDamages.get(force)
			if (value === undefined) { budget.tick(1); turnDamages.set(force, value = allyTurnDamage(me, force, catalog.base.tp, catalog.base.agility)) }
			return value
		},
		world: {
			lineOfSight, tick: (units) => budget.tick(units), objective: bulbObjective,
			move: (from, to, mp) => {
				const id = (from.id * 4096 + to.id) * 128 + mp
				let cell = bulbMoves.get(id)
				if (cell === undefined) { budget.tick(mp); bulbMoves.set(id, cell = advanceToward({ cell: from, mp }, to, cellAt)) }
				return cell
			}
		},
		// Lanceur : un bulbe. Sur moi, mes dégâts prévus ne sont pas encore connus (c'est cette recherche qui les donne) : modèle de contact. Boosts
		// sur moi ou un allié : à la part servie de ses aides (fiche 153).
		leaderBoost: (aid: BulbAid) => {
			let value = leaderBoosts.get(aid.chip)
			if (value === undefined) { budget.tick(1); leaderBoosts.set(aid.chip, value = allyBoostGain(me, aid.boosts, BULB_CASTER, null, false, aidServed(me.id))) }
			return value
		},
		allyBoost: (ally: AllyTarget, aid: BulbAid) => {
			const id = `${ally.entity.id}:${aid.chip.id}`
			let value = allyBoosts.get(id)
			if (value === undefined) { budget.tick(1); allyBoosts.set(id, value = allyBoostValue(ally.entity, aid.boosts, BULB_CASTER, aidServed(ally.entity.id))) }
			return value
		}
	}
	return summon
}
