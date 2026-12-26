// @version:5.8
// file version: 49
import { EnemyHeal, EnemyMemory, EnemySteal, NEVER_ATTRIBUTE_DAMAGE } from "../Classes/Context/EnemyMemory.js"
import { aidRecordOf, aidShareLine, observeAidPhase } from "../Classes/Context/AidShare.js"
import type { EffectChips } from "../Classes/Context/StatEffects.js"
import { actionHistory, StagnationTracker } from "../Classes/Context/StagnationTracker.js"
import { aliveChests, aliveEnemies, targetEnemies } from "../Classes/Context/Targets.js"
import { TACTICAL_LIMITS, TacticalContext } from "../Classes/Plannification/TacticalTypes.js"
import { decideFleeMpBoost, decideMpBoost, hasSearchRoom } from "./StrengthBoost.js"
import { computeReachableCells } from "../Classes/Context/ReachableCells.js"
import { cutAtFirstNewCell } from "../Classes/Context/ThreatMap.js"
import { computeLeapCells, leapOf } from "../Classes/Context/Movement.js"
import { guarded as guardedStep, readOperations, reportError } from "../Toolbox/Debug.js"
import { cutOperations, isLogEnabled, log, LOG_CONTEXT, logSearchCut } from "../Toolbox/Logger.js"
import { AccessibleZoneSource, showAccessibleZones, showDangerZone, showTargetZone } from "../Toolbox/Marker.js"
import { isAllySummon, isKin } from "../Team/TeamRoles.js"
import { colossusAllies } from "../Classes/ColossusMode.js"
import { isBattleRoyale } from "../Classes/Context/FightMode.js"
import { isAiTournament } from "../Classes/ImposedProfile.js"
import { isTeamFight, playsTeamRules } from "../Classes/SituationProfile.js"
import { AIM_EXTRA_REACH, AIMED_RANK, aimingWithin, aimLimits, aimsAt, enemiesForBudget, meleeAimLimits, nearestCounted, OPERATIONS_PER_CORE } from "../Classes/Context/ThreatTargets.js"

const FILE = "src/Brain/TurnObservation.ts"

/** Mémoire et cartes du tour ; seules les cartes sont transmises à planAct. */
export const enemyMemory = new EnemyMemory()

/** Coffres : listés et observés à part, jamais ciblés ni comptés comme ennemis. */
export const chestMemory = new EnemyMemory()

/** Tours consécutifs sans tir ni progrès, mémorisés entre les tours (sortie de minimum local). */
export const stagnation = new StagnationTracker()

/** Exécute une collecte ou un affichage : une erreur est journalisée (`ERROR`) sans interrompre le tour. */
function guarded(name: string, action: () => void): void {
	guardedStep(FILE, name, action)
}

/**
 * Liste d'entités du tour (ennemis vivants, alliés) : demandée au jeu au premier besoin, puis la même liste sert à
 * toutes les étapes. Une erreur de l'API n'est pas mémorisée : chaque étape (protégée) la rencontre et la journalise
 * à son tour.
 */
type EntityList = () => readonly Entity[]

function lazyList(read: () => Entity[]): EntityList {
	let list: Entity[] | null = null
	return () => {
		if (list === null) {
			list = read()
		}
		return list
	}
}

const enemyList = (): EntityList => lazyList(aliveEnemies)


/** Alliés tels que listés par le jeu (moi compris, morts compris) : chaque étape filtre ce dont elle a besoin. */
const allyList = (): EntityList => lazyList(() => Fight.getAllies())

/**
 * Met à jour le compteur de stagnation au début du tour (PV ennemis vivants, distance au plus proche, dégâts de mes
 * actions au tour précédent : voir `StagnationTracker`). Sans ennemi vivant, la distance vaut +∞ : `observe` ne fait
 * que la comparer (jamais de record, tour compté sans progrès). Une erreur est journalisée sans interrompre le tour.
 */
function observeStagnation(me: Me, living: EntityList): void {
	guarded("observeStagnation", () => {
		const enemies = living()
		// PV, distance et nombre d'ennemis sur les CIBLES (règle commune `targetEnemies`) : un bulbe qui n'a jamais pu me toucher ne fixe
		// ni le minimum de distance de la passivité ni la somme des PV. Les positions restent celles de tous les vivants (mouvement vu).
		const targets = targetEnemies(enemies, teamTargetRule)
		const enemyLife = targets.reduce((total, enemy) => total + enemy.life, 0)
		const enemyDistance = targets.reduce((best, enemy) =>
			Math.min(best, Math.abs(me.cell.x - enemy.cell.x) + Math.abs(me.cell.y - enemy.cell.y)), Number.POSITIVE_INFINITY)
		stagnation.noteEnemyPositions(enemies.map((enemy) => `${enemy.cell.x},${enemy.cell.y}`).sort().join(";"))
		stagnation.observe(Fight.turn, enemyLife, enemyDistance, actionHistory.lastDealt, targets.length, actionHistory.lastAided)
	})
}

/**
 * Ouvre le tour dans l'historique des actions, après `observeStagnation` (qui lit les dégâts du tour précédent).
 * Étape protégée à part : une erreur dans le calcul de stagnation n'empêche pas d'enregistrer les actions du tour.
 */
function openHistory(me: Me): void {
	guarded("openHistory", () => {
		actionHistory.begin(Fight.turn, me, enemyMemory.lifeLostSinceMyTurn(me), stagnation.passiveTurns)
	})
}

/**
 * Liste les coffres vivants et enregistre leurs actions (armes/puces vues). Les coups attribués par la mémoire
 * sont ignorés : l'attribution des dégâts n'a de sens que pour un adversaire.
 */
function observeChests(me: Me): void {
	guarded("observeChests", () => {
		const chests = aliveChests()
		const turnNumber = Fight.turn
		for (const chest of chests) {
			if (!chestMemory.has(chest.id)) {
				chestMemory.identify(chest, turnNumber)
				log(
					() => `[Chest] Listed ${chest.name} (#${chest.id}) ${chest.life}/${chest.maxLife} HP ` +
						`at (${chest.cell.x},${chest.cell.y}); not an enemy`,
					LOG_CONTEXT.MEMORY
				)
			}
			const update = chestMemory.update(chest, me, turnNumber, NEVER_ATTRIBUTE_DAMAGE)
			if (update !== null && update.newItems.length > 0) {
				log(() => `[Chest] ${chest.name} (#${chest.id}) observed: ${update.newItems.join(", ")}`, LOG_CONTEXT.MEMORY)
			}
		}
		if (chests.length > 0) {
			log(
				() => `[Chest] ${chests.map((chest) => `#${chest.id} ${chest.life}/${chest.maxLife} HP`).join(", ")}`,
				LOG_CONTEXT.MEMORY
			)
		}
	})
}

/**
 * Identifie les ennemis vivants nouveaux et met à jour les connus. Une erreur est journalisée
 * mais n'interrompt pas le tour : la collecte de données ne doit jamais empêcher de jouer.
 * Puis la perte de la phase adverse, rendue aux ennemis annoncés sur ma case finale (`observeLosses`, fiche 116) : ligne `[EnemyMemory] losses`
 * (PV perdus nets, ticks de poison d'avant retirés, ` healed` : soins lus rendus à la perte partagée, fiche 221 ; par ennemi annoncé, son
 * exposition, sa part et sa fraction apprise, poireaux de mon camp lus dans `allies` : `teamLeeks`). Aides reçues (fiche 153) : un bouclier d'un autre lanceur encore sur moi a couvert la phase adverse, servi si
 * j'ai perdu des PV (`AidShare.observeAidPhase`) ; ligne `[Team] aid share` dès qu'une aide reçue est observée.
 * Avant les mises à jour (fiche 157) : l'arme tenue d'un ennemi explique-t-elle ma perte (`explainLoss`) ? Alors les autres ne deviennent pas suspects.
 */
function observeEnemies(me: Me, living: EntityList, allies: EntityList): void {
	guarded("observeEnemies", () => {
		const turnNumber = Fight.turn
		const enemies = living()
		const explained = enemyMemory.explainLoss(me, turnNumber, enemies)
		if (explained !== null) {
			log(() => `[EnemyMemory] loss ${explained.loss} explained by ${explained.enemy.name} #${explained.enemy.id} (${explained.weapon.name}): ` +
				"no other enemy becomes suspect", LOG_CONTEXT.MEMORY)
		}
		for (const enemy of enemies) {
			if (!enemyMemory.has(enemy.id)) {
				const profile = enemyMemory.identify(enemy, turnNumber)
				log(
					() => `[EnemyMemory] Identified ${profile.name} (#${profile.id}) lvl ${profile.level}, ` +
						`${profile.maxLife} HP, ${profile.knownWeapons.length} weapons, ${profile.knownChips.length} chips`,
					LOG_CONTEXT.MEMORY
				)
			}
			const update = enemyMemory.update(enemy, me, turnNumber, enemies.length)
			if (update === null) {
				continue
			}
			if (update.newItems.length > 0) {
				log(() => `[EnemyMemory] ${enemy.name} observed: ${update.newItems.join(", ")}`, LOG_CONTEXT.MEMORY)
			}
			const stance = enemyMemory.stanceOf(enemy.id)
			if (stance !== null && stance.turns > 0) {
				// ` kept k/n p` : tours où il a gardé sa distance sur mes tours qui l'ont pressé, et sa chance de la garder (fiche 217).
				log(() => {
					const keep = enemyMemory.keepOf(enemy.id)
					return `[EnemyMemory] ${enemy.name} stance ${stance.stance} over ${stance.turns} turns ` +
						`(attack ${stance.attacked}, approach ${stance.approached} / flee ${stance.fled}, ` +
						`heal ${stance.healed}, shield ${stance.shielded}), advance ${stance.advance === null ? "-" : stance.advance.toFixed(1)}, ` +
						`kept ${keep.kept}/${keep.pressed} ${keep.rate.toFixed(2)}`
				}, LOG_CONTEXT.MEMORY)
			}
			if (update.suspected) {
				log(() => `[EnemyMemory] ${enemy.name} may have hit me (life lost without attribution, offensive item in reach)`, LOG_CONTEXT.MEMORY)
			}
			if (update.hit !== null && update.hit.item !== null) {
				const hit = update.hit
				log(
					() => `[EnemyMemory] ${enemy.name} hit ${hit.amount} with ${hit.item?.name} (${hit.source})`,
					LOG_CONTEXT.MEMORY
				)
			}
		}
		const losses = enemyMemory.observeLosses(me, turnNumber, enemies)
		if (losses !== null && losses.enemies.length > 0) {
			log(() => {
				const leeks = teamLeeks(me, allies())
				return `[EnemyMemory] losses since my turn: ${losses.lost} HP (old poison ${losses.oldPoison}` +
					`${losses.healed > 0 ? `, healed ${losses.healed}` : ""}); ` + losses.enemies.map((enemy) =>
					`${enemy.name} #${enemy.id} announced ${enemy.announced.toFixed(1)} share ${enemy.share.toFixed(1)} fraction ` +
					`${enemyMemory.lossFraction(enemy.id, leeks).toFixed(3)}`).join(", ")
			}, LOG_CONTEXT.MEMORY)
		}
		if (losses !== null) observeAidPhase(me, losses.lost)
		if (aidRecordOf(me.id) !== null) log(() => aidShareLine(me.id) ?? "", LOG_CONTEXT.MEMORY)
	})
}

/**
 * Poireaux vivants du camp de `me`, lui compris (invocations exclues) : l'ennemi partage ses tirs entre eux (`lossFraction`, fiche 116). `me` :
 * mon poireau, ou l'invocateur d'un bulbe (sortie du chef, fiche 317).
 */
export function teamLeeks(me: Pick<Entity, "id">, allies: readonly Entity[]): number {
	let leeks = 1
	for (const ally of allies) if (ally.id !== me.id && ally.life > 0 && !isAllySummon(ally)) leeks++
	return leeks
}

/**
 * Calcule les cases atteignables utilisées par le planificateur et les visualisations.
 * Une erreur est journalisée sans interrompre le tour. Un seul log court par tour.
 */
function observeReachableCells(me: Me, allies: EntityList, living: EntityList): void {
	guarded("observeReachableCells", () => {
		const others = allies().filter((ally) => ally.id !== me.id)
		const updates = enemyMemory.updateReachable(me, others, living(), Fight.turn)
		log(() => {
			const summary = updates
				.map((update) => {
					const who = update.side === "me" ? "me" : `${update.side}#${update.entityId}`
					return `${who}:${update.size}${update.truncated ? "+" : ""} (${update.mp} MP)`
				})
				.join(", ")
			return `[Reachable] ${summary}`
		}, LOG_CONTEXT.REACHABLE)
	})
}

/**
 * Calcule la carte de danger utilisée par planAct à partir des cases atteignables (alliés : clé de son cache de ligne de vue).
 * Une erreur est journalisée sans interrompre le tour. Un seul log court par tour ; son coût
 * est inclus dans la ligne d'opérations de `logTurnOperations`.
 */
function observeThreatMap(me: Me, allies: EntityList, living: EntityList): void {
	guarded("observeThreatMap", () => {
		// Chasse au colosse (`ColossusMode.ts`) : seuls les nôtres sont des corps que l'ennemi peut tuer avant de tirer ; les poireaux des autres
		// éleveurs restent des obstacles en place. Combat 55918431 : le colosse peut tuer chacun des 22 alliés, une option de plus par corps,
		// carte à 4,5 M d'opérations au tour 1 (1,9 M sans eux, même danger sur chaque case lue) et coupée à 20 cases sur 64.
		const team = allies()
		const foes = living()
		// Combat d'équipe, guerre et combat d'éleveur, tournoi d'IA compris sauf soigneur (`playsTeamRules`, `ThreatTargets.ts`) : seuls les ennemis dont je suis l'une des deux cibles les plus proches pèsent dans le danger.
		// La règle est lue case par case (`aimLimits`), pour que la case où j'arrive compte les ennemis qui m'y viseraient, et elle compte aussi
		// l'ennemi dont je suis le plus fragile à sa portée ; la carte ne reçoit que ceux qui peuvent me viser sur une case à ma portée du tour
		// (`aimingWithin`). Tournoi d'IA : comme en chasse au colosse, les alliés d'un autre éleveur y restent des obstacles en place (corps : les
		// nôtres seuls).
		const teamRules = playsTeamRules(me)
		// Battle royale : la même règle, où les cibles d'un ennemi sont tous les autres poireaux (`meleeAimLimits`).
		const melee = !teamRules && isBattleRoyale()
		const perCell = teamRules || melee
		const limits = teamRules ? aimLimits(me, foes, team) : melee ? meleeAimLimits(foes) : null
		const aimed = limits === null ? foes : aimingWithin(me, foes, limits, Math.max(0, me.mp) + AIM_EXTRA_REACH)
		// Ennemis comptés en proportion des cœurs (`ENEMIES_PER_CORE`) : un par million d'opérations du tour, les plus proches d'abord. Le soigneur
		// du tournoi d'IA garde la carte entière, comme pour la règle « qui me vise ».
		const budget = typeof System !== "undefined" && Number.isFinite(System.maxOperations) ? System.maxOperations : me.cores * OPERATIONS_PER_CORE
		const cap = isAiTournament() && !teamRules && isTeamFight() ? Number.POSITIVE_INFINITY : enemiesForBudget(budget)
		const scored = nearestCounted(me, aimed, cap)
		if (scored.length < aimed.length) log(() => `[Threat] cores cap: ${scored.length}/${aimed.length} enemies (${Math.round(budget / OPERATIONS_PER_CORE)} cores)`, LOG_CONTEXT.THREAT)
		const aims = limits === null ? undefined : (id: number, x: number, y: number): boolean => aimsAt(limits, id, x, y)
		if (aimed.length < foes.length) log(() => `[Threat] aimed at me: ${aimed.length}/${foes.length} enemies (rank ${AIMED_RANK}${perCell ? ", per cell" : ""})`, LOG_CONTEXT.THREAT)
		const update = enemyMemory.updateThreatMap(me, foes, Fight.turn, aliveChests(), team, teamRules && isAiTournament() ? team.filter(isKin) : colossusAllies(me, team, isKin), scored, aims)
		if (update === null) {
			log("[Threat] unavailable", LOG_CONTEXT.THREAT)
			return
		}
		log(() => {
			const safest = update.safestCell === null ? "none" : `(${update.safestCell.x},${update.safestCell.y})`
			return `[Threat] ${update.size}/${update.candidateCells} cells, danger max ${update.maxDanger.toFixed(1)} ` +
				`min ${update.minDanger.toFixed(1)}, safest ${safest}, ${update.enemies} armed enemies, ` +
				`${update.pairsEvaluated} pairs, ${update.lineOfSightCalls} LoS${update.truncated ? ", TRUNCATED" : ""}`
		}, LOG_CONTEXT.THREAT)
	})
}

/**
 * Affichage visuel (contexte ACCESSIBLE_ZONE) de la zone accessible de chaque poireau vivant, dans l'ordre moi,
 * alliés, ennemis, à partir des cases et de la liste d'alliés déjà obtenues par `observeReachableCells` (aucun appel
 * API de plus). Sans effet (et sans calcul) si le contexte est inactif. Aucun effet sur planAct ; une erreur est
 * journalisée sans interrompre le tour.
 */
function displayAccessibleZones(me: Me, allies: EntityList, living: EntityList): void {
	guarded("displayAccessibleZones", () => {
		if (!isLogEnabled(LOG_CONTEXT.ACCESSIBLE_ZONE)) {
			return
		}
		const seen = new Set<number>([me.id])
		const sources: AccessibleZoneSource[] = [
			{ name: me.name, side: "me", reachable: enemyMemory.getReachable(me.id) }
		]
		for (const ally of allies()) {
			if (seen.has(ally.id) || !(ally.life > 0)) {
				continue
			}
			seen.add(ally.id)
			sources.push({ name: ally.name, side: "ally", reachable: enemyMemory.getReachable(ally.id) })
		}
		for (const enemy of living()) {
			if (seen.has(enemy.id)) {
				continue
			}
			seen.add(enemy.id)
			sources.push({ name: enemy.name, side: "enemy", reachable: enemyMemory.getReachable(enemy.id) })
		}
		showAccessibleZones(sources)
	})
}

/**
 * Affichage visuel (contexte DANGER_ZONE) de la carte de danger calculée par `observeThreatMap`. Sans effet si
 * le contexte est inactif ou si la carte est absente. Aucun effet sur planAct.
 */
function displayDangerZone(): void {
	guarded("displayDangerZone", () => {
		if (!isLogEnabled(LOG_CONTEXT.DANGER_ZONE)) {
			return
		}
		showDangerZone(enemyMemory.getThreatMap())
	})
}

/**
 * Affichage visuel (contexte TARGET_ZONE) de la zone visée : toutes les cases que les ennemis peuvent toucher, que je
 * puisse les atteindre ou non. Calculée ici, à la demande, et jamais transmise à planAct : contexte inactif = aucun
 * calcul ; actif, son seul effet sur le plan est le nombre d'opérations déjà consommées (écrit dans le log
 * `Target zone:` ; plafond `TARGET_ZONE_OPERATIONS_FRACTION`, marques non comprises).
 */
function displayTargetZone(me: Me): void {
	guarded("displayTargetZone", () => {
		if (!isLogEnabled(LOG_CONTEXT.TARGET_ZONE)) {
			return
		}
		showTargetZone(enemyMemory.computeTargetZone(me))
	})
}

/**
 * Observation complète du début de tour, dans l'ordre : ennemis, coffres, cases atteignables (et leur affichage),
 * carte de danger (et son affichage), stagnation, puis ouverture de l'historique des actions. Chaque étape est
 * protégée séparément ; la liste des ennemis vivants et celle des alliés ne sont demandées au jeu qu'une fois.
 * Coût journalisé (`OPERATIONS`) : `[Observe] ops: memory <ennemis et coffres>, reachable <cases>, threat <carte de danger>`
 * (l'affichage des zones atteignables, inactif par défaut, compte dans `threat`).
 */
export function observeTurn(me: Me): void {
	const living = enemyList()
	const allies = allyList()
	const start = readOperations()
	observeEnemies(me, living, allies)
	observeChests(me)
	const memory = readOperations()
	observeReachableCells(me, allies, living)
	const reachable = readOperations()
	displayAccessibleZones(me, allies, living)
	observeThreatMap(me, allies, living)
	const threat = readOperations()
	log(() => `[Observe] ops: memory ${memory - start}, reachable ${reachable - memory}, threat ${threat - reachable}`, LOG_CONTEXT.OPERATIONS)
	displayDangerZone()
	displayTargetZone(me)
	observeStagnation(me, living)
	openHistory(me)
}

/**
 * Boost de PM candidat du tour, pour la seconde recherche du planificateur (`TacticalContext.mpBoost`). Lecture seule :
 * ni lancer, ni PT ou PM dépensés ; la zone à PM + gain et sa carte de danger sont calculées à la demande, une fois par
 * demande. Journal `[Boost] MP:` du motif (refus ou candidat). Une erreur est journalisée et vaut « pas de candidat ».
 */
export function mpBoostCandidate(me: Me): NonNullable<TacticalContext["mpBoost"]> {
	return (kind, preparation) => {
		try {
			const reachable = enemyMemory.getReachable(me.id)
			const decision = kind === "unlock"
				? decideMpBoost(me, reachable, aliveEnemies(), TACTICAL_LIMITS.cells, preparation)
				: decideFleeMpBoost(me, reachable, aliveEnemies(), TACTICAL_LIMITS.cells)
			if (decision.option === null || decision.zone === undefined) {
				if (decision.reason !== "") {
					log(() => `[Boost] MP: not a candidate (${kind}): ${decision.reason}`, LOG_CONTEXT.CHIP)
				}
				return null
			}
			const threat = enemyMemory.threatMapFor(me, decision.zone, Fight.turn)
			if (threat === null || threat.truncated || threat.inputsTruncated) {
				log(() => `[Boost] MP: not a candidate (${kind}): danger map of the boosted zone unavailable`, LOG_CONTEXT.CHIP)
				return null
			}
			log(() => `[Boost] MP: candidate (${kind}) ${decision.option!.chip.name} (+${decision.option!.gain} MP, ` +
				`${decision.option!.chip.cost} TP): ${decision.reason}`, LOG_CONTEXT.CHIP)
			return { option: decision.option, reachable: decision.zone, threat, reason: decision.reason }
		} catch (error) {
			reportError("src/Brain/TurnObservation.ts", "mpBoostCandidate", error)
			return null
		}
	}
}

/**
 * Zone atteignable et carte de danger à mes PM + `gain` pour le livre (`TacticalContext.mpZone`). Lecture seule, à la demande :
 * la carte réutilise les entrées ennemies du tour (`threatMapFor`). Null : zone ou carte tronquée, carte absente, opérations
 * au-delà du plafond de recherche (`hasSearchRoom`) ou erreur journalisée ; le livre ne lance alors pas de boost de PM. Carte coupée d'avance
 * (`cutAtFirstNewCell`, fiche 166) : null sans la construire, le livre l'aurait jetée.
 */
export function mpZoneFor(me: Me): NonNullable<TacticalContext["mpZone"]> {
	return (gain) => {
		try {
			if (!hasSearchRoom()) return null
			const reachable = computeReachableCells(me, me.mp + gain, Fight.turn)
			if (reachable.truncated) {
				logSearchCut("boost PM", `cells bound (${reachable.size}+ with ${me.mp + gain} MP, zone truncated)`, `${cutOperations()} repli=livre sans boost de PM`)
				return null
			}
			if (cutAtFirstNewCell(reachable, enemyMemory.getThreatMap())) {
				logSearchCut("boost PM", "operations ceiling", `${cutOperations()} repli=livre sans boost de PM, carte élargie non construite`)
				return null
			}
			const threat = enemyMemory.threatMapFor(me, reachable, Fight.turn)
			return threat === null ? null : { reachable, threat }
		} catch (error) {
			reportError("src/Brain/TurnObservation.ts", "mpZoneFor", error)
			return null
		}
	}
}

/**
 * Zone atteinte avec le saut `chip` et mes PM (fiche 144, `Movement.computeLeapCells`) et sa carte de danger pour le livre
 * (`TacticalContext.leapZone`). Lecture seule, à la demande ; la carte réutilise les entrées ennemies du tour (`threatMapFor`). Null : pas une
 * puce de saut, zone ou carte tronquée, carte coupée d'avance (non construite, fiche 166), opérations au-delà du plafond de recherche, ou erreur
 * journalisée : le livre ne saute pas.
 */
export function leapZoneFor(me: Me): NonNullable<TacticalContext["leapZone"]> {
	return (chip) => {
		try {
			const leap = leapOf(chip)
			if (leap === null || !hasSearchRoom()) return null
			const reachable = computeLeapCells(me, me.mp, Fight.turn, leap)
			if (reachable.truncated) {
				logSearchCut("saut", `cells bound (${reachable.size}+ with ${chip.name}, zone truncated)`, `${cutOperations()} repli=livre sans saut`)
				return null
			}
			if (cutAtFirstNewCell(reachable, enemyMemory.getThreatMap())) {
				logSearchCut("saut", "operations ceiling", `${cutOperations()} repli=livre sans saut, carte élargie non construite`)
				return null
			}
			const threat = enemyMemory.threatMapFor(me, reachable, Fight.turn)
			return threat === null ? null : { reachable, threat }
		} catch (error) {
			reportError("src/Brain/TurnObservation.ts", "leapZoneFor", error)
			return null
		}
	}
}

/**
 * Zone que j'atteins depuis la case de l'ennemi `enemy` avec mes PM (Inversion, `BookSwap.ts` : je prends sa case) et sa carte de danger pour le
 * livre (`TacticalContext.swapZone`). Lecture seule, à la demande (une cible que le livre tue à coup sûr) ; la carte réutilise les entrées ennemies
 * du tour (`threatMapFor`). Null : zone ou carte tronquée, carte coupée d'avance (non construite, fiche 166), opérations au-delà du plafond de
 * recherche, ou erreur journalisée : le livre n'échange pas avec lui.
 */
export function swapZoneFor(me: Me): NonNullable<TacticalContext["swapZone"]> {
	return (enemy) => {
		try {
			if (!hasSearchRoom()) return null
			const reachable = computeReachableCells({ id: me.id, cell: enemy.cell }, me.mp, Fight.turn)
			if (reachable.truncated) {
				logSearchCut("inversion", `cells bound (${reachable.size}+ from #${enemy.id}, zone truncated)`, `${cutOperations()} repli=livre sans inversion`)
				return null
			}
			if (cutAtFirstNewCell(reachable, enemyMemory.getThreatMap())) {
				logSearchCut("inversion", "operations ceiling", `${cutOperations()} repli=livre sans inversion, carte élargie non construite`)
				return null
			}
			const threat = enemyMemory.threatMapFor(me, reachable, Fight.turn)
			return threat === null ? null : { reachable, threat }
		} catch (error) {
			reportError("src/Brain/TurnObservation.ts", "swapZoneFor", error)
			return null
		}
	}
}

/**
 * Observation du tour d'un BULBE (`Team/BulbTurn.ts`) : il s'exécute dans le module de son invocateur et partage donc cette
 * mémoire. Sa zone atteignable et sa carte de danger (positions actuelles, armes et puces ennemies connues de l'invocateur) sont
 * rangées dans SON entrée de la mémoire (`updateAllyContext`), jamais à la place de celles de l'invocateur ; ni attribution des
 * dégâts, ni stagnation, ni historique. Null : zone ou carte indisponible (le bulbe joue alors le plan B). `ceilingFraction` : plafond
 * de sa carte, relatif à son compteur d'entrée (`bulbThreatMapFraction`, `Budgets.ts`), toujours borné par le plafond global.
 */
export function observeForBulb(me: Me, ceilingFraction: number): TacticalContext {
	let context: TacticalContext = { reachable: null, threat: null }
	guarded("observeForBulb", () => {
		context = enemyMemory.updateAllyContext(me, Fight.turn, aliveEnemies(), aliveChests(), { ceilingFraction }, Fight.getAllies())
	})
	return context
}

/**
 * Règle des cibles et modèle des ennemis lus par le livre, les mêmes pour mon tour et le tour d'un bulbe : `hitMe` (invocations qui
 * ont pu me toucher, `mayHaveHitMe`), avance nette observée, soin à ses phases (fiche 149), soin de ses bulbes sur lui (fiche 142), vol de vie (218).
 */
export const teamTargetRule = (id: number): boolean => enemyMemory.mayHaveHitMe(id)
export function enemyModelOptions(): {
	advanceOf: (id: number) => number | null; healOf: (enemy: Entity) => EnemyHeal | null; ownerHealOf: (id: number) => { readonly owner: number; readonly heal: number } | null
	effectChipsOf: (enemy: Entity, me: Entity) => EffectChips | null; stealOf: (enemy: Entity) => EnemySteal | null
} {
	return {
		advanceOf: (id) => enemyMemory.stanceOf(id)?.advance ?? null, healOf: (enemy) => enemyMemory.healOf(enemy),
		ownerHealOf: (id) => enemyMemory.ownerHealOf(id),
		effectChipsOf: (enemy, me) => enemyMemory.effectChipsOf(enemy, me), stealOf: (enemy) => enemyMemory.stealOf(enemy)
	}
}

/** Mémorise mes PV de fin de tour (attribution des dégâts subis au tour suivant) ; `allies` : mes poireaux alliés (part de la perte, `LossShare.ts`). */
export function recordMyTurnEnd(me: Me, allies: readonly Entity[] = []): void {
	guarded("recordMyTurnEnd", () => {
		enemyMemory.endMyTurn(me, Fight.turn, aliveEnemies(), allies)
	})
}
