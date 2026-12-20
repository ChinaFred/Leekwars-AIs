// @version:5.8
// file version: 2
import { isLaser } from "../Context/LaserLine.js"
import { selfHitRadius, toCandidate } from "../Context/ShotPlan.js"
import { computeReachableCells } from "../Context/ReachableCells.js"
import { track } from "../Context/StagnationTracker.js"
import { netDamage } from "./TacticalScore.js"

/** Actions au plus de la suite de tirs d'un plan B (une par passage). */
export const FOLLOW_UP_ACTIONS = 12
/** Paires (item, cible) dont un passage lit les cases de tir (`Fight.weaponCells`, `Fight.chipCells`) quand rien ne porte d'ici. */
export const FOLLOW_UP_CELL_READS = 6
/** Cibles, les plus proches d'abord, dont un passage cherche une case de tir. */
export const FOLLOW_UP_MOVE_TARGETS = 3

/** Coup retenu par un passage de la suite : l'item, sa cible, la case de tir, ses PM et la valeur par PT dépensé. */
interface FollowUpShot {
	item: Weapon | Chip
	weapon: boolean
	target: Entity
	cell: Cell | null
	mp: number
	perTp: number
}

const distance = (a: Cell, b: Cell): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/**
 * SUITE DES TIRS DU PLAN B. Le plan de secours (`ReservePlan.ts`) choisit un seul coup : une arme jusqu'à son maximum d'utilisations, ou
 * une puce. Avec beaucoup de PT, il en laissait la plupart : GrosPoivreau, colosse du 20 décembre 2026 (48 à 80 PT, 17 ennemis, carte de
 * danger coupée à presque chaque tour, donc plan B), dépensait 12 PT sur 48 à 64. La suite dépense les PT restants sur les ennemis : à
 * chaque passage, un coup parmi toutes mes armes et puces offensives (changement d'arme compris), depuis ma case ; si rien ne porte d'ici
 * et qu'il me reste des PM, parmi les cases de tir lues pour la cible du coup principal et les ennemis les plus proches
 * (`FOLLOW_UP_CELL_READS` lectures au plus), puis je m'y rends. Les tirs sont concentrés : la cible du coup principal (`focus`) d'abord,
 * puis l'ennemi qui a le moins de vie ; à cible égale, le moins de PM puis les plus grands dégâts nets par PT. Elle s'arrête quand aucun coup n'est possible et garde
 * `keepTp` PT pour les soins et boucliers que le plan B a déjà retenus ; les PM qu'elle laisse servent au repli du plan B. Comme le coup
 * principal du plan B, elle ne mesure pas les alliés pris dans une zone ; elle écarte le laser (son bilan d'alliés est propre au coup
 * principal) et une zone qui me toucherait. Un refus du jeu écarte l'item pour le tour. `targets` : cibles du livre (sans les invocations
 * qui ne m'ont jamais touché). `budget` : réserve d'opérations, lue avant chaque lecture et chaque action ; `announce` journalise chaque
 * action avant de la jouer. Le plan B ne la lance que si son coup choisi a été joué jusqu'au bout, sans refus ni déplacement subi. Rend le
 * nombre d'actions jouées.
 */
export function spendLeftoverTp(me: Me, targets: readonly Entity[], keepTp: number, budget: () => boolean, focus: Entity | null,
	announce: (phase: string, details: () => unknown) => void = () => {}, note: (text: () => string) => void = () => {}): number {
	const refused = new Set<Weapon | Chip>()
	let played = 0
	const offensive = (item: Weapon | Chip, weapon: boolean, target: Entity): number => {
		const candidate = toCandidate(item, !weapon, me.strength)
		return candidate === null ? 0 : Math.min(target.life, netDamage(candidate, target))
	}
	// Concentration (demande de l'éleveur du 20 décembre 2026) : la cible du coup principal d'abord, puis l'ennemi qui a le moins de vie.
	const rank = (target: Entity): number => target === focus ? -1 : target.life
	const before = (a: FollowUpShot, b: FollowUpShot | null): boolean => b === null || rank(a.target) < rank(b.target) ||
		(rank(a.target) === rank(b.target) && (a.mp < b.mp || (a.mp === b.mp && a.perTp > b.perTp)))
	const costOf = (item: Weapon | Chip, weapon: boolean): number => item.cost + (weapon && me.weapon !== item ? 1 : 0)
	const usable = (item: Weapon | Chip, weapon: boolean, free: number): boolean => !refused.has(item) && item.cost > 0 &&
		costOf(item, weapon) <= free && (weapon ? !isLaser(item as Weapon) : (item as Chip).currentCooldown === 0)
	for (let pass = 0; pass < FOLLOW_UP_ACTIONS && me.life > 0; pass++) {
		if (!budget()) { note(() => "follow-up: operations reserve; stop"); break }
		const free = me.tp - keepTp
		let best: FollowUpShot | null = null
		const items: Array<{ item: Weapon | Chip; weapon: boolean }> = [
			...me.chips.map((item) => ({ item, weapon: false })), ...me.weapons.map((item) => ({ item, weapon: true }))
		].filter(({ item, weapon }) => usable(item, weapon, free))
		const living = targets.filter((target) => target.life > 0 && target.cell !== null && target.cell !== undefined)
		for (const target of living) {
			const away = distance(me.cell, target.cell)
			for (const { item, weapon } of items) {
				if (away <= selfHitRadius(item as Chip)) continue
				if (weapon ? !me.canUseWeapon(target, item as Weapon) : !me.canUseChip(item as Chip, target)) continue
				const perTp = offensive(item, weapon, target) / costOf(item, weapon)
				const shot: FollowUpShot = { item, weapon, target, cell: null, mp: 0, perTp }
				if (perTp > 0 && before(shot, best)) best = shot
			}
		}
		// Rien ne porte d'ici : les cases de tir des ennemis les plus proches, les coups les plus rentables d'abord.
		if (best === null && me.mp > 0 && budget()) {
			const reachable = computeReachableCells(me, me.mp)
			const near = [...living].sort((a, b) => (a === focus ? -1 : 0) - (b === focus ? -1 : 0) ||
				distance(me.cell, a.cell) - distance(me.cell, b.cell)).slice(0, FOLLOW_UP_MOVE_TARGETS)
			const pairs = near.flatMap((target) => items.map(({ item, weapon }) =>
				({ item, weapon, target, perTp: offensive(item, weapon, target) / costOf(item, weapon) })))
				.filter((pair) => pair.perTp > 0).sort((a, b) => rank(a.target) - rank(b.target) || b.perTp - a.perTp).slice(0, FOLLOW_UP_CELL_READS)
			for (const pair of pairs) {
				if (!budget()) break
				const cells = pair.weapon ? Fight.weaponCells(pair.target, pair.item as Weapon) : me.chipCells(pair.item as Chip, pair.target)
				let cell: Cell | null = null
				let mp = Number.POSITIVE_INFINITY
				for (const candidate of cells) {
					const cost = reachable.costTo(candidate)
					if (cost === null || cost >= mp || distance(candidate, pair.target.cell) <= selfHitRadius(pair.item as Chip)) continue
					cell = candidate
					mp = cost
				}
				if (cell === null) continue
				const shot: FollowUpShot = { ...pair, cell, mp }
				if (before(shot, best)) best = shot
			}
		}
		const shot = best as FollowUpShot | null
		if (shot === null) { note(() => `follow-up: no shot; PT ${me.tp}, kept ${keepTp}, PM ${me.mp}`); break }
		if (!budget()) break
		if (shot.cell !== null) {
			const before = me.mp
			announce("follow-up move", () => ({ to: { x: shot.cell!.x, y: shot.cell!.y }, mpCost: shot.mp, for: shot.item.name }))
			if (!budget()) break
			track(me, "move", null, () => me.moveToward(shot.cell!, shot.mp))
			note(() => `follow-up: move ${before - me.mp} PM toward (${shot.cell!.x},${shot.cell!.y}) for ${shot.item.name}`)
			if (me.cell.x !== shot.cell.x || me.cell.y !== shot.cell.y) { refused.add(shot.item); continue }
		}
		const tpBefore = me.tp
		let result: number
		if (shot.weapon) {
			const weapon = shot.item as Weapon
			if (me.weapon !== weapon) {
				announce("follow-up equipment", () => ({ weapon: weapon.name, tpCost: 1 }))
				if (!budget()) break
				track(me, "equip", null, () => me.setWeapon(weapon))
			}
			if (me.weapon === weapon) announce("follow-up weapon shot", () => ({ weapon: weapon.name, target: shot.target.id, tpCost: weapon.cost }))
			result = me.weapon === weapon ? track(me, weapon, shot.target, () => me.useWeapon(shot.target)) : 0
		} else {
			const chip = shot.item as Chip
			announce("follow-up chip", () => ({ chip: chip.name, target: shot.target.id, tpCost: chip.cost }))
			result = track(me, chip, shot.target, () => me.useChip(chip, shot.target))
		}
		note(() => `follow-up: ${shot.item.name} > #${shot.target.id}; result ${result}; PT ${me.tp}`)
		if (result > 0) played++
		else refused.add(shot.item)
		// Une action jouée coûte toujours des PT : sans dépense, la boucle s'arrête (garde contre un état que le jeu ne met pas à jour).
		if (result > 0 && me.tp >= tpBefore) break
	}
	return played
}
