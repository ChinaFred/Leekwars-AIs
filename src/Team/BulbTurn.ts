// @version:5.8
// file version: 3
import { guarded } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { healTeam } from "./TeamHeal.js"
import { designatedFocus, receiveOrders } from "./TeamOrders.js"
import { electLeader, teamMembers } from "./TeamRoles.js"

const FILE = "src/Team/BulbTurn.ts"

/** Actions par tour au plus (borne dure : un échec répété du moteur ne boucle jamais). */
const MAX_ACTIONS = 8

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
 * Tour du bulbe, fonction passée à `me.summon` (`BulbSummoning.ts`) : elle s'exécute dans le module de l'invocateur, donc lit son
 * tableau d'ordres (`TeamOrders.ts`). Il suit le chef élu (`TeamRoles.ts`, le bulbe n'est jamais chef), attaque la cible désignée
 * (ordre du chef, sinon la règle locale : ennemi le plus proche du chef), s'approche s'il ne peut pas encore la frapper, puis frappe.
 * Soin (`TeamHeal.ts`, lui-même ou un poireau allié) : un patient urgent d'abord (il s'en rapproche si besoin), puis, avec les PT
 * restants après ses coups, un blessé que le soin ne gâche pas. Il ne se protège pas et ne planifie pas : peu de PT et de puces.
 */
export function playBulbTurn(): void {
	guarded(FILE, "playBulbTurn", () => {
		const me = Fight.me
		// Le bulbe ne peut être chef, même si le jeu ne le marque pas comme invocation.
		const leaderId = electLeader(teamMembers().map((member) => member.id === me.id ? { ...member, summon: true } : member))
		const leader = leaderId === null ? undefined : Fight.getAllies().find((ally) => ally.id === leaderId)
		const received = receiveOrders(leaderId, true)
		const target = designatedFocus(received?.orders ?? null, leader, me.cell)
		log(() => `[Team] bulb #${me.id}: leader #${leaderId ?? "none"}, target #${target?.id ?? "none"} (${received?.source ?? "local rule"})`,
			LOG_CONTEXT.STRATEGY)
		// Chaque soin est isolé : une erreur n'annule pas les coups du bulbe.
		guarded(FILE, "urgentHeal", () => healTeam(me, { includeSelf: true, urgentOnly: true, move: true }))
		if (target !== null) {
			const budget = { left: MAX_ACTIONS }
			if (!strike(me, target, budget) && me.mp > 0) {
				me.moveToward(target)
				strike(me, target, budget)
			}
		}
		guarded(FILE, "spareHeal", () => healTeam(me, { includeSelf: true, urgentOnly: false, move: false }))
	})
}
