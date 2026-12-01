// @version:5.8
// file version: 20
import { enemyModelOptions, observeForBulb, teamTargetRule } from "../Brain/TurnObservation.js"
import { planAct } from "../Brain/PlanActScenario.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { objectiveOf } from "../Classes/Plannification/BookObjective.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import { bulbThreatMapFraction } from "../Toolbox/Budgets.js"
import { guarded, logBulbOperations, readOperations } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT, setBulbTurnLogging } from "../Toolbox/Logger.js"
import { bulbObjective, objectiveText } from "./BulbObjectives.js"
import { boardOrders, designatedFocus } from "./TeamOrders.js"
import { electLeader, isAllySummon, teamMembers } from "./TeamRoles.js"

const FILE = "src/Team/BulbTurn.ts"

/**
 * Tour du bulbe, fonction passée à `me.summon` (`BulbSummoning.ts`) avec le profil des bulbes : elle s'exécute dans le module de
 * l'invocateur. Comme un poireau suiveur, il cherche son plan à chaque tour, sur l'état réel de son tour (fiche 304, voie A : le chef ne
 * calcule plus de plan pour lui, il n'en lit aucun) : observation légère (`observeForBulb` : zone et carte de danger dans son entrée de la
 * mémoire de l'invocateur), ordre du chef lu sur le tableau du module (`boardOrders` ; cible désignée vivante, sinon règle locale :
 * `designatedFocus`), objectif du tour (`bulbObjective`, fiche 308 : l'action qui vaut le plus selon ses poids, tir sur la cible désignée
 * compris, seulement avec un ordre sur le tableau), puis le livre (`planWithBook`) avec SES poids (`BULB_WEIGHTS`, soutien qui frappe), qui
 * choisit entre frapper, se soigner et soigner ou booster un poireau allié ; l'objectif s'y combine (`BookOptions.order`) : son action vaut
 * `LeekProfile.orderFactor` fois son poids ce tour et, soin ou boost, la marche vise la zone d'où sa puce atteint l'allié. La cible désignée
 * ne filtre plus les cibles du livre (fiche 302) : elle ne pèse que par l'objectif. Sans objectif, le profil seul. Sa case finale paie la
 * perte attendue de ses entités amies sous les coups de zone ennemis qui le visent (`BookOptions.collateral`, fiche 308 : écart aux amis tiré
 * de la zone des items ennemis). Exécution par `executeTacticalPlan`. Sans plan du
 * livre : plan B (`planAct`). Le bulbe n'est jamais chef, ne publie pas d'ordre et n'invoque pas. Son compteur ne repart pas de zéro
 * (moteur : opérations hôte du chef et des bulbes précédents de la manche) : le plafond de sa carte est relatif à son entrée
 * (`bulbThreatMapFraction`) ; le plafond global, la garde d'exécution et le livre (compté depuis son entrée) restent tels quels.
 * Journal réduit (fiche 309, `setBulbTurnLogging`) : seules sortent `[Team] bulb #…`, `[Team] objective #…`, `[Book] chosen`, `[Bulb] … ops`
 * et les erreurs.
 */
export function playBulbTurn(profile: LeekProfile): void {
	setBulbTurnLogging(true)
	// Compteur à l'entrée : le report hôte de l'invocateur et des bulbes précédents (instructions remises à zéro) ; ligne `[Bulb] … ops`
	// écrite même si le tour lève.
	const entry = readOperations()
	try {
		guarded(FILE, "playBulbTurn", () => {
			const me = Fight.me
			// Le bulbe ne peut être chef, même si le jeu ne le marque pas comme invocation.
			const leaderId = electLeader(teamMembers().map((member) => member.id === me.id ? { ...member, summon: true } : member))
			const max = typeof System === "undefined" ? Number.POSITIVE_INFINITY : System.maxOperations
			const context = { ...observeForBulb(me, bulbThreatMapFraction(entry, max)), hitMe: teamTargetRule }
			// Ordre du chef sur le tableau (null : aucun) et sa cible désignée : cible du tir de l'objectif, aucun filtre du livre (fiche 302).
			const designated = leaderId === null ? null : guarded(FILE, "designatedFocus", () => designatedOfTurn(me, leaderId)) ?? null
			const focus = designated?.focus ?? null
			log(() => `[Team] bulb #${me.id}: leader #${leaderId ?? "none"}, focus #${focus?.id ?? "none"}`, LOG_CONTEXT.STRATEGY, { essential: true })
			const allies = Fight.getAllies().filter((ally) => ally.id !== me.id && !isAllySummon(ally))
			const objective = designated === null ? null
				: guarded(FILE, "bulbObjective", () => bulbObjective(me, allies, focus, objectiveOf(profile.weights), profile.allowHealing) ?? "none") ?? null
			log(() => `[Team] objective #${me.id}: ${objective === null ? "none (no order)" : objective === "none" ? "none (no value)" : objectiveText(objective)}`,
				LOG_CONTEXT.STRATEGY, { essential: true })
			// L'objectif se combine avec le profil : son action vaut `orderFactor` fois son poids ce tour, le livre la juge avec les autres.
			const order = objective === null || objective === "none" ? undefined
				: { kind: objective.kind, target: objective.target.id, chip: objective.chip, factor: profile.orderFactor }
			const plan = guarded(FILE, "planWithBook", () => planWithBook(me, context, profile, {
				...enemyModelOptions(), allies, collateral: true, ...(order === undefined ? {} : { order })
			}))
			if (plan !== null) executeTacticalPlan(me, plan)
			else planAct(me, profile, context)
		})
	} finally {
		logBulbOperations(entry)
		setBulbTurnLogging(false)
	}
}

/**
 * Ordre du tour du bulbe : null sans ordre du chef `leaderId` sur le tableau du module (chef mort, tableau absent ou périmé : pas d'objectif,
 * le profil seul joue) ; sinon `focus`, cible du tir de son objectif (`BulbObjectives.ts`) : celle de l'ordre si elle vit, sinon la règle
 * locale (`designatedFocus`), null sans ennemi.
 */
function designatedOfTurn(me: Me, leaderId: number): { readonly focus: Entity | null } | null {
	const orders = boardOrders(leaderId)
	if (orders === null) return null
	return { focus: designatedFocus(orders, Fight.getAllies().find((ally) => ally.id === leaderId), me.cell) }
}
