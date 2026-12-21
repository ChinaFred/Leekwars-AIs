// @version:5.8
// file version: 35
import { enemyMemory, enemyModelOptions, observeForBulb, teamLeeks, teamTargetRule } from "../Brain/TurnObservation.js"
import { aliveEnemies, isFlag, isSummon, targetEnemies } from "../Classes/Context/Targets.js"
import type { ThreatMap } from "../Classes/Context/ThreatMap.js"
import { mapGuardDanger } from "../Classes/Plannification/AllyGuard.js"
import { planAct } from "../Brain/PlanActScenario.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { supportBulbsOf } from "../Classes/Plannification/BookSupportBulbs.js"
import { openTurnGuard } from "../Classes/Plannification/ExecutionBudget.js"
import { executeTacticalPlan } from "../Classes/Plannification/TacticalExecution.js"
import { bulbThreatMapFraction } from "../Toolbox/Budgets.js"
import { guarded, logBulbOperations, readOperations } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT, setBulbTurnLogging } from "../Toolbox/Logger.js"
import { isAwakening, playPlantAwakening } from "./PlantAwakening.js"
import { designatedOf, followerOrder } from "./BulbObjectives.js"
import { openChiefExit, withChiefExit } from "./ChiefExit.js"
import { routeFor, takeRouteCell } from "./TeamOrders.js"
import { electLeader, isAllySummon, teamMembers } from "./TeamRoles.js"

const FILE = "src/Team/BulbTurn.ts"

/**
 * Tour du bulbe, fonction passée à `me.summon` (`BulbSummoning.ts`) avec le profil des bulbes : elle s'exécute dans le module de
 * l'invocateur. Comme un poireau suiveur, il cherche son plan à chaque tour, sur l'état réel de son tour (fiche 304, voie A : le chef ne
 * calcule plus de plan pour lui, il n'en lit aucun) : observation légère (`observeForBulb` : zone et carte de danger dans son entrée de la
 * mémoire de l'invocateur), ordre du chef lu sur le tableau du module (`designatedOf` ; cible désignée vivante, sinon règle locale :
 * `designatedFocus`), objectif du tour (`followerOrder`, fiche 308, même règle qu'un poireau suiveur depuis la fiche 312 : l'action qui vaut
 * le plus selon ses poids, seulement avec un ordre sur le tableau ; tir sur la cible désignée ou, fiche 324, sur tout ennemi que son score
 * compte : `orderTargets`, dont, fiche 326, l'invocation qui soutient un ennemi compté), puis le livre (`planWithBook`) avec SES
 * poids (`BULB_WEIGHTS`, soutien qui frappe), qui
 * choisit entre frapper, se soigner et soigner ou booster un poireau allié ; l'objectif s'y combine (`BookOptions.order`) : son action vaut
 * `LeekProfile.orderFactor` fois son poids ce tour et, soin ou boost, la marche vise la zone d'où sa puce atteint l'allié. La cible désignée
 * ne filtre pas les cibles du livre (fiche 302) : elle pèse par l'objectif ; un ordre de tir la fait entrer dans l'état du livre, même une
 * invocation que la règle des cibles écarte (fiche 324 : sinon l'ordre ne pesait rien), avec tous les ennemis que l'ordre compte (fiche 325 :
 * une invocation qui menace mon camp, sinon épargnée quand l'ordre vise un poireau hors de portée). Sans objectif, le profil seul. Sa case finale paie la
 * perte attendue de ses entités amies sous les coups de zone ennemis qui le visent (`BookOptions.collateral`, fiche 308 : écart aux amis tiré
 * de la zone des items ennemis) et la sortie qu'elle fermerait à son invocateur (fiche 317, `ChiefExit.ts` : hausse de sa perte attendue à son
 * prochain tour, lue sur sa carte du tour, au prix des PV d'un allié protégé ; ligne `[Bulb] exit` quand la case finale jouée en ferme une) et le
 * tir qu'elle lui boucherait (fiche 328 : sa route publiée, `TeamOrders.routeFor`, dégâts perdus au prix d'un boost de mon chef ; ligne
 * `[Bulb] exit: chief … route` quand ma case de départ ou ma case finale y est).
 * Exécution par `executeTacticalPlan`. Sans plan du livre : plan B (`planAct`). Le bulbe n'est jamais chef, ne publie pas d'ordre et
 * n'invoque pas. Son compteur ne repart pas de zéro
 * (moteur : opérations hôte du chef et des bulbes précédents de la manche) : le plafond de sa carte est relatif à son entrée
 * (`bulbThreatMapFraction`) ; le plafond global, la garde d'exécution et le livre (compté depuis son entrée) restent tels quels. Garde de
 * temps (fiche 147) : son exécution a sa propre échéance de 5 s ; carte et livre s'arrêtent à son entrée plus la garde (`openTurnGuard`).
 * Journal réduit (fiche 309, `setBulbTurnLogging`) : seules sortent `[Team] bulb #…`, `[Team] objective #…`, `[Book] chosen`, `[Book] later aids`,
 * `[Bulb] exit`, `[Bulb] … ops` et les erreurs.
 */
export function playBulbTurn(profile: LeekProfile): void {
	// Plante à zone (Maïs, Piment) : réveillée au milieu du tour d'un autre, ses opérations comptent pour son invocateur ; tour simple
	// (`PlantAwakening.ts`), sans garde de temps ni mémoire, qui touchent l'état du tour en cours.
	if (guarded(FILE, "isAwakening", () => isAwakening(Fight.me)) === true) {
		guarded(FILE, "playPlantAwakening", () => playPlantAwakening(Fight.me))
		return
	}
	setBulbTurnLogging(true)
	// Compteur à l'entrée : le report hôte de l'invocateur et des bulbes précédents (instructions remises à zéro) ; ligne `[Bulb] … ops`
	// écrite même si le tour lève.
	const entry = readOperations()
	try {
		guarded(FILE, "playBulbTurn", () => {
			// Garde de temps de son exécution (fiche 147) : comptée depuis son entrée, elle borne sa carte et son livre.
			openTurnGuard(entry, Fight.turn)
			const me = Fight.me
			// Le bulbe ne peut être chef, même si le jeu ne le marque pas comme invocation.
			const leaderId = electLeader(teamMembers().map((member) => member.id === me.id ? { ...member, summon: true } : member))
			const max = typeof System === "undefined" ? Number.POSITIVE_INFINITY : System.maxOperations
			const context = { ...observeForBulb(me, bulbThreatMapFraction(entry, max)), hitMe: teamTargetRule }
			// Ordre du chef sur le tableau (null : aucun) et sa cible désignée : premier candidat du tir de l'objectif (fiche 324), aucun filtre du livre (302).
			const designated = leaderId === null ? null : guarded(FILE, "designatedOf", () => designatedOf(me, leaderId)) ?? null
			log(() => `[Team] bulb #${me.id}: leader #${leaderId ?? "none"}, focus #${designated?.focus?.id ?? "none"}`, LOG_CONTEXT.STRATEGY, { essential: true })
			const allies = Fight.getAllies().filter((ally) => ally.id !== me.id && !isAllySummon(ally) && !isFlag(ally))
			// L'objectif se combine avec le profil : son action vaut `orderFactor` fois son poids ce tour, le livre la juge avec les autres. Protection
			// d'un allié (fiche 146) : danger de sa case sur ma carte du tour.
			const threat = context.threat
			const dangerOf = threat === null ? undefined : (cell: Cell) => mapGuardDanger(threat, cell)
			const chief = me.summoner ?? null
			// Ordre de tir parmi tous les ennemis que mon score compte, la cible désignée d'abord (fiche 324).
			const others = designated === null ? [] : guarded(FILE, "orderTargets", () => orderTargets(me, chief, threat)) ?? []
			// Fiche 327 : le tir de l'objectif vaut ce que je peux tirer ce tour depuis ma zone atteignable, seul tour où mon livre crédite l'ordre.
			const order = guarded(FILE, "followerOrder", () => followerOrder(me, designated, allies, profile, dangerOf, others, context.reachable)) ?? undefined
			// Sortie de mon invocateur (fiche 317) : sa carte de ce tour puis la mienne, à la fraction apprise des ennemis selon les poireaux vivants
			// de mon camp ; et la route de son prochain tour qu'il vient de publier (fiche 328).
			const exit = chief === null ? null : guarded(FILE, "openChiefExit", () => {
				const leeks = teamLeeks(chief, allies)
				return openChiefExit(me, chief, enemyMemory.getThreatMap(), threat, (id) => enemyMemory.lossFraction(id, leeks), routeFor(chief.id))
			}) ?? null
			const start = me.cell
			// Cibles du livre : la règle des cibles, la cible d'un ordre de tir (fiche 324 : même une invocation que la règle écarte) et tous les
			// ennemis que l'ordre compte (`orderTargets`, fiche 325 : une invocation qui menace mon camp vaut ses dégâts au score même quand l'ordre
			// vise un poireau hors de portée) ; une invocation inoffensive reste dehors. Le plan B garde la règle (repli gelé).
			const ordered = order?.kind === "attack" ? order.target : null
			const counted = new Set(others.map((enemy) => enemy.id))
			if (ordered !== null) counted.add(ordered)
			const bookContext = counted.size === 0 ? context : { ...context, hitMe: (id: number) => counted.has(id) || teamTargetRule(id) }
			const plan = guarded(FILE, "planWithBook", () => withChiefExit(exit, () => planWithBook(me, bookContext, profile, {
				...enemyModelOptions(), allies, collateral: true, ...(order === undefined ? {} : { order })
			})))
			if (plan !== null) executeTacticalPlan(me, plan)
			else planAct(me, profile, context)
			if (exit !== null) {
				const line = guarded(FILE, "chiefExitLine", () => exit.line(me.cell)) ?? null
				if (line !== null) log(line, LOG_CONTEXT.PLANNING, { essential: true })
				const route = guarded(FILE, "chiefRouteLine", () => exit.routeLine(start, me.cell)) ?? null
				if (route !== null) log(route, LOG_CONTEXT.PLANNING, { essential: true })
			}
			// Ma case finale est prise pour les bulbes de mon invocateur qui jouent après moi (fiche 328).
			if (chief !== null) takeRouteCell(chief.id, me.cell)
		})
	} finally {
		// Mes PV après le tour de mon bulbe (fiche 221) : son soin sur moi, rendu à la perte de la phase adverse que j'apprends (`observeLosses`).
		guarded(FILE, "afterBulbTurn", () => {
			const owner = Fight.me.summoner
			if (owner) enemyMemory.afterBulbTurn(owner, Fight.turn)
		})
		logBulbOperations(entry)
		setBulbTurnLogging(false)
	}
}

/**
 * Ennemis vivants que l'ordre de tir d'un bulbe peut viser (fiche 324, décision de l'éleveur : un ordre par bulbe, choisi par le score, sans
 * règle de cible à part), par `id` : ceux dont ses dégâts comptent au score de son livre. Un poireau toujours ; une invocation si la règle des
 * cibles la garde (elle a touché mon invocateur, `teamTargetRule`) ou si elle a une part du danger sur ma case (ma carte du tour) ou sur celle
 * de mon invocateur (sa carte du tour, `enemyMemory`) : la tuer retire ce danger à notre camp. Fiche 326 (décision de l'éleveur : élargir ce
 * critère, par le score) : aussi une invocation dont la mort a déjà une valeur au livre, soutien d'un ennemi compté : effet actif que le
 * faisceau lit, posé sur lui (`supportBulbsOf`, fiche 160 : bouclier, boost de force, magie, PT ou PM), ou soin de son invocateur compté
 * (`ownerHealOf`, fiche 142). Une invocation inoffensive, sans part, ni effet, ni soin, n'est jamais ordonnée (garde-fou de la fiche 160).
 * Coût : deux lectures de cartes déjà faites (`breakdownAt`), les effets de chaque ennemi compté (`getEffects`) et l'invocateur d'une lanceuse
 * (`getSummoner`) quand une invocation reste écartée.
 */
function orderTargets(me: Me, chief: Entity | null, threat: ThreatMap | null): Entity[] {
	const threatening = new Set<number>()
	const read = (map: ThreatMap | null, cell: Cell | null | undefined): void => {
		if (map === null || !cell) return
		for (const part of map.breakdownAt(cell)) if (part.damage > 0) threatening.add(part.enemyId)
	}
	read(threat, me.cell)
	const chiefMap = enemyMemory.getThreatMap()
	if (chief !== null && chiefMap !== null && chiefMap.turn === Fight.turn && chiefMap.entityId === chief.id) read(chiefMap, chief.cell)
	const living = aliveEnemies().filter((enemy) => enemy.life > 0)
	const counted = targetEnemies(living, (id) => teamTargetRule(id) || threatening.has(id))
	if (counted.length < living.length) {
		const ids = new Set(counted.map((enemy) => enemy.id))
		const supports = supportBulbsOf(living, counted, (enemy) => enemy.effects ?? []).map((support) => support.bulb)
		for (const enemy of living) {
			if (ids.has(enemy.id) || !isSummon(enemy)) continue
			const nurse = enemyMemory.ownerHealOf(enemy.id)
			if (supports.includes(enemy) || (nurse !== null && ids.has(nurse.owner))) counted.push(enemy)
		}
	}
	return counted.sort((a, b) => a.id - b.id)
}
