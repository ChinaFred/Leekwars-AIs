// @version:5.8
// file version: 16
import { DEPLOYED_VERSION } from "../DEPLOYED.js"
import { springChestTrap } from "../Brain/ChestTrap.js"
import { equipOpeningWeapon } from "../Brain/OpeningWeapon.js"
import { planAct } from "../Brain/PlanActScenario.js"
import { greetOnce, startTurnSpeech, tellLeekLife } from "../Brain/TurnSpeech.js"
import { enemyMemory, mpBoostCandidate, mpZoneFor, observeTurn, recordMyTurnEnd, stagnation } from "../Brain/TurnObservation.js"
import { actionHistory } from "../Classes/Context/StagnationTracker.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { passiveApproach } from "../Classes/Plannification/PassiveApproach.js"
import { StandoffTracker } from "../Classes/Plannification/BookStandoff.js"
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import type { TacticalPlan } from "../Classes/Plannification/TacticalTypes.js"
import { guarded, logTurnOperations, withErrorReporting } from "../Toolbox/Debug.js"
import { initLeekLogging, log, LogConfig, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Configuration de journalisation de mon poireau : tous les contextes actifs sauf les trois zones affichées
 * (`ACCESSIBLE_ZONE`, `DANGER_ZONE`, `TARGET_ZONE`) : la zone visée coûte 290k à 690k ops par tour. Les réactiver
 * pour une mise au point.
 */
export const leekLogConfig = new LogConfig({
	[LOG_CONTEXT.ACCESSIBLE_ZONE]: false,
	[LOG_CONTEXT.DANGER_ZONE]: false,
	[LOG_CONTEXT.TARGET_ZONE]: false
})
initLeekLogging(leekLogConfig)

/** Profil : l'agressivité fixée ici choisit l'objectif du faisceau (`objectiveFor`) et les seuils du repli gelé. */
const leekProfile = new LeekProfile(50)

/** Compteur de duel (`BookStandoff.ts`) : nourri à chaque tour, lu par le faisceau. */
const standoff = new StandoffTracker()

const FILE = "src/Main/Kassbi_Book.ts"

function operations(): number {
	return typeof System === "undefined" ? 0 : System.operations
}

/**
 * Tour de l'IA principale : le plan du tour est décidé par LECTURE de la table de combos (`CombatBook.ts`,
 * `BookPlanner.ts`) : cases de tir par index, boost de force par facteur, puis exécution par `executeTacticalPlan`.
 * Paroles : salutation au tour 1, récit du poireau avec les PT restants. Le plan est un faisceau de 5 enchaînements sur
 * 2 à 3 tours (`BookBeam.ts`), seul le tour 1 du meilleur est exécuté. Sans plan par table (données absentes, budget
 * coupé, aucune action utile), le plan conjoint gelé (`planAct`) joue : un tour n'est jamais perdu. Les opérations de
 * chaque phase sont journalisées (`[Book]`).
 */
export function turn(): void {
	withErrorReporting("src/Main/Kassbi_Book.ts", "turn", () => {
		const me = Fight.me
		log(`\n=== KASSBI BOOK TURN START ===`, LOG_CONTEXT.SYSTEM)
		if (Fight.turn === 1) {
			log(`Version : ${DEPLOYED_VERSION}`, LOG_CONTEXT.SYSTEM)
		}
		startTurnSpeech()
		guarded(FILE, "greeting", () => greetOnce(me))
		// Avant `observeTurn` : il ouvre le tour dans l'historique, `lastDealt` serait alors celui du tour qui commence (0).
		const dealtLastTurn = actionHistory.lastDealt
		observeTurn(me)
		// PM du tour avant toute dépense, et plan du livre : lus en fin de tour par `equipOpeningWeapon`.
		const mpStart = me.mp
		let plan: TacticalPlan | null = null
		// Un seul tir sur le coffre contesté (il se réveille), puis le plan normal joue avec les PT restants.
		springChestTrap(me)
		const context = {
			reachable: enemyMemory.getReachable(me.id), threat: enemyMemory.getThreatMap(), stagnation,
			mpBoost: mpBoostCandidate(me), mpZone: mpZoneFor(me)
		}
		guarded(FILE, "standoff", () => standoff.observe(Fight.turn, me.life, aliveEnemies(), dealtLastTurn))
		const before = operations()
		// Cycle sans action (`PASSIVE_APPROACH_TURNS` tours passifs) : approche d'abord, sans recherche du livre.
		const approach: TacticalPlan | null = guarded(FILE, "passiveApproach", () => passiveApproach(me, context))
		plan = approach ?? guarded(FILE, "planWithBook", () => planWithBook(me, context, leekProfile, {
			standoff, stanceOf: (id) => enemyMemory.stanceOf(id)?.stance ?? "unknown", approaching: (id) => enemyMemory.stanceOf(id)?.approaching ?? true
		}))
		log(() => `[Book] planning ops: ${operations() - before}, plan ${plan === null ? "none" : approach !== null ? "passive approach" : "found"}`, LOG_CONTEXT.OPERATIONS)
		if (plan !== null) {
			executeTacticalPlan(me, plan)
			// Arrivé dans une zone de tir avec des PT : tir par le plan conjoint (sans carte du tour : plan B), pas de PT perdus.
			if (approach !== null && approach.stagnation?.walkAfter === 0 && me.tp > 0) planAct(me, leekProfile)
		}
		else planAct(me, leekProfile, context)
		equipOpeningWeapon(me, plan, mpStart)
		recordMyTurnEnd(me)
		actionHistory.end()
		// Après l'historique : les PT restants sont ceux que le plan n'a pas utilisés.
		guarded(FILE, "tellLeekLife", () => tellLeekLife(me))
		log(`=== KASSBI BOOK TURN END ===\n`, LOG_CONTEXT.SYSTEM)
		logTurnOperations()
	})
}
