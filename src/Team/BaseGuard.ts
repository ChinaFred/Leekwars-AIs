// @version:5.8
// file version: 2
import { allyBits, SELF_LEEK } from "../Classes/Context/ItemReach.js"
import { track } from "../Classes/Context/StagnationTracker.js"
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { boostItemsOf, currentCooldownOf, pureHealOf } from "../Classes/Plannification/BookCatalog.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * GARDE DE LA BASE (13 décembre 2026, décision de l'éleveur) : tour simple d'un poireau suiveur dont le livre est sauté faute d'opérations
 * (`Brain/BookStarvation.ts`), quand l'ordre du chef nomme une base (`TeamOrders.guard` : la tourelle alliée, sinon le chef). C'est le seul
 * ordre IMPOSÉ : ce poireau ne peut pas calculer son score, et le plan B l'avançait à l'aveugle vers l'ennemi (combat d'équipe 55789405 :
 * Poireaujectile, niveau 18, avance de 4 cases vers un niveau 176 et meurt au tour suivant). Un poireau dont le livre joue n'est pas concerné.
 * Tour, sans carte de danger ni recherche (quelques milliers d'opérations) :
 *   1. marche, pas à pas : base blessée et soin pur prêt, jusqu'à pouvoir le lui lancer ; sinon vers la case sûre la plus proche de moi parmi
 *      celles que le chef a jointes à son ordre (`TeamOrders.safe`, danger 0 sur sa carte : je n'en ai pas) ; sans case sûre, jusqu'à
 *      `GUARD_DISTANCE` cases de la base ;
 *   2. soin pur de la base tant qu'elle a des PV manquants, puis de moi ;
 *   3. PT restants : tir sur l'ennemi vivant le plus proche que le jeu permet de viser (arme tenue, puis puces de dégâts prêtes), sans bouger ;
 *   4. PT restants : chaque puce de boost prête (Motivation…), une fois, sur le chef, sinon l'allié vivant le plus proche à portée, sinon moi
 *      (combats 55793093 et 55794464, version 77 : 0 PT dépensé sur les quatre tours de garde, le plan B lançait au moins Motivation).
 * Ligne `[Team] guard: …` (essentielle). Rien n'est joué (false) si la base est morte ou absente : le plan B reprend.
 */
export const GUARD_DISTANCE = 3
/** Lancers au plus par item et par tour : borne de boucle, au-dessus de ce qu'un tour permet. */
const MAX_CASTS = 6

const distance = (a: Cell, b: Cell): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const missing = (entity: Entity): number => Math.max(0, entity.maxLife - entity.life)

/** Puces de soin pur prêtes et payables, le plus gros soin d'abord. */
function healChips(me: Me): Chip[] {
	const wisdom = Number.isFinite(me.wisdom) ? Math.max(0, me.wisdom) : 0
	const bits = allyBits(false)
	return (me.chips ?? [])
		.filter((chip) => currentCooldownOf(chip) === 0 && chip.cost <= me.tp && pureHealOf(chip, wisdom, bits) > 0)
		.sort((a, b) => pureHealOf(b, wisdom, bits) - pureHealOf(a, wisdom, bits))
}

/** Lance `chip` sur `target` tant que le jeu l'accepte, qu'elle est prête et payable et que `wanted` tient ; rend le nombre de lancers. */
function cast(me: Me, chip: Chip, target: Entity, wanted: () => boolean): number {
	let casts = 0
	while (casts < MAX_CASTS && wanted() && chip.cost <= me.tp && currentCooldownOf(chip) === 0 && me.canUseChip(chip, target)) {
		if (!(track(me, chip, target, () => me.useChip(chip, target)) > 0)) break
		casts++
	}
	return casts
}

/** Tour de garde de `me` auprès de `base` (ordre du chef `leaderId`) ; false : rien joué (base morte). */
export function playBaseGuard(
	me: Me, base: Entity | undefined, leaderId: number, safe: readonly { readonly x: number; readonly y: number }[] = []
): boolean {
	if (base === undefined || !(base.life > 0) || base.id === me.id) return false
	const done: string[] = []
	// 1. Marche : vers la portée d'un soin si la base est blessée, sinon à `GUARD_DISTANCE` cases.
	const heals = healChips(me)
	const hurt = missing(base) > 0 && heals.length > 0
	// Case sûre visée : libre (ou la mienne), la plus proche de moi, à égalité la plus proche de la base.
	let haven: Cell | null = null
	if (!hurt) {
		for (const at of safe) {
			const cell = Field.cellFromXY(at.x, at.y)
			if (cell === null || cell.obstacle || (cell.entity !== null && cell.entity.id !== me.id)) continue
			if (haven === null || distance(me.cell, cell) < distance(me.cell, haven)
				|| (distance(me.cell, cell) === distance(me.cell, haven) && distance(cell, base.cell) < distance(haven, base.cell))) haven = cell
		}
	}
	const goal = haven
	const arrived = (): boolean => hurt ? heals.some((chip) => me.canUseChip(chip, base))
		: goal !== null ? me.cell.id === goal.id : distance(me.cell, base.cell) <= GUARD_DISTANCE
	let steps = 0
	while (me.mp > 0 && !arrived()) {
		if (!(track(me, "move", null, () => me.moveToward(goal ?? base, 1)) > 0)) break
		steps++
	}
	if (steps > 0) done.push(`move ${steps}${goal === null ? "" : ` to safe cell (${goal.x},${goal.y})`}`)
	// 2. Soins purs : la base, puis moi.
	for (const [target, name] of [[base, `#${base.id}`], [me as Entity, "self"]] as const) {
		for (const chip of heals) {
			const casts = cast(me, chip, target, () => missing(target) > 0)
			if (casts > 0) done.push(`heal:${chip.name} ${name} x${casts}`)
		}
	}
	// 3. Tir sans bouger sur l'ennemi le plus proche que le jeu permet de viser.
	const enemies = aliveEnemies().filter((enemy) => enemy.life > 0).sort((a, b) => distance(me.cell, a.cell) - distance(me.cell, b.cell) || a.id - b.id)
	const weapon = me.weapon
	for (const enemy of enemies) {
		let shots = 0
		while (weapon !== null && shots < MAX_CASTS && enemy.life > 0 && weapon.cost <= me.tp && me.canUseWeapon(enemy)) {
			if (!(track(me, weapon, enemy, () => me.useWeapon(enemy)) > 0)) break
			shots++
		}
		if (shots > 0) done.push(`shot:${weapon!.name} #${enemy.id} x${shots}`)
		for (const chip of me.chips ?? []) {
			if (!chip.features.some((feature) => feature.type === Effect.DAMAGE || feature.type === Effect.POISON)) continue
			const casts = cast(me, chip, enemy, () => enemy.life > 0)
			if (casts > 0) done.push(`shot:${chip.name} #${enemy.id} x${casts}`)
		}
	}
	// 4. Boosts prêts, une fois chacun : le chef, puis l'allié le plus proche, puis moi.
	const science = Number.isFinite(me.science) ? Math.max(0, me.science) : 0
	const friends = Fight.getAllies().filter((ally) => ally.id !== me.id && ally.life > 0)
		.sort((a, b) => Number(b.id === leaderId) - Number(a.id === leaderId) || distance(me.cell, a.cell) - distance(me.cell, b.cell) || a.id - b.id)
	for (const chip of me.chips ?? []) {
		if (currentCooldownOf(chip) !== 0 || chip.cost > me.tp) continue
		const onAlly = boostItemsOf(chip, science, allyBits(false)).length > 0
		const target = (onAlly ? friends.find((ally) => me.canUseChip(chip, ally)) : undefined)
			?? (boostItemsOf(chip, science, SELF_LEEK).length > 0 && me.canUseChip(chip, me) ? me as Entity : undefined)
		if (target === undefined) continue
		if (track(me, chip, target, () => me.useChip(chip, target)) > 0) done.push(`boost:${chip.name} ${target.id === me.id ? "self" : `#${target.id}`}`)
	}
	log(() => `[Team] guard: base #${base.id} (order of leader #${leaderId}, book skipped for operations), distance ${distance(me.cell, base.cell)}: ` +
		`${done.length === 0 ? "hold" : done.join(", ")}`, LOG_CONTEXT.STRATEGY, { essential: true })
	return true
}
