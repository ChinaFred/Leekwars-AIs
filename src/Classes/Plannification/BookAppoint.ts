// @version:5.8
// file version: 1
import { areaOffsets, launchAllowed } from "../Context/ItemReach.js"
import { infoOf } from "../Context/ShotPlan.js"
import { isChest, isSummon, isTurret } from "../Context/Targets.js"
import type { TurnStep } from "./BeamTypes.js"
import type { BookItem } from "./BookItem.js"
import type { CombatBook } from "./CombatBook.js"

/**
 * Entrave d'appoint : les PT que le plan retenu laisse (ni tir, ni soin, ni invocation ne les prend) lancent ses puces d'entrave sans dégât
 * (`CombatBook.bindLeek` : PT, PM, force, magie ou vie max ôtés, Tranquillisant, Ralentissement, Altération) depuis la case de tir, après les
 * tirs et avant le repli (`TacticalExecution.ts`). Le plan ne change pas : ni sa case, ni ses tirs, ni son repli, ni son score ; des PT
 * laissés ne valent rien pour le score, et une entrave ne lui coûte rien (aucune zone sur un ami ni sur moi).
 * Mesure (tournoi d'IA, manche Guerre du 18 décembre 2026, 478 combats à 8 contre 8, chaque tour entravé comparé aux tours voisins du même
 * poireau) : 2 PT ôtés coûtent 15 à 25 % des dégâts du tour d'un poireau de force ou d'un tank, et 20 à 50 % des soins d'un soigneur ; 1 PT
 * ôté ne se voit pas ; 1 PM ôté ne se voit pas dans les dégâts. D'où l'ordre des puces : PT, puis vie max, puis PM, puis le reste.
 * Cible : celle du plan si ses tirs ne la tuent pas, sinon (ou sans tir) le poireau ennemi le plus proche de la case de tir qu'une puce
 * atteint ; jamais une invocation, une tourelle ni un coffre. Vie max ôtée seule : sur une cible blessée (le moteur la plafonne à ses PV
 * manquants). Pas avec une suite sur un 2e ennemi, ni dans un tour qui gagne le combat.
 */
export interface Appoint {
	readonly target: Entity
	/** Un élément par lancer, dans l'ordre joué. */
	readonly chips: readonly Chip[]
}

/** Rang d'une entrave d'appoint : PT, vie max, PM, puis le reste (force, magie, sagesse, arme). */
function rankOf(item: BookItem): number {
	const shackles = item.shackles ?? []
	return shackles.some((step) => step.stat === "tp") ? 0 : item.nova !== undefined ? 1 : shackles.some((step) => step.stat === "mp") ? 2 : 3
}

const leek = (entity: Entity): boolean => !isSummon(entity) && !isTurret(entity) && !isChest(entity)

/**
 * Entraves d'appoint de l'étape retenue `step` (tour joué), ou null. `enemies` : ennemis du tour réel ; `friends` : entités vivantes de mon
 * camp, sans moi ; `sees` : ligne de vue entre deux cases ; `reserve` : PT à garder (arme à équiper au tour 1, `OpeningWeapon.ts`).
 */
export function appointOf(
	book: CombatBook, step: TurnStep, enemies: readonly Entity[], friends: readonly Entity[], sees: (from: Cell, to: Cell) => boolean, reserve = 0
): Appoint | null {
	const bits = book.bindLeek
	const tp = Math.floor(step.plan.state.tp + step.tpGain - step.tpUsed - reserve)
	if (bits === 0 || !(tp > 0) || step.follow !== null || step.outcome.won) return null
	const ready: Array<{ index: number; item: BookItem; chip: Chip; rank: number }> = []
	book.items.forEach((item, index) => {
		if ((bits & (1 << index)) === 0 || item.isWeapon || item.ref === undefined || item.cost > tp || step.combo.items.includes(index)) return
		const chip = item.ref as Chip
		if (chip.currentCooldown === 0) ready.push({ index, item, chip, rank: rankOf(item) })
	})
	if (ready.length === 0) return null
	ready.sort((a, b) => a.rank - b.rank || a.index - b.index)
	const shot = step.shotCell
	const span = (cell: Cell): number => Math.abs(cell.x - shot.x) + Math.abs(cell.y - shot.y)
	const hit = step.target?.enemy ?? null
	const others = enemies.filter((enemy) => enemy.life > 0 && enemy !== hit && leek(enemy)).sort((a, b) => span(a.cell) - span(b.cell) || a.id - b.id)
	const targets = hit !== null && hit.life > 0 && !step.outcome.kills && leek(hit) ? [hit, ...others] : others
	for (const target of targets) {
		const at = target.cell
		const dx = at.x - shot.x
		const dy = at.y - shot.y
		// PV manquants de la cible après mes tirs : plafond de la vie max qu'une puce lui ôte.
		const missing = target.maxLife - target.life + (target === hit ? step.outcome.damage : 0)
		let seen: boolean | null = null
		let left = tp
		const chips: Chip[] = []
		for (const { item, chip } of ready) {
			if (item.cost > left) continue
			if (item.shackles === undefined && !(missing > 0)) continue
			const info = infoOf(chip)
			if (!launchAllowed(info, dx, dy)) continue
			// Zone de la puce autour de la cible : ni moi (sur la case de tir), ni un ami dedans.
			const offsets = areaOffsets(info.area)
			const covers = (cell: Cell): boolean => offsets.some(([ox, oy]) => cell.x === at.x + ox && cell.y === at.y + oy)
			if (offsets.length > 0 && (covers(shot) || friends.some((friend) => friend.life > 0 && covers(friend.cell)))) continue
			if (info.needsLos && !(seen ??= sees(shot, at))) continue
			// Cumulable (ou vie max, qui s'ajoute) : autant de lancers que permis ; sinon un seul, le suivant remplacerait le premier.
			const stacks = item.nova !== undefined || item.shackles!.some((step) => step.stacks)
			const casts = Math.min(stacks ? item.uses : 1, Math.floor(left / item.cost))
			for (let cast = 0; cast < casts; cast++) chips.push(chip)
			left -= casts * item.cost
		}
		if (chips.length > 0) return { target, chips }
	}
	return null
}

/** Ligne du journal : `[Book] appoint: tranquilizer + slow_down x2 on #12 (9 TP left by the plan)`. */
export function appointLine(appoint: Appoint, step: TurnStep): string {
	const counts = new Map<Chip, number>()
	for (const chip of appoint.chips) counts.set(chip, (counts.get(chip) ?? 0) + 1)
	const names = [...counts].map(([chip, count]) => count > 1 ? `${chip.name} x${count}` : chip.name).join(" + ")
	return `[Book] appoint: ${names} on #${appoint.target.id} (${step.plan.state.tp + step.tpGain - step.tpUsed} TP left by the plan)`
}
