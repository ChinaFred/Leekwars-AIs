// @version:5.8
// file version: 1
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { guarded } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { electLeader, teamMembers } from "./TeamRoles.js"

const FILE = "src/Team/BulbTurn.ts"

/** Actions par tour au plus (borne dure : un échec répété du moteur ne boucle jamais). */
const MAX_ACTIONS = 8

function distance(a: Cell, b: Cell): number {
	return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/**
 * Ennemi visé par le bulbe : celui que le chef menace en premier, soit le plus proche du chef (à égalité le plus
 * petit `id`). Sans chef vivant, le plus proche du bulbe. Le chef ne communique pas sa cible (messages non confirmés) :
 * c'est une approximation, à remplacer par l'ordre du chef quand le protocole sera connu.
 */
export function focusEnemy(from: Cell, enemies: readonly Entity[]): Entity | null {
	let best: Entity | null = null
	let bestDistance = Number.POSITIVE_INFINITY
	for (const enemy of enemies) {
		const d = distance(from, enemy.cell)
		if (d < bestDistance || (d === bestDistance && best !== null && enemy.id < best.id)) {
			best = enemy
			bestDistance = d
		}
	}
	return best
}

function damages(chip: Chip): boolean {
	return chip.features.some((feature) => feature.type === Effect.DAMAGE)
}

/** Frappe la cible tant que c'est possible (puces de dégâts prêtes, puis arme) ; renvoie vrai si une action a eu lieu. */
function strike(me: Me, target: Entity, budget: { left: number }): boolean {
	let acted = false
	while (budget.left > 0 && me.tp > 0 && target.life > 0) {
		budget.left--
		const chip = me.chips.find((candidate) => damages(candidate) && candidate.currentCooldown === 0 &&
			candidate.cost <= me.tp && me.canUseChip(candidate, target))
		if (chip !== undefined) {
			me.useChip(chip, target)
			acted = true
			continue
		}
		if (me.weapon !== null && me.canUseWeapon(target)) {
			me.useWeapon(target)
			acted = true
			continue
		}
		break
	}
	return acted
}

/**
 * Tour du bulbe : il suit le chef élu (`TeamRoles.ts`), attaque l'ennemi `focusEnemy` de ce chef, s'approche s'il ne peut
 * pas encore le frapper, puis frappe. Il ne soigne pas, ne se protège pas et ne planifie pas : un bulbe a peu de PT et de
 * puces, ce premier jeu est volontairement simple. Un bulbe qui ne reconnaît pas de chef joue pour lui-même.
 */
export function playBulbTurn(): void {
	guarded(FILE, "playBulbTurn", () => {
		const me = Fight.me
		const enemies = aliveEnemies()
		const leaderId = electLeader(teamMembers())
		const leader = leaderId === null ? undefined : Fight.getAllies().find((ally) => ally.id === leaderId)
		const target = focusEnemy((leader ?? me).cell, enemies)
		log(() => `[Team] bulb #${me.id}: leader #${leaderId ?? "none"}, target #${target?.id ?? "none"}`, LOG_CONTEXT.STRATEGY)
		if (target === null) return
		const budget = { left: MAX_ACTIONS }
		if (strike(me, target, budget)) return
		if (me.mp > 0) {
			me.moveToward(target)
			strike(me, target, budget)
		}
	})
}
