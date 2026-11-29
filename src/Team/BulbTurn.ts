// @version:5.8
// file version: 5
import { observeForBulb, enemyMemory } from "../Brain/TurnObservation.js"
import { planAct } from "../Brain/PlanActScenario.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import { guarded } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { takeBulbPlan } from "./BulbPlans.js"
import { followerFocus } from "./TeamOrders.js"
import { electLeader, isAllySummon, teamMembers } from "./TeamRoles.js"

const FILE = "src/Team/BulbTurn.ts"

/**
 * Tour du bulbe, fonction passée à `me.summon` (`BulbSummoning.ts`) avec le profil des bulbes : elle s'exécute dans le module de
 * l'invocateur. Plan complet du chef d'abord (`BulbPlans.ts`), exécuté tel quel s'il vaut encore. Sinon, même logique qu'un
 * poireau suiveur : ordre du chef (cible désignée, lue sur le tableau de l'invocateur,
 * `TeamOrders.ts`), puis le livre (`planWithBook`) avec SES poids (profil kamikaze dans `Main/`), qui choisit entre frapper, se
 * soigner et soigner un poireau allié ; exécution par `executeTacticalPlan`. Sans plan du livre : plan B (`planAct`). Le bulbe
 * n'est jamais chef, ne publie pas d'ordre et n'invoque pas. Observation légère (`observeForBulb`) : la mémoire est celle de
 * l'invocateur.
 */
export function playBulbTurn(profile: LeekProfile): void {
	guarded(FILE, "playBulbTurn", () => {
		const me = Fight.me
		const ordered = takeBulbPlan(me)
		log(() => `[Team] bulb #${me.id}: ${ordered.plan !== null ? "executes the leader plan" : `${ordered.reason}, own search`}`, LOG_CONTEXT.STRATEGY)
		if (ordered.plan !== null) {
			executeTacticalPlan(me, ordered.plan)
			return
		}
		// Le bulbe ne peut être chef, même si le jeu ne le marque pas comme invocation.
		const leaderId = electLeader(teamMembers().map((member) => member.id === me.id ? { ...member, summon: true } : member))
		const context = observeForBulb(me)
		const focus = leaderId === null ? undefined
			: guarded(FILE, "followerFocus", () => followerFocus(me, leaderId, context.reachable, true)) ?? undefined
		log(() => `[Team] bulb #${me.id}: leader #${leaderId ?? "none"}, focus #${focus ?? "free"}`, LOG_CONTEXT.STRATEGY)
		const plan = guarded(FILE, "planWithBook", () => planWithBook(me, context, profile, {
			focus, hitMe: (id) => enemyMemory.hasHitMe(id),
			allies: Fight.getAllies().filter((ally) => ally.id !== me.id && !isAllySummon(ally))
		}))
		if (plan !== null) executeTacticalPlan(me, plan)
		else planAct(me, profile, context)
	})
}
