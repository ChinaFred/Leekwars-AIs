// @version:5.8
// file version: 29
import { DEPLOYED_VERSION } from "../DEPLOYED.js"
import { springChestTrap } from "./ChestTrap.js"
import { equipOpeningWeapon } from "./OpeningWeapon.js"
import { planAct } from "./PlanActScenario.js"
import { greetOnce, startTurnSpeech, tellLeekLife } from "./TurnSpeech.js"
import { enemyMemory, mpBoostCandidate, mpZoneFor, observeTurn, recordMyTurnEnd, stagnation } from "./TurnObservation.js"
import { actionHistory } from "../Classes/Context/StagnationTracker.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { passiveApproach } from "../Classes/Plannification/PassiveApproach.js"
import { StandoffTracker } from "../Classes/Plannification/BookStandoff.js"
import { livingTargets } from "../Classes/Context/Targets.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import type { TacticalPlan } from "../Classes/Plannification/TacticalTypes.js"
import { guarded, logTurnOperations, logTurnRam, noteLeekTurnEnd, withErrorReporting } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { armAllyPlansReserve } from "../Team/AllyPlanReserve.js"
import { playBulbTurn } from "../Team/BulbTurn.js"
import { followerPlanning, planForAllies } from "../Team/TeamPlans.js"
import { issueOrders, publishOrders } from "../Team/TeamOrders.js"
import { exchangeProfiles } from "../Team/TeamProfiles.js"
import { electLeader, isAllySummon, teamMembers } from "../Team/TeamRoles.js"

/** Compteur de duel (`BookStandoff.ts`) : nourri à chaque tour, lu par le faisceau. */
const standoff = new StandoffTracker()

const FILE = "src/Brain/BookTurn.ts"

function operations(): number {
	return typeof System === "undefined" ? 0 : System.operations
}

/**
 * Tour de l'IA principale (appelé par `turn()` de `Main/Kassbi_Book.ts` avec son profil et celui de ses bulbes) : le plan du
 * tour est décidé par LECTURE de la table de combos (`CombatBook.ts`, `BookPlanner.ts`) : cases de tir par index, boost de force
 * par facteur, puis exécution par `executeTacticalPlan`. Le plan est un faisceau de 5 enchaînements sur 2 à 3 tours
 * (`BookBeam.ts`) ; seul le tour 1 du meilleur est exécuté, même vide (attendre est un verdict du score). Sans faisceau (données
 * absentes ou périmées, budget coupé, exception) ou si le laser écarte tous ses plans, le plan conjoint gelé (`planAct`) joue.
 * Paroles en fin de tour, avec les PT restants : salutation (une fois, 1 PT, reportée sans PT), puis récit du poireau (choisi par
 * son nom). Les opérations de chaque phase sont journalisées (`[Book]`, `[Observe] ops`) ; en fin de tour, les lignes
 * `Operations:` puis `RAM:` (`Toolbox/Debug.ts`).
 * Équipe (`Team/`) : le chef élu publie en fin de tour la cible de son plan (`TeamOrders.ts`) ; un suiveur ne vise que la cible
 * désignée quand il peut la toucher ce tour. Le soin d'un poireau allié est une option du livre (`BookOptions.allies`), comme mon
 * propre soin : le score le compare aux tirs. Chaque poireau annonce ses poids à l'équipe et garde ceux annoncés par les autres
 * (`Team/TeamProfiles.ts`). En fin de tour, le chef calcule aussi un plan pour chacun de ses bulbes et le lui envoie
 * (`Team/TeamPlans.ts`). Un poireau suiveur ne reçoit ni ne lit de plan : il cherche le sien à chaque tour, sur l'état réel, avec
 * la cible désignée. Seul, Kassbi n'a pas d'allié : jeu inchangé.
 */
export function playBookTurn(leekProfile: LeekProfile, bulbProfile: LeekProfile): void {
	withErrorReporting(FILE, "turn", () => {
		const me = Fight.me
		log(`\n=== KASSBI BOOK TURN START ===`, LOG_CONTEXT.SYSTEM)
		if (Fight.turn === 1) {
			log(`Version : ${DEPLOYED_VERSION}`, LOG_CONTEXT.SYSTEM)
		}
		startTurnSpeech()
		// Chef élu ce tour (règle déterministe sur l'état visible) : avant toute recherche, car s'il a un bulbe allié vivant sa recherche
		// (carte de danger, boost de PM, livre, plan B) s'arrête à `SEARCH_GLOBAL` moins la réserve de ses plans d'alliés.
		const leaderId = guarded(FILE, "electLeader", () => electLeader(teamMembers()))
		const leading = leaderId === null || leaderId === me.id
		guarded(FILE, "allyPlansReserve", () => armAllyPlansReserve(me, leading))
		// Avant `observeTurn` : il ouvre le tour dans l'historique, `lastDealt` serait alors celui du tour qui commence (0).
		const dealtLastTurn = actionHistory.lastDealt
		observeTurn(me)
		// PM du tour avant toute dépense, et plan du livre : lus en fin de tour par `equipOpeningWeapon`.
		const mpStart = me.mp
		let plan: TacticalPlan | null = null
		// Un seul tir sur le coffre contesté (il se réveille), puis le plan normal joue avec les PT restants.
		springChestTrap(me)
		// `hitMe` : règle des cibles (`livingTargets`) commune au livre, au plan conjoint, au plan B et à l'approche passive.
		const hitMe = (id: number): boolean => enemyMemory.mayHaveHitMe(id)
		const context = {
			reachable: enemyMemory.getReachable(me.id), threat: enemyMemory.getThreatMap(), stagnation,
			mpBoost: mpBoostCandidate(me), mpZone: mpZoneFor(me), hitMe
		}
		// Duel compté sur les cibles : les PV d'un bulbe qui n'a jamais pu me toucher masqueraient une baisse réelle des PV du poireau.
		guarded(FILE, "standoff", () => standoff.observe(Fight.turn, me.life, livingTargets(hitMe).targets, dealtLastTurn))
		// Équipe : profils annoncés lus et le mien annoncé (chef comme suiveur) ; un suiveur lit l'ordre de cible, jamais un plan du
		// chef (`team.plan` reste null : approche passive puis livre à chaque tour, sur l'état réel).
		guarded(FILE, "exchangeProfiles", () => exchangeProfiles(me, leekProfile))
		const team = leading ? null : guarded(FILE, "followerPlanning", () => followerPlanning(me, leaderId, context.reachable, false, false))
		const before = operations()
		// Cycle sans action (`PASSIVE_APPROACH_TURNS` tours passifs) : approche d'abord, sans recherche du livre.
		const approach: TacticalPlan | null = team?.plan ? null : guarded(FILE, "passiveApproach", () => passiveApproach(me, context))
		plan = team?.plan ?? approach ?? guarded(FILE, "planWithBook", () => planWithBook(me, context, leekProfile, {
			standoff, stanceOf: (id) => enemyMemory.stanceOf(id)?.stance ?? "unknown", approaching: (id) => enemyMemory.stanceOf(id)?.approaching ?? true,
			retreating: (id) => enemyMemory.stanceOf(id)?.retreating ?? false, healOf: (id) => enemyMemory.expectedHeal(id),
			healCastsOf: (id) => enemyMemory.healCasts(id),
			focus: team?.focus, allies: Fight.getAllies().filter((ally) => ally.id !== me.id && !isAllySummon(ally)),
			bulbProfile
		}))
		log(() => `[Book] planning ops: ${operations() - before}, plan ${plan === null ? "none" : team?.plan ? "leader plan" : approach !== null ? "passive approach" : "found"}`, LOG_CONTEXT.OPERATIONS)
		const searchEnd = operations()
		if (plan !== null) {
			// IA du bulbe qu'invoquerait le plan (`plan.summon`, dernière action) : rejouée à chacun de ses tours, avec le profil des bulbes.
			executeTacticalPlan(me, plan, () => playBulbTurn(bulbProfile))
			// Arrivé dans une zone de tir avec des PT : tir par le plan conjoint (cartes du tour périmées : plan B), mêmes cibles. Seule la
			// carte de danger du tour reste valable (elle ne dépend pas de ma case) : le plan B la lit, avec l'état où l'approche l'a vue.
			if (approach !== null && approach.stagnation?.walkAfter === 0 && me.tp > 0) {
				const startThreat = context.threat !== null && approach.state ? { threat: context.threat, state: approach.state } : undefined
				planAct(me, leekProfile, { reachable: null, threat: null, startThreat, hitMe })
			}
		}
		else planAct(me, leekProfile, context)
		// L'invocation d'un bulbe est une action du plan du livre (`BookSummon.ts`) : jamais hors plan, ni au repli.
		equipOpeningWeapon(me, plan, mpStart)
		// Mon tour est clos AVANT les ordres et les plans d'alliés (qui vont jusqu'à `TEAM_PLANS`) : si la limite d'opérations du moteur
		// tombe pendant un plan d'allié, mes PV de fin de tour, l'historique et les paroles sont déjà faits.
		recordMyTurnEnd(me)
		actionHistory.end()
		// Après l'historique : les PT restants sont ceux que le plan n'a pas utilisés. La salutation passe la première (`say` coûte 1 PT).
		guarded(FILE, "greeting", () => greetOnce(me))
		guarded(FILE, "tellLeekLife", () => tellLeekLife(me, leekProfile.storyOf(me.name)))
		// Chef : la cible de son plan devient l'ordre de l'équipe (bulbes : tableau du module ; poireaux : message).
		if (leading) {
			const issued = guarded(FILE, "publishOrders", () => {
				const { orders, source } = issueOrders(me, plan?.target ?? null)
				publishOrders(orders, source)
				return orders
			})
			// Chef : un plan pour chaque bulbe allié (profil des bulbes), envoyé (tableau et message), avec les opérations qui restent
			// (`Team/TeamPlans.ts`) ; l'exécution de mon plan et la clôture du tour (depuis la fin de ma recherche) comptent dans la
			// réserve du tour suivant.
			guarded(FILE, "planForAllies", () => planForAllies(me, bulbProfile, issued?.focus ?? null, plan === null ? 0 : operations() - searchEnd))
		}
		log(`=== KASSBI BOOK TURN END ===\n`, LOG_CONTEXT.SYSTEM)
		// Fin de mon tour, lue par la ligne `[Bulb] … ops` de mes bulbes (`leader ended at`).
		noteLeekTurnEnd()
		logTurnOperations()
		logTurnRam()
	})
}
