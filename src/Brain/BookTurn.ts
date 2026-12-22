// @version:5.8
// file version: 84
import { DEPLOYED_VERSION } from "../DEPLOYED.js"
import { mapGuardDanger } from "../Classes/Plannification/AllyGuard.js"
import { springChestTrap } from "./ChestTrap.js"
import { playCaptureFlag } from "./CaptureFlag.js"
import { equipOpeningWeapon } from "./OpeningWeapon.js"
import { planAct } from "./PlanActScenario.js"
import { greetOnce, startTurnSpeech, tellLeekLife } from "./TurnSpeech.js"
import { enemyMemory, leapZoneFor, mpBoostCandidate, mpZoneFor, observeTurn, recordMyTurnEnd, stagnation, swapZoneFor, teamLeeks } from "./TurnObservation.js"
import { actionHistory } from "../Classes/Context/StagnationTracker.js"
import { observeAidTurn } from "../Classes/Context/AidShare.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { fightProfile, isAiTournament, type RoleProfiles } from "../Classes/ImposedProfile.js"
import { noteFightProfile } from "./FightRecord.js"
import { noteFoes } from "./FoeMemory.js"
import { colossusAllies, colossusProfile } from "../Classes/ColossusMode.js"
import { playsTeamRules, situationProfile } from "../Classes/SituationProfile.js"
import { profileLine } from "../Classes/ProfileText.js"
import { campPassiveScale, evenPassiveFactor, leadScale } from "../Classes/Plannification/BookLead.js"
import { IdleTracker } from "../Classes/Context/EnemyIdle.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { alliesBlock } from "../Classes/Plannification/BookRoute.js"
import { fightMaxTurns } from "../Classes/Plannification/BeamEnd.js"
import { bookSearchCap, openTurnGuard } from "../Classes/Plannification/ExecutionBudget.js"
import { BOOK_RETRY_ROOM, BookStarvation, bookSkips } from "./BookStarvation.js"
import { StandoffTracker } from "../Classes/Plannification/BookStandoff.js"
import { isFlag, isTurret, livingTargets } from "../Classes/Context/Targets.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import type { TacticalPlan } from "../Classes/Plannification/TacticalTypes.js"
import { guarded, logTurnOperations, noteLeekTurnEnd, withErrorReporting } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT, openJournalTurn, setBulbTurnLogging } from "../Toolbox/Logger.js"
import { designatedOf, followerOrder } from "../Team/BulbObjectives.js"
import { BASE_ORDER_FACTOR, baseAggressor } from "../Team/BaseDefense.js"
import { playBaseGuard } from "../Team/BaseGuard.js"
import { playBulbTurn } from "../Team/BulbTurn.js"
import { leaderLossLeft, plannedLoss } from "../Team/LeaderLoss.js"
import { logTeamMessages } from "../Team/TeamChannel.js"
import { boardOrders, issueOrders, publishOrders, publishRoute, receiveOrders, type TeamOrders } from "../Team/TeamOrders.js"
import { announceProfile, receiveProfiles } from "../Team/TeamProfiles.js"
import { electLeader, isAllySummon, isKin, teamMembers } from "../Team/TeamRoles.js"
import { assaultOrdered, stanceProfile } from "../Team/TeamStance.js"

/** Compteur de duel (`BookStandoff.ts`) : nourri à chaque tour, lu par le faisceau. */
const standoff = new StandoffTracker()
/** Inertie des ennemis (`EnemyIdle.ts`) : observée au début de chaque tour de mon poireau, lue par le prix de ma perte attendue. */
const idle = new IdleTracker()
/** Livre à court d'opérations : dernier essai sans plan (`BookStarvation.ts`). */
const starvation = new BookStarvation()

/** Option `lead` du livre : l'avance (1 avec un allié vivant) × le facteur d'inertie ; absente quand rien ne change. */
export function leadOption(lead: number, idleFactor: number): { lead?: number } {
	const value = Math.round(lead * idleFactor * 100) / 100
	return value < 1 ? { lead: value } : {}
}

const FILE = "src/Brain/BookTurn.ts"

function operations(): number {
	return typeof System === "undefined" ? 0 : System.operations
}

/**
 * Tour de l'IA principale (appelé par `turn()` de `Main/Kassbi_Book.ts` avec son profil et celui de ses bulbes) : le plan du
 * tour est décidé par LECTURE de la table de combos (`CombatBook.ts`, `BookPlanner.ts`) : cases de tir par index, boost de force
 * par facteur, puis exécution par `executeTacticalPlan`. Le plan est un faisceau de 5 enchaînements sur 2 à 3 tours
 * (`BookBeam.ts`) ; seul le tour 1 du meilleur est exécuté, même vide (attendre est un verdict du score), après des tours passifs
 * aussi (aucune règle ne remplace le livre ; le progrès en marche vers la zone de tir porte l'approche). Sans faisceau (données
 * absentes ou périmées, budget coupé, exception) ou si le laser écarte tous ses plans, le plan conjoint gelé (`planAct`) joue.
 * Paroles en fin de tour, avec les PT restants : salutation (une fois, 1 PT, reportée sans PT), puis récit du poireau (choisi par
 * son nom). Les opérations de chaque phase sont journalisées (`[Book]`, `[Observe] ops`) ; en fin de tour, la ligne `Operations:`
 * (`Toolbox/Debug.ts`), sans lecture de la RAM (le moteur la mesure en parcourant le tas, calcul non payé : fiche 313).
 * Fiche 328 : chaque poireau publie aussi pour ses bulbes, qui jouent juste après lui, la route du tour 2 de son plan et les dégâts qu'il perd par
 * case occupée (`TeamOrders.publishRoute`) ; ligne `[Book] allies block` quand ses alliés lui retirent des cases de sa zone.
 * Équipe (`Team/`) : le chef élu publie en fin de tour la cible de son plan (`TeamOrders.ts`) et la perte attendue de ce plan (`LeaderLoss.ts` :
 * la marche d'un suiveur qui soigne compte ses PV manquants prévus) ; un suiveur la recopie sur son tableau
 * pour ses bulbes et en tire, comme eux, l'objectif de son tour (fiche 312, `Team/BulbObjectives.ts` : soigner un allié, le booster ou tirer
 * sur la cible désignée, ce qui vaut le plus selon ses poids, tir net des boucliers) ; son livre le combine avec ses poids (`BookOptions.order` :
 * facteur `orderFactor` au tour joué ; soin ou boost, la marche de ce tour vise la zone de soutien de l'allié), rien n'est imposé (fiche 302).
 * Le soin d'un poireau allié est une option du livre (`BookOptions.allies`), comme mon propre soin : le score le compare aux tirs. Chaque poireau
 * annonce après sa recherche ses poids et les dégâts prévus de sa chaîne retenue, et garde ceux annoncés par les autres
 * (`Team/TeamProfiles.ts`). Aucun plan ne passe d'une entité à l'autre (fiches 301, 304 et 305) : chaque bulbe (`Team/BulbTurn.ts`) et
 * chaque poireau suiveur cherchent le leur à leur tour, sur l'état réel. Seul, Kassbi n'a pas d'allié : jeu inchangé.
 */
export function playBookTurn(entryProfile: LeekProfile, bulbProfile: LeekProfile, roleProfiles?: RoleProfiles): void {
	// Journal entier : un tour de bulbe arrêté avant sa fin a pu laisser son journal réduit ouvert (après `too_much_ops`, le moteur
	// neutralise l'IA et tous ses bulbes jusqu'à la fin du combat, fiche 313 : cette remise ne joue alors plus).
	setBulbTurnLogging(false)
	withErrorReporting(FILE, "turn", () => {
		const me = Fight.me
		// Alliés du tour, lus avant la première ligne du journal : budget du journal, puis chef élu.
		const members = guarded(FILE, "teamMembers", () => teamMembers()) ?? []
		// Budget du journal sur le combat (fiche 313) : manche du tour (mes bulbes y jouent ensuite) ; les poireaux de mon éleveur, chacun
		// avec son IA, se partagent son quota.
		openJournalTurn(Fight.turn, fightMaxTurns(), members.filter((member) => member.ours && !member.summon).length)
		log(`\n=== KASSBI BOOK TURN START ===`, LOG_CONTEXT.SYSTEM)
		// Profil du combat (`ImposedProfile.ts`) : après l'ouverture du journal ; celui de l'IA, ou en tournoi d'IA celui du rôle du poireau imposé
		// (déclaré par l'entrée dans `roleProfiles`, sinon tiré par la règle du profil de l'IA).
		const imposedProfile = guarded(FILE, "fightProfile", () => fightProfile(entryProfile, me, roleProfiles)) ?? entryProfile
		// Mode colosse (`ColossusMode.ts`) : chasseur du colosse, mon profil joue sans défense, survie au plus téméraire, progrès fonceur.
		const huntersProfile = guarded(FILE, "colossusProfile", () => colossusProfile(imposedProfile, me)) ?? imposedProfile
		// Profil par situation (`SituationProfile.ts`) : écarts que l'IA déclare pour la situation du tour (`LeekProfile.when` : type de combat et moment) ; aucun : profil inchangé.
		const leekProfile = guarded(FILE, "situationProfile", () => situationProfile(huntersProfile, me)) ?? huntersProfile
		if (Fight.turn === 1) {
			log(`Version : ${DEPLOYED_VERSION}`, LOG_CONTEXT.SYSTEM)
			// Profil joué, en niveaux nommés (`ProfileText.ts`) : un combat de test de HQ y lit celui de son IA de test.
			log(() => profileLine(leekProfile, me.aiName), LOG_CONTEXT.SYSTEM)
			// Mémoires entre combats (registres) : adversaires croisés (`FoeMemory.ts`), nos résultats par genre de combat et profil (`FightRecord.ts`).
			noteFoes()
			noteFightProfile(leekProfile)
		}
		// Garde de temps du tour (fiche 147) : le compteur du poireau part de 0 ; module rechargé après le tour 1 : ligne `[Guard]`.
		openTurnGuard(0, Fight.turn)
		startTurnSpeech()
		// Chef élu ce tour (règle déterministe sur l'état visible) : un suiveur relaie son ordre à ses bulbes, le chef publie le sien en fin de tour.
		const leaderId = guarded(FILE, "electLeader", () => electLeader(members))
		const leading = leaderId === null || leaderId === me.id
		// Avant `observeTurn` : il ouvre le tour dans l'historique, `lastDealt` serait alors celui du tour qui commence (0).
		const dealtLastTurn = actionHistory.lastDealt
		// Capture du drapeau (`CaptureFlag.ts`) : avec un Grappin, un Gant de boxe ou une Inversion, je tire d'abord le drapeau adverse vers notre
		// zone (ou je marche vers une case d'où le faire) ; l'observation part ensuite de ma case, avec les PT et PM qui restent au livre.
		guarded(FILE, "playCaptureFlag", () => playCaptureFlag(me))
		observeTurn(me)
		// PM du tour avant toute dépense, et plan du livre : lus en fin de tour par `equipOpeningWeapon`.
		const mpStart = me.mp
		let plan: TacticalPlan | null = null
		// Mes poireaux alliés, lus avec le plan : la fin de tour les relit pour la part de la perte annoncée (`LossShare.ts`).
		let allies: Entity[] = []
		// Un seul tir sur le coffre contesté (il se réveille), puis le plan normal joue avec les PT restants.
		springChestTrap(me)
		// `hitMe` : règle des cibles (`livingTargets`) commune au livre, au plan conjoint et au plan B.
		const hitMe = (id: number): boolean => enemyMemory.mayHaveHitMe(id)
		const context = {
			reachable: enemyMemory.getReachable(me.id), threat: enemyMemory.getThreatMap(), stagnation,
			mpBoost: mpBoostCandidate(me), mpZone: mpZoneFor(me), leapZone: leapZoneFor(me), swapZone: swapZoneFor(me), hitMe
		}
		// Fiche 328 : cases de ma zone que mes alliés me retirent (indicateur des combats), seulement si l'un d'eux est à portée de ma marche.
		guarded(FILE, "alliesBlock", () => {
			const before = operations()
			const zone = context.reachable
			const block = zone === null ? null : alliesBlock(me, zone)
			const spent = operations() - before
			if (block !== null) {
				log(() => `[Book] allies block: ${block.removed} of ${block.total} cells (${block.ids.map((id) => `#${id}`).join(" ")}); ${spent} ops`, LOG_CONTEXT.PLANNING)
			}
		})
		// Duel compté sur les cibles : les PV d'un bulbe qui n'a jamais pu me toucher masqueraient une baisse réelle des PV du poireau.
		guarded(FILE, "standoff", () => standoff.observe(Fight.turn, me.life, livingTargets(hitMe).targets, dealtLastTurn))
		// Ennemis inertes (`EnemyIdle.ts`) : aucun n'a bougé, ne s'est soigné ni n'a touché mon camp depuis plusieurs tours.
		guarded(FILE, "idle", () => {
			idle.observe(Fight.turn, Fight.getEnemies().filter((enemy) => enemy.life > 0 && !isFlag(enemy)), Fight.getAllies().filter((ally) => ally.life > 0 && !isFlag(ally)))
			if (idle.factor < 1) log(() => `[Book] idle enemies: ${idle.turns} turns, expected loss x${idle.factor}`, LOG_CONTEXT.PLANNING)
		})
		// Équipe : profils annoncés lus (chef comme suiveur, avec les dégâts prévus de leur auteur) ; un suiveur journalise les messages reçus
		// (contexte `TEAM_MESSAGE`) puis recopie l'ordre du chef sur son tableau, que lisent ses bulbes et son propre objectif (fiche 312).
		guarded(FILE, "receiveProfiles", () => receiveProfiles(me))
		// PV que le chef s'attend encore à perdre d'après son ordre (`LeaderLoss.ts`) : ma marche compte ses PV manquants prévus.
		let leaderLoss = 0
		let received: TeamOrders | null = null
		if (!leading) {
			guarded(FILE, "logTeamMessages", () => logTeamMessages(me.id))
			leaderLoss = guarded(FILE, "receiveOrders", () =>
				leaderLossLeft(received = receiveOrders(leaderId), Fight.getAllies().find((ally) => ally.id === leaderId))) ?? 0
		}
		// Posture du tour (`Team/TeamStance.ts`) : sous un ordre d'assaut du chef (le mien, publié à mon tour précédent, si je suis chef), mon livre
		// joue mon profil à la défense un cran plus bas ; le plan B, l'annonce de mon profil et mon récit gardent `leekProfile`.
		const standing = leading ? boardOrders(me.id) : received as TeamOrders | null
		const playedProfile = guarded(FILE, "stanceProfile", () => stanceProfile(me, leekProfile, standing?.assault === true, leaderId)) ?? leekProfile
		const before = operations()
		// Livre à court d'opérations (`BookStarvation.ts`) : sauté tant que sa place ne dépasse pas celle de son dernier essai sans plan ; le plan B joue.
		const bookCap = typeof System === "undefined" ? Number.POSITIVE_INFINITY : System.maxOperations * bookSearchCap()
		const bookRoom = bookCap - before
		const foes = livingTargets(hitMe).living.length
		// Tournoi d'IA : jamais sauté (`bookSkips`).
		const skipped = bookSkips(starvation, bookRoom, foes, isAiTournament())
		if (skipped) {
			log(() => `[Book] skipped: no plan within its operations at its last try (room ${Math.round(bookRoom)} <= ${BOOK_RETRY_ROOM} x ` +
				`${Math.round(starvation.lastRoom ?? 0)}, ${foes} enemies); plan B`, LOG_CONTEXT.PLANNING, { essential: true })
		}
		// Le livre joue à chaque tour, tours passifs compris : son score juge l'approche (progrès en marche vers la zone de tir, éclaireur).
		plan = skipped ? null : guarded(FILE, "planWithBook", () => {
			allies = Fight.getAllies().filter((ally) => ally.id !== me.id && !isAllySummon(ally) && !isFlag(ally))
			// Perte attendue apprise par ennemi (fiche 116), selon les poireaux vivants de mon camp : il partage ses tirs entre eux.
			const leeks = teamLeeks(me, allies)
			// Suiveur : objectif du tour, même règle que les bulbes (fiche 312), avec l'ordre du chef sur mon tableau ; le chef n'en a pas. Protection
			// d'un allié (fiche 146) : danger de sa case sur ma carte, à la fraction apprise des ennemis.
			const lossRateOf = (id: number): number => enemyMemory.lossFraction(id, leeks)
			const threat = context.threat
			const dangerOf = threat === null ? undefined : (cell: Cell) => mapGuardDanger(threat, cell, lossRateOf)
			// Défense de la base (`Team/BaseDefense.ts`) : sous un ordre `defend`, le chef suit lui aussi son ordre (son tableau), au facteur de la base.
			const defending = standing?.defend === true
			const order = leaderId === null || (leading && !defending) ? undefined
				: guarded(FILE, "followerOrder", () => followerOrder(me, designatedOf(me, leaderId), allies, playedProfile, dangerOf, [], undefined,
					defending ? BASE_ORDER_FACTOR : 0)) ?? undefined
			return planWithBook(me, context, playedProfile, {
				standoff, advanceOf: (id) => enemyMemory.stanceOf(id)?.advance ?? null, keepOf: (id) => enemyMemory.keepOf(id).rate,
				healOf: (enemy) => enemyMemory.healOf(enemy), ownerHealOf: (id) => enemyMemory.ownerHealOf(id), lossRateOf,
				effectChipsOf: (enemy, self) => enemyMemory.effectChipsOf(enemy, self), stealOf: (enemy) => enemyMemory.stealOf(enemy),
				// Mode colosse : les poireaux d'un autre éleveur ne sont ni soutenus ni comptés comme mes soigneurs (`ColossusMode.ts`).
				allies: colossusAllies(me, allies, isKin), leaderId, reachableOf: (id) => enemyMemory.getReachable(id), opening: !actionHistory.struck,
				bulbProfile, ...(order === undefined ? {} : { order }),
				// Avance (`BookLead.ts`) : sans poireau allié vivant, mes PV coûtent la part de vie des poireaux ennemis sur la mienne, × le facteur de passivité
				// (à vie à peu près égale, celui de l'égalité passive, compté plus tard).
				// Ennemis inertes (`EnemyIdle.ts`) : ce prix fond encore (× 0,5 au 3e tour inerte, 0 au 4e), avec ou sans allié.
				// Camp passif (`campPassiveScale`) : en équipe, en guerre et en combat d'éleveur (`playsTeamRules`), avec un poireau allié vivant, à camps égaux ou en
				// tête, ce prix fond après 3 tours secs ; en combat d'éleveur avec allié, rien ne change.
				...leadOption(allies.some((ally) => ally.life > 0)
					? !playsTeamRules(me) ? 1 : campPassiveScale([me, ...allies.filter((ally) => !isTurret(ally))], livingTargets(hitMe).living, stagnation.dryTurns)
					: leadScale(me, livingTargets(hitMe).living, stagnation.riskFactor, evenPassiveFactor(stagnation.passiveTurns)), idle.factor),
				...(leaderLoss > 0 ? { expectedLossOf: (id: number) => id === leaderId ? leaderLoss : 0 } : {})
			})
		})
		if (!skipped) starvation.record(bookRoom, foes, plan !== null, operations() >= bookCap)
		log(() => `[Book] planning ops: ${operations() - before}, plan ${plan === null ? "none" : "found"}`, LOG_CONTEXT.OPERATIONS)
		// Mon profil et les dégâts prévus de ma chaîne retenue (fiche 130), annoncés avant l'exécution : la valeur d'un boost d'un allié sur moi les lit.
		guarded(FILE, "announceProfile", () => announceProfile(me, leekProfile, plan?.later?.planned ?? null))
		// IA du bulbe qu'invoquerait le plan (`plan.summon`, dernière action) : rejouée à chacun de ses tours, avec le profil des bulbes.
		// Garde de la base (`Team/BaseGuard.ts`) : suiveur au livre sauté faute d'opérations, sous un ordre du chef qui nomme la base ; sinon le plan B.
		const orders = received as TeamOrders | null
		const guarding = skipped && orders?.guard !== undefined && (guarded(FILE, "playBaseGuard", () =>
			playBaseGuard(me, Fight.getAllies().find((ally) => ally.id === orders.guard), orders.leader, orders.safe)) ?? false)
		if (plan !== null) executeTacticalPlan(me, plan, () => playBulbTurn(bulbProfile))
		else if (!guarding) planAct(me, leekProfile, context)
		// L'invocation d'un bulbe est une action du plan du livre (`BookSummon.ts`) : jamais hors plan, ni au repli.
		equipOpeningWeapon(me, plan, mpStart)
		// Mon tour est clos (PV de fin de tour, historique, paroles) avant l'ordre de l'équipe.
		recordMyTurnEnd(me, allies)
		actionHistory.end()
		// Aides reçues (fiche 153) : PT d'un boost d'un autre lanceur dépensés, boost de dégâts d'un autre servi si j'ai infligé des dégâts.
		guarded(FILE, "observeAidTurn", () => {
			const done = actionHistory.records[actionHistory.records.length - 1]
			if (done !== undefined && done.turn === Fight.turn) observeAidTurn(me, done.tp, done.tpUsed, done.dealt)
		})
		// Après l'historique : les PT restants sont ceux que le plan n'a pas utilisés. La salutation passe la première (`say` coûte 1 PT).
		guarded(FILE, "greeting", () => greetOnce(me))
		guarded(FILE, "tellLeekLife", () => tellLeekLife(me, leekProfile.storyOf(me.name)))
		// Chef : la cible de son plan devient l'ordre de l'équipe (bulbes : tableau du module ; poireaux : message). Il ne calcule de plan pour
		// aucun allié : chaque bulbe cherche le sien à son tour (`Team/BulbTurn.ts`).
		if (leading) {
			guarded(FILE, "publishOrders", () => {
				const { orders, source } = issueOrders(me, plan?.target ?? null, plannedLoss(me, plan), context.threat, assaultOrdered(me), baseAggressor())
				publishOrders(orders, source)
			})
		}
		// Fiche 328 : route de mon prochain tour pour mes bulbes (avec l'ordre pour le chef), si j'ai fini sur la case finale du plan : elle part de là.
		guarded(FILE, "publishRoute", () => publishRoute(me, plan?.route !== undefined && me.cell.id === plan.destination.id ? plan.route : null))
		// Ligne essentielle : le résumé des combats (`scripts/fights/summary.mjs`) tient pour interrompu un tour du poireau qui a des lignes sans elle.
		log(`=== KASSBI BOOK TURN END ===\n`, LOG_CONTEXT.SYSTEM, { essential: true })
		// Fin de mon tour, lue par la ligne `[Bulb] … ops` de mes bulbes (`leader ended at`).
		noteLeekTurnEnd()
		logTurnOperations()
	})
}
