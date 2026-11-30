// @version:5.8
// file version: 13
import { enemyModelOptions, observeForBulb, teamTargetRule } from "../Brain/TurnObservation.js"
import { planAct } from "../Brain/PlanActScenario.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import { bulbThreatMapFraction } from "../Toolbox/Budgets.js"
import { guarded, logBulbOperations, readOperations } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { releaseAllyPlansReserve } from "./AllyPlanReserve.js"
import { followerTarget, receiveLeaderPlan } from "./TeamPlans.js"
import { electLeader, isAllySummon, teamMembers } from "./TeamRoles.js"

const FILE = "src/Team/BulbTurn.ts"

/**
 * Tour du bulbe, fonction passée à `me.summon` (`BulbSummoning.ts`) avec le profil des bulbes : elle s'exécute dans le module de
 * l'invocateur. Même logique qu'un poireau suiveur : plan du chef d'abord (`TeamPlans.ts`, lu sur le tableau de l'invocateur ou
 * par message), exécuté s'il vaut encore, sinon sa cible guide son propre livre ; sans plan : ordre du chef (cible désignée, lue sur le tableau de l'invocateur,
 * `TeamOrders.ts`), puis le livre (`planWithBook`) avec SES poids (`BULB_WEIGHTS`, soutien qui frappe), qui choisit entre frapper, se
 * soigner et soigner un poireau allié ; exécution par `executeTacticalPlan`. Sans plan du livre : plan B (`planAct`). Le bulbe
 * n'est jamais chef, ne publie pas d'ordre et n'invoque pas. Observation légère (`observeForBulb`), faite seulement quand il cherche
 * lui-même (plan du chef absent ou périmé) : la mémoire est celle de l'invocateur. Il partage le module du chef, donc la réserve des
 * plans d'alliés (`AllyPlanReserve.ts`) : il ne planifie pour personne, elle est levée avant sa recherche. Son compteur ne repart pas
 * de zéro (moteur : opérations hôte du chef et des bulbes précédents de la manche) : le plafond de sa carte est relatif à son entrée
 * (`bulbThreatMapFraction`) ; le plafond global, la garde d'exécution et le livre (compté depuis son entrée) restent tels quels.
 */
export function playBulbTurn(profile: LeekProfile): void {
	releaseAllyPlansReserve()
	// Compteur à l'entrée : le report hôte de l'invocateur et des bulbes précédents (instructions remises à zéro), lu après la levée de la
	// réserve (une affectation) pour que toute lecture du tour voie le plafond de base ; ligne `[Bulb] … ops` écrite même si le tour lève.
	const entry = readOperations()
	try {
		guarded(FILE, "playBulbTurn", () => {
			const me = Fight.me
			// Le bulbe ne peut être chef, même si le jeu ne le marque pas comme invocation.
			const leaderId = electLeader(teamMembers().map((member) => member.id === me.id ? { ...member, summon: true } : member))
			// Plan du chef d'abord : s'il se lie, il est exécuté sans observation (ni zone ni carte lues ; le compteur reporté au bulbe
			// suivant de la manche en est allégé). Sinon seulement, observation puis cible, qui lit la zone atteignable.
			const leader = leaderId === null ? null : guarded(FILE, "receiveLeaderPlan", () => receiveLeaderPlan(me, leaderId, true))
			if (leader?.plan) {
				log(() => `[Team] bulb #${me.id}: leader #${leaderId}, leader plan`, LOG_CONTEXT.STRATEGY)
				executeTacticalPlan(me, leader.plan)
				return
			}
			const max = typeof System === "undefined" ? Number.POSITIVE_INFINITY : System.maxOperations
			const context = { ...observeForBulb(me, bulbThreatMapFraction(entry, max)), hitMe: teamTargetRule }
			const focus = leader === null ? undefined
				: guarded(FILE, "followerTarget", () => followerTarget(me, leaderId!, leader.intent, context.reachable, true)) ?? undefined
			log(() => `[Team] bulb #${me.id}: leader #${leaderId ?? "none"}, focus #${focus ?? "free"}`, LOG_CONTEXT.STRATEGY)
			const plan = guarded(FILE, "planWithBook", () => planWithBook(me, context, profile, {
				...enemyModelOptions(), focus,
				allies: Fight.getAllies().filter((ally) => ally.id !== me.id && !isAllySummon(ally))
			}))
			if (plan !== null) executeTacticalPlan(me, plan)
			else planAct(me, profile, context)
		})
	} finally {
		logBulbOperations(entry)
	}
}
