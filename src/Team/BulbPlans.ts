// @version:5.8
// file version: 1
import { allyTp } from "../Classes/Plannification/AllySupport.js"
import { observeForBulb, enemyMemory } from "../Brain/TurnObservation.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { hasExecutionRoom } from "../Classes/Plannification/ExecutionBudget.js"
import type { TacticalPlan } from "../Classes/Plannification/TacticalTypes.js"
import { guarded } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { focusInReach } from "./TeamOrders.js"
import { isAllySummon } from "./TeamRoles.js"

const FILE = "src/Team/BulbPlans.ts"

/**
 * PLAN COMPLET du chef pour chacun de SES bulbes : en fin de tour, s'il reste des opérations, le chef fait jouer le livre à la place
 * de chaque bulbe qu'il a invoqué (profil des bulbes, cible désignée) et range le plan sur ce module, que ses bulbes partagent.
 * Au tour du bulbe, le plan est exécuté s'il vaut encore (`takeBulbPlan`) : même tour, bulbe sur la même case, ennemis aux cases
 * prévues, PT et PM suffisants, puces prêtes et armes en main ; sinon le bulbe cherche lui-même (`BulbTurn.ts`).
 * Hypothèses non vérifiées en combat : PT et PM d'un bulbe lus hors de son tour (le plus grand `tp` vu, son `mp`), objets des
 * puces et armes différents entre les deux tours (le plan est relié aux objets du bulbe par leur `id`). Les bulbes du subalterne
 * jouent dans son module : le chef ne leur calcule rien.
 */
interface StoredPlan {
	readonly turn: number
	readonly origin: { readonly x: number; readonly y: number }
	readonly plan: TacticalPlan
}

const plans = new Map<number, StoredPlan>()
/** Bulbes invoqués par ce module (ids relevés à l'invocation, `BulbSummoning.ts`). */
const summoned = new Set<number>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetBulbPlans(): void {
	plans.clear()
	summoned.clear()
}

export function noteSummoned(id: number): void {
	summoned.add(id)
}

/** Mes bulbes vivants : ceux que j'ai invoqués, ou listés par `me.summons` (propriété de la doc TypeScript, forme non vérifiée). */
export function ownBulbs(me: Entity): Entity[] {
	const listed = (me as unknown as { summons?: unknown }).summons
	const ids = new Set(summoned)
	if (Array.isArray(listed)) for (const entry of listed) {
		const id = typeof entry === "number" ? entry : (entry as { id?: unknown } | null)?.id
		if (typeof id === "number") ids.add(id)
	}
	return Fight.getAllies().filter((ally) => ids.has(ally.id) && ally.id !== me.id && ally.life > 0 && isAllySummon(ally))
}

/** Le bulbe vu par le planificateur : ses champs copiés, PT = le plus grand `tp` vu (hors de son tour, `tp` peut être ses restes). */
function viewOf(bulb: Entity): Me {
	return {
		id: bulb.id, name: bulb.name, cell: bulb.cell, life: bulb.life, maxLife: bulb.maxLife, mp: bulb.mp, tp: allyTp(bulb),
		weapon: bulb.weapon, weapons: bulb.weapons, chips: bulb.chips, strength: bulb.strength, agility: bulb.agility,
		absoluteShield: bulb.absoluteShield, relativeShield: bulb.relativeShield, level: bulb.level, science: bulb.science,
		magic: bulb.magic, resistance: bulb.resistance, frequency: bulb.frequency, cores: bulb.cores, ram: bulb.ram,
		wisdom: bulb.wisdom, effects: bulb.effects, launchedEffects: bulb.launchedEffects, summon: true,
		distance: (target: Entity) => Math.abs(bulb.cell.x - target.cell.x) + Math.abs(bulb.cell.y - target.cell.y)
	} as unknown as Me
}

/** Chef, fin de tour : un plan du livre pour chacun de mes bulbes, tant qu'il reste des opérations. Lignes `[Team] leader plan`. */
export function planForBulbs(leader: Me, profile: LeekProfile, focus: number | null): void {
	for (const bulb of ownBulbs(leader)) {
		if (!hasExecutionRoom()) {
			log(`[Team] leader plan for bulb #${bulb.id}: no operations left`, LOG_CONTEXT.STRATEGY)
			break
		}
		guarded(FILE, "planForBulb", () => {
			const view = viewOf(bulb)
			const context = observeForBulb(view)
			const target = focus === null ? undefined : aliveEnemies().find((enemy) => enemy.id === focus)
			const restricted = target !== undefined && focusInReach(view, target, context.reachable) ? target.id : undefined
			const plan = planWithBook(view, context, profile, {
				focus: restricted, hitMe: (id) => enemyMemory.hasHitMe(id),
				allies: Fight.getAllies().filter((ally) => ally.id !== bulb.id && !isAllySummon(ally))
			})
			if (plan === null) { plans.delete(bulb.id); return }
			plans.set(bulb.id, { turn: Fight.turn, origin: { x: bulb.cell.x, y: bulb.cell.y }, plan })
			log(() => `[Team] leader plan for bulb #${bulb.id}: target #${plan.target.id}, ${plan.tpUsed} TP` +
				`${plan.allySupports ? `, ally support #${plan.allySupports.map((aid) => aid.ally.id).join(",")}` : ""}`, LOG_CONTEXT.STRATEGY)
		})
	}
}

function cellAt(cell: Cell): Cell | null {
	return Field.cellFromXY(cell.x, cell.y)
}

/**
 * Plan du chef pour `me` (bulbe), relié à ses objets du tour (puces, armes, cible, alliés, cases), s'il vaut encore ; sinon la raison.
 * Le plan est retiré dans les deux cas (un seul essai).
 */
export function takeBulbPlan(me: Me): { plan: TacticalPlan | null; reason: string } {
	const stored = plans.get(me.id)
	plans.delete(me.id)
	if (stored === undefined) return { plan: null, reason: "no leader plan" }
	const plan = stored.plan
	if (stored.turn !== Fight.turn || plan.state?.turn !== Fight.turn) return { plan: null, reason: "leader plan from another turn" }
	if (me.cell.x !== stored.origin.x || me.cell.y !== stored.origin.y) return { plan: null, reason: "bulb moved" }
	const enemies = aliveEnemies()
	const enemyOf = (id: number): Entity | undefined => enemies.find((enemy) => enemy.id === id && enemy.life > 0)
	const state = plan.state.enemies.map(({ enemy, cell }) => ({ enemy: enemyOf(enemy.id), cell: cellAt(cell) }))
	if (state.some(({ enemy, cell }) => enemy === undefined || cell === null || enemy.cell.x !== cell.x || enemy.cell.y !== cell.y)) {
		return { plan: null, reason: "enemies moved" }
	}
	const target = enemyOf(plan.target.id)
	if (target === undefined) return { plan: null, reason: "target gone" }
	const mpNeeded = plan.beforeMp + plan.afterMp - (plan.mpBoost?.gain ?? 0)
	if (me.tp < plan.tpUsed - (plan.boost?.tpGain ?? 0) || me.mp < mpNeeded) return { plan: null, reason: "not enough TP or MP" }
	const chipOf = (chip: Chip): Chip | undefined => me.chips.find((own) => own.id === chip.id && own.currentCooldown === 0)
	const weaponOf = (weapon: Weapon): Weapon | undefined => me.weapons.find((own) => own.id === weapon.id)
	const chips = (list: readonly Chip[]): Chip[] | null => {
		const out = list.map(chipOf)
		return out.every((chip) => chip !== undefined) ? out as Chip[] : null
	}
	const attack = chips(plan.chips)
	const protection = chips(plan.protection)
	const boosts = plan.boost === undefined ? [] : chips(plan.boost.chips)
	const mpBoost = plan.mpBoost === undefined ? undefined : chipOf(plan.mpBoost.chip)
	const supports = (plan.allySupports ?? []).map((aid) => ({ chip: chipOf(aid.chip), ally: Fight.getAllies().find((ally) => ally.id === aid.ally.id) }))
	const weapon = plan.weapon === null ? null : weaponOf(plan.weapon) ?? null
	const segments = plan.weaponSegments?.map((segment) => ({ weapon: weaponOf(segment.weapon), shots: segment.shots }))
	const shotCell = cellAt(plan.shotCell)
	const destination = cellAt(plan.destination)
	if (attack === null || protection === null || boosts === null || (plan.mpBoost !== undefined && mpBoost === undefined) ||
		supports.some((aid) => aid.chip === undefined || aid.ally === undefined) || (plan.weapon !== null && weapon === null) ||
		segments?.some((segment) => segment.weapon === undefined) || shotCell === null || destination === null) {
		return { plan: null, reason: "chip or weapon not ready" }
	}
	return {
		reason: "leader plan",
		plan: {
			...plan, target, shotCell, destination, weapon, chips: attack, protection,
			weaponSegments: segments as TacticalPlan["weaponSegments"],
			boost: plan.boost === undefined ? undefined : { chips: boosts, tpGain: plan.boost.tpGain },
			mpBoost: plan.mpBoost === undefined ? undefined : { chip: mpBoost!, gain: plan.mpBoost.gain },
			allySupports: plan.allySupports === undefined ? undefined : supports as Array<{ chip: Chip; ally: Entity }>,
			state: { turn: Fight.turn, enemies: state as Array<{ enemy: Entity; cell: Cell }> }
		}
	}
}
