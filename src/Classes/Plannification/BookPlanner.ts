// @version:5.8
// file version: 137
import { teamOf } from "./BeamTeam.js"
import { LOG_CONTEXT, cutOperations, isBulbTurnLogging, log, logSearchCut } from "../../Toolbox/Logger.js"
import { chestDangerOf, chestZoneOf } from "../Context/ChestDanger.js"
import { cellShareOf } from "../Context/LossShare.js"
import { computeReachableCells } from "../Context/ReachableCells.js"
import { laserKinds } from "../Context/LaserShot.js"
import { aliveChests, isSummon, isTurret } from "../Context/Targets.js"
import type { BodyRef } from "../Context/ThreatMap.js"
import type { LeekProfile } from "../LeekProfile.js"
import {
	BEAM_DEPTH, BEAM_WIDTH, type BeamMeter, type BeamTrace, type DuelState, type FreedParts,
	type SimEnemy, type SimState, type Zone
} from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { bestReadyBoost } from "./BeamVariants.js"
import { aimedCastFrom, aimedMpGainOf } from "./BeamAimedBoost.js"
import { aimedCareCell } from "./BeamAimedCare.js"
import { allyHealersOf } from "./BeamAllyHeal.js"
import { runBeam } from "./BookBeam.js"
import { logRetreatExit } from "./BeamRetreatExit.js"
import { type SimBulb, type SummonOption, bulbModelOf, bulbModelOfEntity, simBulbOf } from "./BookSummon.js"
import { bulbWorthOf, livingBulbOf } from "./BookSummonValue.js"
import { type FriendBody, friendlyFireOf } from "./BookFriendlyFire.js"
import { ZoneSum, zoneSumOf } from "./BookZoneSum.js"
import { criticalHealOf, invincibleEnd } from "../Context/RareEffects.js"
import { isSummonChip, summonLimit } from "../../Team/BulbSummoning.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import { notePlannedDamage } from "./AllySupport.js"
import { bookAimer } from "./BookAim.js"
import { BOOK_DUEL_SEARCH_FRACTION, BookBudget } from "./BookBudget.js"
import { catalogFor, currentCooldownOf } from "./BookCatalog.js"
import { MAX_BOOK_ITEMS } from "./BookItem.js"
import type { Shield } from "./BookDamage.js"
import type { EnemyHeal } from "../Context/EnemyMemory.js"
import { ANTIDOTE_CAST_CHANCE } from "../Context/StatEffects.js"
import {
	type KnownDanger, type MovedEnemy, type ShieldReading, type WeakEnemy, advanceSteps, advanceTowardMe,
	followedDangerOf, followedFreedOf, moverByAdvance, nearestKnownOf, partOf, partsOf, poisonOf, shieldAt, weakenedDangerOf
} from "./BookEnemyModel.js"
import { debuffAt, weakeningOf, weakens } from "./BeamShackle.js"
import { BULB_LOSS_FRACTION, ISOLATION_DISTANCE, LEEK_DEATH_ISOLATED, LEEK_DEATH_TEAM, objectiveOf, type DeathCurve } from "./BookObjective.js"
import { isTeamFight, SITUATION, situationsOf } from "../SituationProfile.js"
import { hasExecutionRoom } from "./ExecutionBudget.js"
import type { TacticalContext, TacticalPlan } from "./TacticalTypes.js"
import { bookEnemiesOf } from "./BookSupportBulbs.js"
import { shieldReadingOf } from "./BookShieldReading.js"
import {
	alliesOf, bookTargets, bulbAidTargets, bulbLifeOf, bulbReadingOf, collateralOf, friendsOf, myHealingOf, myPoisonOf, needyAids, poisonedOf, siblingsOf,
	summonersOf, turretsOf
} from "./BookEntities.js"
import { checkForecast, dangerByEnemy, describe, logBeamInputs, logLaterAids, noteForecast, releaseLine, scoutLine, summonLine, unchosen } from "./BookJournal.js"
import { type Releasable, type Released, releasableOf, releaseFactsOf, releaseItemsOf } from "./BeamRelease.js"
import { laserChecked, laterOf, toPlan } from "./BookToPlan.js"
import { walkLine } from "./BeamWalk.js"
import { leapsOf } from "./BookLeap.js"
import { swapsOf } from "./BookSwap.js"
import { endLine, endedEnv, fightEndOf, fightMaxTurns } from "./BeamEnd.js"
import { stealLine, stealsOf } from "./BeamSteal.js"
import { cutMapLine, readCutMap } from "./BookCutMap.js"
import type { BeamRun, BookOptions } from "./BookOptions.js"
import { summonEnvOf } from "./BookSummonEnv.js"
import { movableBulbsOf, nextTurnRoute, routeLine } from "./BookRoute.js"
import { contagionOf } from "./BookContagion.js"

/**
 * Plan du tour par faisceau sur la table de combos (`BookBeam.ts`), parallèle à `TacticalPlanner.ts` (qu'il ne modifie
 * ni n'appelle). Le tour 1 du meilleur enchaînement devient un `TacticalPlan` exécuté par `executeTacticalPlan` (ordre : boost
 * de PM, bond, approche, boost, protection, aide aux alliés, équipement, puces, tirs, suite, déplacement, invocation en dernier) ;
 * on replanifie à chaque tour (horizon glissant).
 */

/** Aucun item de zone lu sur les autres ennemis (un seul ennemi). */
const NO_ZONE = new ZoneSum([])

/** Faisceau du tour, ou null (données absentes ou périmées, budget épuisé d'entrée, aucun ennemi). */
export function planBeam(me: Me, context: TacticalContext, profile: LeekProfile, options: BookOptions = {}): BeamRun | null {
	const { reachable, threat } = context
	const { living, eligible } = bookTargets(context)
	// Bornes qui écartent le livre (repli : plan conjoint puis plan B) : une ligne rouge, avec la valeur et la borne. Carte coupée après une case
	// lue au moins : le livre joue (fiche 159, `BookCutMap.ts`).
	if (eligible.length > 0 && (reachable?.truncated || threat?.inputsTruncated || threat?.size === 0)) {
		logSearchCut("livre", `truncated data (${reachable?.truncated ? "zone atteignable" : threat?.inputsTruncated ? "données de la carte de danger" : "carte de danger"})`,
			`${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	// Retours nuls sans plan : la cause est écrite (`[Book] no beam: ...`), le repli (plan conjoint puis plan B) joue. Les données tronquées
	// sont déjà refusées plus haut (ligne rouge) ; restent l'absence, la péremption et l'incohérence des données, et le budget.
	const refuse = (cause: string): null => {
		log(() => `[Book] no beam: ${cause}`, LOG_CONTEXT.PLANNING)
		return null
	}
	if (eligible.length === 0) return refuse("no enemy to target")
	if (!reachable) return refuse("reachable zone missing")
	if (!threat) return refuse("threat map missing")
	if (!reachable.isUpToDate(me.id, me.cell, me.mp, Fight.turn)) return refuse("reachable zone out of date (start cell, MP or turn changed)")
	if (threat.entityId !== me.id) return refuse("threat map of another entity")
	if (threat.turn !== Fight.turn) return refuse("threat map of another turn")
	if (threat.candidateCells !== reachable.size) return refuse(`threat map cells (${threat.candidateCells}) differ from the reachable zone (${reachable.size})`)
	if (!hasExecutionRoom()) return refuse("no room left to execute the plan")
	// Fiche 157 : ennemis de l'état, les cibles sous le plafond (`BookTargetCap.ts`) ; null : ligne rouge `enemies bound`, le livre ne peut pas jouer.
	// Fiche 160 : et les bulbes de soutien ennemis (`BookSupportBulbs.ts`) ; `foes` : sans eux, pour les valeurs de mes bulbes et alliés.
	const stateEnemies = bookEnemiesOf(living, eligible, me, threat, options.order?.target)
	if (stateEnemies === null) return null
	const { enemies, foes, supports, effectsOf } = stateEnemies
	// Tourelle adverse à prix : la tuer gagne le combat (`BeamFacts.wins`), quels que soient les poireaux encore vivants.
	const turrets = turretsOf(enemies)

	const order = options.order
	// Je suis un bulbe : ma perte attendue suit la fraction mesurée sur nos bulbes (fiche 179, `BULB_LOSS_FRACTION`) ; ma vie a un prix (plus bas).
	const bulb = isAllySummon(me)
	// Avance et camp passif (`BookLead.ts`, `BookOptions.lead`) : facteur du prix d'un PV de ma perte attendue (au plus 1). Sous l'ordre du chef
	// aussi : un suiveur sec dans un camp à égalité ou en tête ne reste pas loin des siens (combat 56508759, Poireautecteur 10 tours sans rien faire).
	const lead = bulb ? 1 : options.lead ?? 1
	const objective = options.objective ??
		objectiveOf(profile.weights, undefined, bulb ? BULB_LOSS_FRACTION : undefined, order === undefined ? undefined : { kind: order.kind, factor: order.factor }, lead)
	// Duel : actif dès que le compteur de duel (`BookStandoff.ts`) le constate.
	const duel: DuelState | null = options.standoff?.active
		? { accept: options.standoff.accept, riskScale: options.standoff.riskScale, beyond: options.standoff.beyond } : null
	const budget = options.budget ?? new BookBudget(options.workLimit, duel === null ? undefined : BOOK_DUEL_SEARCH_FRACTION)
	const opsStart = budget.ops()
	const catalog = catalogFor(me, enemies)
	if (catalog.book.items.length > MAX_BOOK_ITEMS) {
		logSearchCut("livre", `book items bound (${catalog.book.items.length} > ${MAX_BOOK_ITEMS})`, `${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	budget.link(catalog.book)
	const tablesStart = catalog.book.tablesBuilt
	// Invocation (`BookSummon.ts`) : seulement avec une puce d'invocation ; sans elle, aucun appel d'API et faisceau inchangé. Bulbe
	// modélisé par les données officielles de la puce (`bulbStats`, `bulbChips`) ; mes bulbes sur le terrain jouent dans l'état simulé.
	const summonChips = catalog.chips.filter(isSummonChip)
	// Objectif des bulbes (profil des bulbes, sinon le mien) : leurs tours simulés et ce que vaut leur vie ; seulement avec une puce d'invocation.
	const bulbObjective = summonChips.length === 0 ? objective : objectiveOf((options.bulbProfile ?? profile).weights, undefined, BULB_LOSS_FRACTION)
	const summonOptions: SummonOption[] = []
	const summonNotes: string[] = []
	let rootBulbs: SimBulb[] = []
	let slots = 0
	// Limite du jeu (`Fight.SUMMON_LIMIT`, repli 8) : lue seulement avec une puce d'invocation.
	const limit = summonChips.length > 0 ? summonLimit() : 0
	if (summonChips.length > 0) {
		for (const chip of summonChips) {
			const model = typeof me.summon === "function" ? bulbModelOf(chip, me.level) : null
			if (model !== null) summonOptions.push({ chip, chipIdx: catalog.chipIndex.get(chip)!, model, worth: bulbWorthOf(model) })
			else summonNotes.push(`${chip.name} not modeled (${typeof me.summon !== "function" ? "summon() unavailable" : "bulbStats/bulbChips unavailable"})`)
		}
		// Limite du moteur : invocations vivantes de toute l'équipe (`isAllySummon`) ; seuls mes bulbes (`summoner`) jouent dans le modèle.
		const summons = Fight.getAllies().filter((ally) => isAllySummon(ally) && ally.life > 0)
		slots = limit - summons.length
		// Ce que vaut la vie de chacun (fiche 132), lu une fois sur mon état du tour réel, chiffré par le bulbe lui-même aux poids des bulbes (fiche
		// 173 : poids d'un allié, comme à son vrai tour) : son coût de mort simulé ; son caillou compte depuis son contact à sa case (fiche 183).
		const mine = summons.filter((ally) => ally.summoner?.id === me.id).sort((a, b) => b.id - a.id).map((entity) => simBulbOf(entity, bulbModelOfEntity(entity)))
		const living = mine.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), bulb.cooldowns))
		rootBulbs = mine.map((bulb, i) => ({
			...bulb, death: bulbLifeOf(living[i]!, me, bulb.id, bulbObjective, foes, living.filter((_, j) => j !== i), bulb)
		}))
	}
	const rootCells = [...reachable.entries()]
	// Les coffres sont déjà dans la carte de danger du jeu (`ChestDanger.ts` via `EnemyMemory.updateThreatMap`) : `known` garde le
	// danger SANS coffre, le terme de coffre est rajouté à toute case (zone du tour 1 ou case simulée) par `dangerAt`. Les parts par
	// ennemi (`breakdownAt`, sans coffre) servent à retirer du danger un ennemi mort (`BeamEnv.partAt`). La même zone ferme la marche du
	// progrès (`BeamEnv.chestZone`, fiche 127).
	const chests = aliveChests()
	const chestDanger = chestDangerOf(chests, me.maxLife)
	const chestZone = chestZoneOf(chests)
	const known = new Map<number, KnownDanger>()
	const unread: Cell[] = []
	for (const entry of rootCells) {
		const danger = threat.dangerAt(entry.cell)
		if (danger === null && threat.truncated) { unread.push(entry.cell); continue }
		if (danger === null || !Number.isFinite(danger) || danger < 0) return refuse(`danger of a cell unknown, not finite or negative (${danger})`)
		const cell = entry.cell
		known.set(cell.id, { cell, x: cell.x, y: cell.y, danger: Math.max(0, danger - chestDanger(cell)), parts: threat.breakdownAt(cell), source: threat })
	}
	if (unread.length > 0) { const cut = readCutMap(known, unread, (cell) => threat.aimersAt(cell)); log(() => cutMapLine(cut), LOG_CONTEXT.PLANNING) }
	// Effets de chaque ennemi lus une fois (`getEffects`, 25 opérations) : son poison posé et ses boucliers des tours simulés (fiche 118 :
	// `shieldReadingOf`, relancés par lui ou par un autre ennemi vivant).
	const foeIds = new Set(living.map((enemy) => enemy.id))
	const shieldReadings = new Map<number, ShieldReading>()
	// Puces d'effet des ennemis (fiche 143, `EnemyMemory.effectChipsOf`, une lecture par ennemi) : antidote (mon poison sur lui vaut moins à une
	// phase où il est prêt, `SimEnemy.cleanse`) et réduction d'effets sur moi (mes boucliers valent moins, `SimState.debuff`).
	const cleansers = new Map<number, number>()
	const debuffers: Array<{ readonly id: number; readonly reduction: number; readonly ready: number }> = []
	let shacklers = false
	if (options.effectChipsOf !== undefined) {
		for (const enemy of living) {
			const chips = options.effectChipsOf(enemy, me)
			if (chips?.antidote !== undefined) cleansers.set(enemy.id, chips.antidote)
			if (chips?.debuff !== undefined) debuffers.push({ id: enemy.id, ...chips.debuff })
			shacklers ||= chips?.shackles === true
		}
	}
	// Ennemis invincibles (fiche 145, `invincibleEnd`) : à mon tour simulé k < fin, seule ma mise à mort les touche (`Shield.invincible`).
	const invincibleUntil = new Map<number, number>()
	// Moi invincible (fiche 145) : la phase adverse qui suit mon tour simulé k < fin ne me retire rien (`entryAt`, `dangerAt`).
	const meInvincible = invincibleEnd(me)
	// Fiche 152 : ce que mes réductions d'effets trouveraient sur chaque ennemi (boucliers, boosts, poisons), lu sur les mêmes effets.
	const releaseItems = releaseItemsOf(catalog)
	const releasables = new Map<number, Releasable>()
	const rootEnemies = enemies.map((enemy) => {
		const effects = effectsOf(enemy)
		const reading = shieldReadingOf(enemy, effects, foeIds)
		shieldReadings.set(enemy.id, reading)
		if (releaseItems.length > 0) releasables.set(enemy.id, releasableOf(enemy, effects, reading))
		const end = invincibleEnd(enemy, effects)
		if (end > 0) invincibleUntil.set(enemy.id, end)
		const read = poisonedOf({ enemy, cell: enemy.cell, life: enemy.life, ...(supports.has(enemy.id) ? { support: true as const } : {}) }, effects)
		return cleansers.get(enemy.id) === 0 ? { ...read, cleanse: ANTIDOTE_CAST_CHANCE } : read
	})
	const rootDebuff = debuffAt(debuffers, rootEnemies, 0)
	// Poison posé sur moi (fiche 196, `myPoisonOf`) : il tombe au début de mes prochains tours (limite létale, `BeamFacts.poisonDueOf` ; PV, `nextState`).
	// Soin sur la durée posé sur moi (fiche 201, `myHealingOf`) : rendu au début de mes prochains tours (`nextState`), avant le poison qu'il précède.
	const myEffects = me.effects ?? []
	// Poison qui se propage (Covid, `BookContagion.ts`) : reçu sur ma case finale près d'un porteur ; null sans un tel item au livre ni porteur ennemi.
	const contagion = contagionOf(catalog.book, enemies, effectsOf, myEffects)
	const rootPoison = myPoisonOf(myEffects, meInvincible)
	const rootHealing = myHealingOf(myEffects)
	const root: SimState = {
		cell: me.cell, life: me.life, tp: me.tp, mp: me.mp, cooldowns: catalog.chips.map(currentCooldownOf),
		buffs: catalog.buffs, shields: catalog.shields, enemies: rootEnemies,
		held: me.weapon === null ? -1 : catalog.book.items.findIndex((item) => item.ref === me.weapon), bulbs: rootBulbs,
		...(rootDebuff === undefined ? {} : { debuff: rootDebuff }), ...(options.opening === true ? { opening: true } : {}),
		...(rootPoison === undefined ? {} : { poison: rootPoison }), ...(rootHealing === undefined ? {} : { healing: rootHealing })
	}
	const release = releaseFactsOf(releaseItems, releasables)
	// Bouclier de chaque ennemi par tour simulé (`shieldAt`, sans appel au jeu), mémoïsé par (ennemi, tour) ; tour 0 : la valeur lue. Sous ma
	// réduction d'effets (fiche 152, `released`) : relu, sans mémo.
	const shieldsByTurn = new Map<number, Shield[]>()
	const shieldsAt = (enemy: Entity, k: number, released?: Released, gone?: readonly number[]): Shield => {
		if (released !== undefined || gone !== undefined) {
			const reading = shieldReadings.get(enemy.id)
			if (reading === undefined) return shieldsAt(enemy, k)
			const shield = shieldAt(reading, k, released, gone)
			return k < (invincibleUntil.get(enemy.id) ?? 0) ? { ...shield, invincible: true } : shield
		}
		let byTurn = shieldsByTurn.get(enemy.id)
		if (byTurn === undefined) shieldsByTurn.set(enemy.id, byTurn = [])
		let shield = byTurn[k]
		if (shield === undefined) {
			const reading = shieldReadings.get(enemy.id)
			byTurn[k] = shield = reading === undefined ? { relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0 } : shieldAt(reading, k)
			if (k < (invincibleUntil.get(enemy.id) ?? 0)) byTurn[k] = shield = { ...shield, invincible: true }
		}
		return shield
	}
	const toZone = (cells: ReadonlyArray<{ cell: Cell; cost: number }>): Zone =>
		({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
	const rootZone = toZone(rootCells)
	// Boost de PM prêt : zone et carte de danger à PM + gain, demandées à l'observation (une fois). Indisponibles (tronquées, danger
	// inconnu, plafond d'opérations) : pas de boost de PM au tour 0, le reste du livre est inchangé. Les cases en plus entrent dans
	// `known` (le danger des tours simulés les voit) ; la carte de PM + gain n'a pas le danger des coffres, `dangerAt` l'ajoute.
	// PM visés (fiche 200, `BeamAimedBoost.ts`) : gain lu de ma case, ennemis du tour réel (alliés non comptés : aucun boost visé connu ne les vise).
	const mpGain = context.mpZone === undefined ? 0 : Math.max(bestReadyBoost({ me, catalog }, root, "mp")?.gain ?? 0, aimedMpGainOf(catalog, root,
		{ cellAt: (x, y) => Field.cellFromXY(x, y), lineOfSight: (from, to) => Field.lineOfSight(from, to) }))
	const boosted = mpGain > 0 ? context.mpZone!(mpGain) : null
	let boostedZone: Zone | null = null
	if (boosted !== null && !boosted.reachable.truncated && !boosted.threat.truncated && !boosted.threat.inputsTruncated) {
		const extra: KnownDanger[] = []
		const entries = [...boosted.reachable.entries()]
		for (const entry of entries) {
			const danger = boosted.threat.dangerAt(entry.cell)
			if (danger === null || !Number.isFinite(danger) || danger < 0) { extra.length = 0; break }
			const cell = entry.cell
			extra.push({ cell, x: cell.x, y: cell.y, danger, parts: boosted.threat.breakdownAt(cell), source: boosted.threat })
		}
		if (extra.length === entries.length) {
			for (const entry of extra) if (!known.has(entry.cell.id)) known.set(entry.cell.id, entry)
			boostedZone = toZone(entries)
		}
	}
	// Fiche 328 : aux tours simulés, mes bulbes qui peuvent bouger ne sont plus des murs (ils jouent après moi, `BookRoute.ts`) ; tour réel inchangé.
	const walkers = movableBulbsOf(me)
	const simulatedWalls = walkers.length === 0 ? {} : { ignoreEntityIds: walkers }
	// Sauts prêts (fiche 144, `BookLeap.ts`) : zone et danger du tour réel (cases en plus dans `known`), zones des tours simulés.
	const leaps = leapsOf(me, context, catalog, root.cooldowns, known, budget, simulatedWalls)
	// Inversion (`BookSwap.ts`) : zone et danger autour de la case d'une cible tuée à coup sûr, demandés au faisceau du tour joué (cases dans `known`).
	const swapZone = swapsOf(context, catalog, known)
	// Caches à clé numérique : identifiants de case < 4096, PM < 128.
	const zones = new Map<number, Zone>()
	const sight = new Map<number, boolean>()
	// Case connue d'une case (elle-même, sinon la plus proche) : danger et parts par ennemi se lisent sur la même entrée mémoïsée.
	const nearestKnown = nearestKnownOf(known)
	// Fiche 114 : aux tours simulés, un ennemi vivant que l'état a déplacé (case ≠ sa case du tour réel) menace par sa capacité depuis sa case
	// simulée (`followedDangerOf`) ; une entrée par (ennemis de l'état, case), que danger, parts, poison, corps et soin lisent tous. Fiche 143 : à
	// tout tour, un ennemi que mes entraves couvrent pendant la phase (`SimEnemy.shackled`) y menace à PM, PT, force et magie réduits
	// (`weakenedDangerOf`) ; sa force et sa magie du tour réel sont lues une fois, à la première entrave.
	const realCells = new Map<number, number>()
	for (const enemy of root.enemies) realCells.set(enemy.enemy.id, enemy.cell.id)
	const enemyStats = new Map<number, { readonly strength: number; readonly magic: number }>()
	const statsOf = (entity: Entity): { readonly strength: number; readonly magic: number } => {
		let stats = enemyStats.get(entity.id)
		if (stats === undefined) enemyStats.set(entity.id, stats = { strength: entity.strength ?? 0, magic: entity.magic ?? 0 })
		return stats
	}
	const followers = new WeakMap<readonly SimEnemy[], ((cell: Cell) => KnownDanger | null) | null>()
	const followerOf = (enemies: readonly SimEnemy[]): ((cell: Cell) => KnownDanger | null) | null => {
		let follower = followers.get(enemies)
		if (follower === undefined) {
			const moved: MovedEnemy[] = []
			const weak: WeakEnemy[] = []
			for (const enemy of enemies) {
				if (!(enemy.life > 0)) continue
				const id = enemy.enemy.id
				const at = enemy.cell
				// Tour réel : aucun déplacé (les ennemis y sont à leur case).
				if (realCells.get(id) !== at.id) moved.push({ id, x: at.x, y: at.y })
				const weakening = weakeningOf(enemy.shackled)
				if (weakens(weakening)) weak.push({ id, x: at.x, y: at.y, ...weakening, stats: statsOf(enemy.enemy) })
			}
			follower = null
			if (moved.length > 0 || weak.length > 0) {
				const memo = new Map<number, KnownDanger | null>()
				follower = (cell) => {
					let entry = memo.get(cell.id)
					if (entry === undefined) {
						const own = known.get(cell.id)
						const x = own?.x ?? cell.x
						const y = own?.y ?? cell.y
						entry = moved.length === 0 ? nearestKnown(cell) : followedDangerOf(nearestKnown(cell), moved, x, y)
						if (weak.length > 0) { budget.tick(weak.length); entry = weakenedDangerOf(entry, weak, x, y) }
						memo.set(cell.id, entry)
					}
					return entry
				}
			}
			followers.set(enemies, follower)
		}
		return follower
	}
	// Les lectures d'un même état se suivent (`expandTurn`, `nextState`) : son suiveur est gardé jusqu'à l'état suivant.
	let lastEnemies: readonly SimEnemy[] | null = null
	let lastFollower: ((cell: Cell) => KnownDanger | null) | null = null
	// Tour réel sans item qui entrave (fiche 143), réduction d'effets (fiche 152) ni boost de bulbe de soutien (fiche 160) : la carte, sans suiveur.
	const shackling = catalog.book.shackling !== 0 || release !== undefined || stateEnemies.boosted
	const entryAt = (cell: Cell, k: number, enemies: readonly SimEnemy[] | undefined): KnownDanger | null => {
		// Moi invincible pendant la phase adverse qui suit mon tour simulé k (fiche 145) : aucun coup, aucun poison ne me retire rien.
		if (k < meInvincible) return null
		if (enemies === undefined || (k === 0 && !shackling)) return nearestKnown(cell)
		if (enemies !== lastEnemies) { lastEnemies = enemies; lastFollower = followerOf(enemies) }
		return lastFollower === null ? nearestKnown(cell) : lastFollower(cell)
	}
	// Fraction de la perte attendue d'une case (fiche 116) : moyenne des fractions apprises (`lossRateOf`, lue une fois par ennemi) des ennemis de
	// son entrée, sans ceux de `removed`, pondérée par leur part de la carte ; le danger forfaitaire d'un coffre (`chest`) y garde la fraction de
	// l'objectif (`chestRate`). Sans part d'ennemi vivant, aucune : la fraction de l'objectif. En équipe, la fraction de chaque ennemi monte
	// quand la case est devant mes poireaux alliés face à lui ; à hauteur et derrière : inchangée (`LossShare.ts`).
	const lossRateOf = options.lossRateOf
	const shareAt = lossRateOf === undefined ? null : cellShareOf(options.allies ?? [], (id) => bodyAt.get(id))
	const enemyRates = new Map<number, number>()
	const chestRate = lossRateOf === undefined ? 0 : objective.expectedLoss(1)
	const rateOfEntry = (entry: KnownDanger | null, removed: readonly number[], chest: number, cell: Cell, enemies: readonly SimEnemy[]): number | undefined => {
		if (lossRateOf === undefined || entry === null || entry.parts === undefined) return undefined
		let total = 0
		let weighted = 0
		for (const part of entry.parts) {
			if (removed.length > 0 && removed.includes(part.enemyId)) continue
			let rate = enemyRates.get(part.enemyId)
			if (rate === undefined) enemyRates.set(part.enemyId, rate = lossRateOf(part.enemyId))
			total += part.damage
			weighted += part.damage * (shareAt === null ? rate : rate * shareAt(cell, part.enemyId, enemies))
		}
		return total > 0 ? (weighted + chest * chestRate) / (total + chest) : undefined
	}
	// Soin des ennemis de l'état à leurs phases simulées (fiche 149), lu une fois par ennemi.
	const heals = new Map<number, EnemyHeal>()
	if (options.healOf !== undefined) {
		for (const enemy of enemies) {
			const heal = options.healOf(enemy)
			if (heal !== null) heals.set(enemy.id, heal)
		}
	}
	const steals = stealsOf(enemies, options.stealOf, (id) => lossRateOf?.(id) ?? objective.expectedLoss(1))
	// Fiche 210 : corps des ennemis morts (de l'état, ou tués par l'étape) retirés des chemins et de la vue des survivants, relus sur la carte
	// de la case connue (`ThreatMap.withoutBodies`) aux positions du tour réel (le moteur les y bloque) ; mémoïsé par (case connue, morts).
	const bodyAt = new Map<number, BodyRef>()
	for (const enemy of living) { const cell = enemy.cell; bodyAt.set(enemy.id, { id: enemy.id, x: cell.x, y: cell.y }) }
	const freedParts = new Map<KnownDanger, Map<string, FreedParts | null>>()
	// Entrée suivie : sa case connue relue sans les corps, puis ses ennemis déplacés gardent leur capacité (`followedFreedOf`).
	const freedOf = (entry: KnownDanger, ids: readonly number[], key: string): FreedParts | null => {
		let memo = freedParts.get(entry)
		if (memo === undefined) freedParts.set(entry, memo = new Map())
		let found = memo.get(key)
		if (found === undefined) {
			if (entry.known !== undefined) found = followedFreedOf(entry, freedOf(entry.known, ids, key), ids)
			else {
				budget.tick(1)
				const bodies: BodyRef[] = []
				for (const id of ids) { const body = bodyAt.get(id); if (body !== undefined) bodies.push(body) }
				const parts = entry.source!.withoutBodies(entry.cell, bodies)
				found = null
				if (parts !== null) {
					// Danger en plus : parts relues des survivants moins leurs parts de la carte (jamais négatif : une relecture ne baisse pas une part).
					let gain = 0
					for (const part of parts) gain += part.damage
					for (const part of entry.parts ?? []) if (!ids.includes(part.enemyId)) gain -= part.damage
					found = { gain: Math.max(0, gain), parts }
				}
			}
			memo.set(key, found)
		}
		return found
	}
	const freedAt = (cell: Cell, k: number, gone: readonly number[], enemies?: readonly SimEnemy[]): FreedParts | null => {
		const entry = entryAt(cell, k, enemies)
		if (entry === null || entry.source === undefined) return null
		const ids = [...new Set(gone)].sort((a, b) => a - b)
		return freedOf(entry, ids, ids.join(","))
	}
	const trace: BeamTrace = { retreat: profile.allowHiding && me.mp > 0, candidates: [], groups: new Map() }
	const meter: BeamMeter = { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 }
	const lineOfSight = (from: Cell, to: Cell): boolean => {
		const id = from.id * 4096 + to.id
		let seen = sight.get(id)
		if (seen === undefined) { budget.tick(1); meter.lineOfSight++; sight.set(id, seen = Field.lineOfSight(from, to)) }
		return seen
	}
	const aimer = bookAimer(catalog.book, {
		lineOfSight, cellAt: (x, y) => Field.cellFromXY(x, y), kindOf: laserKinds(me), tick: (units) => budget.tick(units)
	})
	// Fiche 145 : soin de mes coups critiques (passif `CRITICAL_TO_HEAL` de mes armes) ; mes tours simulés où je suis invincible.
	const criticalHeal = criticalHealOf(me.weapons ?? [])
	// Mes lancers de zone sur les autres ennemis de leur zone (fiche 145) : seulement avec un item de zone au livre et deux ennemis au moins.
	const zone = enemies.length > 1 ? zoneSumOf(catalog.book.items) : NO_ZONE
	// Invocation (`BookSummonEnv.ts`) : cases d'invocation, pas et boosts de bulbe mémoïsés ; null sans puce d'invocation.
	const summon = summonEnvOf(me, catalog, objective, bulbObjective, budget, known, lineOfSight, summonChips, summonOptions, slots, rootBulbs)
	// Mes coups de zone sur mes entités amies (fiche 128) : seulement si un item de zone du livre peut en toucher une. Mêmes entités et prix pour
	// les coups de zone ennemis sur ma case finale qui les toucheraient (fiche 308, `BookOptions.collateral`).
	const fire = friendlyFireOf(catalog.book.items)
	const pricedFriends = (): FriendBody[] => friendsOf(me, objective, rootBulbs, foes.reduce((sum, enemy) => sum + Math.max(0, enemy.life), 0), foes)
	const bodies = fire.bits === 0 ? [] : pricedFriends()
	const friends = fire.bits !== 0 && (bodies.length > 0 || summon !== null) ? { fire, bodies } : null
	if (bodies.length > 0) {
		log(() => `[Book] friends in my zone shots: ${bodies.map((body) => `#${body.id} ${body.price.toFixed(2)}/HP`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	// Prix lus seulement si une case a du collatéral (sans item de zone ennemi qui touche un ami avec moi : aucun).
	const collateral = options.collateral === true ? collateralOf(threat, fire.bits === 0 ? pricedFriends : () => bodies, objective) : null
	// Mes poireaux alliés dont une mise à mort épargne les PV (fiche 185, `BeamTeam.ts`).
	const team = teamOf(me, objective)
	// Poireaux alliés, avec ce qu'une protection lit d'eux si une de mes puces les protège (fiche 146).
	const allies = alliesOf(me, options.allies, profile.allowHealing, catalog, objective, foes,
		options.leaderId == null ? undefined : { id: options.leaderId, factor: profile.leaderGuardFactor })
	// Un poireau allié blessé au tour réel : un soin sur la durée seul (Vaccin, Sérum) reste proposé à mes PV pleins.
	const teamHurt = allies.some((ally) => ally.missing > 0)
	// Mes bulbes reçoivent les boosts dont un effet les atteint (fiche 141), les bulbes de mon camp mes protections (fiche 146) : cibles des
	// soutiens du tour 1 avec les poireaux alliés.
	const bulbTargets = bulbAidTargets(me, catalog, objective, foes, rootBulbs)
	const aidTargets = bulbTargets.length === 0 ? allies : [...allies, ...bulbTargets]
	// Zones de soutien de ma marche (fiches 126, 130 et 137) : les soins et boosts d'allié que le tour 1 note, si mon profil note leur terme ;
	// le soin d'un allié qui annonce une perte attendue (`BookOptions.expectedLossOf`) compte ses PV manquants prévus.
	const needy = needyAids(me, catalog, aidTargets, profile.weights, profile.allowHealing ? options.expectedLossOf : undefined)
	// Objectif de soin ou de boost du bulbe (fiche 308) : sa marche vise la zone d'où sa puce atteint l'allié nommé (`walkOf`).
	const orderedAlly = order === undefined || order.chip === null ? undefined : allies.find((ally) => ally.entity.id === order.target)
	// Poireaux alliés soigneurs (fiche 136) : leurs puces, sagesse et zone lues une fois par recherche ; leur soin me revient après mes tours simulés.
	const allyHealers = options.reachableOf === undefined ? []
		: allyHealersOf(me, options.allies ?? [], options.reachableOf, lineOfSight, (units) => budget.tick(units))
	const advanceOf = options.advanceOf
	// Je suis un bulbe (fiche 132) : ma vie a un prix, ce que je vaux encore pour mon invocateur ; un tour mortel le paie une fois par enchaînement.
	// Ses autres bulbes vivants passent avant moi (fiche 133) ; mon caillou compte depuis mon contact à ma case (fiche 183).
	const reading = bulb ? bulbReadingOf(me, []) : null
	const death = reading === null ? undefined
		: bulbLifeOf(reading.living, me.summoner ?? null, me.id, objective, foes, siblingsOf(me), reading.body)
	// Bulbes ennemis vivants qui soignent leur invocateur (fiche 142), par invocateur : ciblés ou non (hors de l'état, il vit à chaque phase simulée).
	const nurses = new Map<number, Array<{ readonly id: number; readonly heal: number }>>()
	if (options.ownerHealOf !== undefined) {
		for (const enemy of living) {
			const nurse = options.ownerHealOf(enemy.id)
			if (nurse === null || !(nurse.heal > 0)) continue
			const list = nurses.get(nurse.owner)
			if (list === undefined) nurses.set(nurse.owner, [{ id: enemy.id, heal: nurse.heal }])
			else list.push({ id: enemy.id, heal: nurse.heal })
		}
	}
	// Fin du combat dans l'horizon (fiche 156, `BeamEnd.ts`) : aucun tour simulé après mon dernier ; la phase adverse qui le suit, sans les
	// ennemis qui ont joué avant moi dans la manche ; l'étape de ce dernier tour vaut l'issue.
	const maxTurns = fightMaxTurns()
	const end = fightEndOf(me, living, Fight.turn, maxTurns, options.depth ?? BEAM_DEPTH)
	const depth = end === null ? options.depth ?? BEAM_DEPTH : Math.min(options.depth ?? BEAM_DEPTH, end.last + 1)
	// Part de chaque ennemi du danger de nos cases au tour réel (fiche 193, `BeamEnv.teamPartOf`) : ma case et celles de mes alliés vivants, lue
	// une fois, à la première prime d'un poireau ennemi qui n'est pas le dernier.
	let teamParts: Map<number, number> | null = null
	const teamPartOf = (enemyId: number): number => {
		if (teamParts === null) {
			const parts = teamParts = new Map<number, number>()
			for (const cell of [me.cell, ...Fight.getAllies().filter((ally) => ally.id !== me.id && ally.life > 0).map((ally) => ally.cell)]) {
				for (const part of partsOf(entryAt(cell, 0, rootEnemies))) parts.set(part.enemyId, (parts.get(part.enemyId) ?? 0) + part.damage)
			}
		}
		return teamParts.get(enemyId) ?? 0
	}
	// Courbe de mort du poireau par case finale en combat d'équipe (`BeamEnv.leekDeathAt`) : isolée sans poireau allié vivant à moins de
	// `ISOLATION_DISTANCE` cases (ni bulbe ni tourelle), d'équipe sinon ; lue une fois par case.
	const teamDeath = death === undefined && isTeamFight()
	// Poireaux alliés vivants (ni bulbe ni tourelle) en équipe, en guerre et en combat d'éleveur : courbe isolée (équipe et guerre) et cohésion.
	const grouping = death === undefined && (isTeamFight() || situationsOf(me).includes(SITUATION.eleveur))
	const allyLeeks = grouping ? Fight.getAllies().filter((ally) => ally.id !== me.id && ally.life > 0 && !isSummon(ally) && !isTurret(ally)) : []
	const allyCells = teamDeath ? allyLeeks.map((ally) => ally.cell) : []
	// Cohésion (`BeamEnv.group`, `COHESION_RADIUS`) : le poireau allié le plus proche de niveau au moins égal au mien, sinon le plus proche.
	const gap = (ally: Entity): number => Math.abs(ally.cell.x - me.cell.x) + Math.abs(ally.cell.y - me.cell.y)
	const nearest = (list: readonly Entity[]): Entity | undefined => list.reduce<Entity | undefined>((best, ally) => best === undefined || gap(ally) < gap(best) ? ally : best, undefined)
	const group = isSummon(me) ? undefined : nearest(allyLeeks.filter((ally) => ally.level >= me.level)) ?? nearest(allyLeeks)
	const curves = new Map<number, DeathCurve>()
	const leekDeathAt = (cell: Cell): DeathCurve => {
		let curve = curves.get(cell.id)
		if (curve === undefined) {
			curve = allyCells.some((ally) => Math.abs(ally.x - cell.x) + Math.abs(ally.y - cell.y) < ISOLATION_DISTANCE) ? LEEK_DEATH_TEAM : LEEK_DEATH_ISOLATED
			curves.set(cell.id, curve)
		}
		return curve
	}
	const env: BeamEnv = endedEnv({
		me, catalog, objective, ...(death === undefined ? teamDeath ? { leekDeath: LEEK_DEATH_TEAM, leekDeathAt } : {} : { death }), ...(group === undefined ? {} : { group }), budget, meter, rootMpGain: boostedZone === null ? 0 : mpGain,
		mover: options.mover ?? (advanceOf === undefined ? advanceTowardMe : moverByAdvance(advanceOf)),
		// Même hypothèse que `mover` (sans `mover` imposé) : PM dont il avance par tour simulé, lus par le crédit d'un boost sans tir.
		...(options.mover !== undefined || advanceOf === undefined ? {} : { stepsOf: (enemy: Entity) => advanceSteps(advanceOf(enemy.id), enemy.mp) }),
		...(options.keepOf === undefined ? {} : { keepOf: options.keepOf }),
		allowRetreat: profile.allowHiding, duel, deepen: options.deepen, trace, summon, ...(options.everyCandidate === true ? { everyCandidate: true } : {}),
		...(leaps === null ? {} : leaps), ...(swapZone === null ? {} : { swapZone }),
		zone(state, k, mp) {
			if (k === 0) return mp > me.mp && boostedZone !== null ? boostedZone : rootZone
			const id = (k * 4096 + state.cell.id) * 128 + mp
			let zone = zones.get(id)
			if (zone === undefined) {
				const computed = computeReachableCells({ id: me.id, cell: state.cell }, mp, Fight.turn + k, simulatedWalls)
				budget.tick(computed.size * 4)
				zones.set(id, zone = toZone([...computed.entries()]))
			}
			return zone
		},
		shieldAt: shieldsAt, ...(release === undefined ? {} : { release }), ...(supports.size === 0 ? {} : { supports }),
		dangerAt: contagion === null ? (cell, k, enemies) => k < meInvincible ? 0 : (entryAt(cell, k, enemies)?.danger ?? 0) + chestDanger(cell)
			: (cell, k, enemies) => k < meInvincible ? 0 : (entryAt(cell, k, enemies)?.danger ?? 0) + chestDanger(cell) + (contagion(cell, k, enemies)?.first ?? 0),
		partAt: (cell, enemyId, k, enemies) => partOf(entryAt(cell, k, enemies), enemyId),
		poisonAt: contagion === null ? (cell, k, enemies) => poisonOf(entryAt(cell, k, enemies)) : (cell, k, enemies) => {
			const own = poisonOf(entryAt(cell, k, enemies))
			const caught = k < meInvincible ? null : contagion(cell, k, enemies)
			return caught === null || caught.later.length === 0 ? own : [...own, { enemyId: me.id, later: caught.later }]
		},
		partsAt: (cell, k, enemies) => partsOf(entryAt(cell, k, enemies)),
		...(lossRateOf === undefined ? {} : {
			lossRateAt: (cell: Cell, k: number, enemies: readonly SimEnemy[], removed: readonly number[]) => rateOfEntry(entryAt(cell, k, enemies), removed, chestDanger(cell), cell, enemies)
		}),
		// Carte faite à la main (tests) : aucune relecture possible, le faisceau ne la demande pas.
		...(threat.rereadsBodies ? { freedAt } : {}),
		lineOfSight, cellAt: (x, y) => Field.cellFromXY(x, y),
		aim: aimer.bits,
		...(criticalHeal > 0 ? { criticalHeal } : {}), ...(catalog.book.selfHealing ? { selfHealing: true as const } : {}),
		...(zone.bits === 0 ? {} : { zoneSum: zone, aimCell: aimer.cellOf, spread: (shot: Cell, enemy: Cell, others: readonly Cell[]) => aimer.spread(shot, enemy, others).bits }),
		...(heals.size === 0 ? {} : { heals }),
		...(nurses.size === 0 ? {} : { nurses }), ...(steals === null ? {} : { steals }),
		...(cleansers.size === 0 ? {} : { cleansers }), ...(debuffers.length === 0 ? {} : { debuffers }),
		...(shacklers ? { shacklers: true } : {}),
		supportAllowed: (state) => ({
			heal: profile.allowHealing && state.life < (state.maxLife ?? me.maxLife), shield: profile.allowShielding, life: profile.allowHealing,
			team: profile.allowHealing && teamHurt
		}),
		allies, ...(bulbTargets.length === 0 ? {} : { aidTargets }), ...(needy.length === 0 ? {} : { needy }), ...(allyHealers.length === 0 ? {} : { allyHealers }),
		...(chestZone === null ? {} : { chestZone }), ...(friends === null ? {} : { friends }),
		...(collateral === null ? {} : { collateral }), ...(team.length === 0 ? {} : { team }), teamPartOf,
		...(order === undefined ? {} : {
			order: { kind: order.kind, target: order.target, ...(orderedAlly === undefined || order.chip === null ? {} : { zone: { ally: orderedAlly, chip: order.chip } }) }
		}),
		summoners: summonersOf(enemies), ...(stateEnemies.outside > 0 ? { outside: stateEnemies.outside } : {}),
		...(turrets === null ? {} : { turrets })
	}, end)
	logBeamInputs(allyHealers, needy, heals, enemies, depth, nurses, eligible, living, supports, root, shieldReadings, shieldsAt)
	const opsPrepared = budget.ops()
	const result = runBeam(env, root, options.width ?? BEAM_WIDTH, depth)
	// Fin du combat dans l'horizon : ligne essentielle sous le quota du journal (fiche 159), sauf au tour d'un bulbe (fiche 309).
	if (end !== null) log(() => endLine(env, result, living, Fight.turn, maxTurns), LOG_CONTEXT.PLANNING, { essential: !isBulbTurnLogging() })
	log(() => `[Book] profile ${objective.name}: depth ${result.depth}, ${result.beam.length} plans, ${budget.work} work units, ` +
		`${catalog.book.tablesBuilt} tables${result.cut ? `, cut: ${result.cut}` : ""}${result.skipped ? `, skipped ${result.skipped}` : ""}` +
		`${duel ? `, duel +${duel.beyond} (accept ${duel.accept}, risk x${duel.riskScale})` : ""}`, LOG_CONTEXT.PLANNING)
	// ` tables <n>` : tables de mon livre construites pendant cette recherche (`tablesBuilt` est cumulé sur le combat ; fiche 118).
	log(() => `[Book] ops: prepare ${opsPrepared - opsStart}, beam ${budget.ops() - opsPrepared} (units are not ops)` +
		`, levels ${result.levels.map((level, i) => `${i + 1}:${level.nodes}n/${level.ops}${level.cut ? "!" : ""}` +
			` (cand ${level.candidates}, retreat ${level.retreat}, support ${level.support}${summon === null ? "" : `, summon ${level.summon}`}, rest ${level.rest}, LoS ${level.lineOfSight})`).join(" ")}` +
		`, tables ${catalog.book.tablesBuilt - tablesStart}`, LOG_CONTEXT.PLANNING)
	// ` beyond <b>` : crédit des bonus encore actifs après le dernier tour simulé, compris dans le total (`BeamNode.beyond`, fiche 123).
	// ` bulb now <v> (boost <b>)` : valeur du bulbe invoqué corrigée par les gains relus de sa protéine (`BeamNode.summoned`, fiche 124) ;
	// ` next summon <n>` : crédit de la prochaine invocation au-delà du dernier tour simulé (`BeamNode.nextSummon`, fiche 124) ; ` ally heal <PV>` :
	// PV que mes poireaux alliés soigneurs me rendent en espérance dans l'enchaînement (`SimState.aided`, fiche 136), valeur comprise dans le total.
	for (const node of result.beam) {
		const bulb = node.summoned !== undefined && node.summoned.planned.length > 0
			? ` bulb now ${node.summoned.value.total.toFixed(1)} (boost ${node.summoned.value.boost.toFixed(1)})` : ""
		log(() => `[Book] beam ${node.score.toFixed(1)}: ${describe(node, catalog.book.items)}${bulb}${node.beyond ? ` beyond ${node.beyond.toFixed(1)}` : ""}` +
			`${node.nextSummon ? ` next summon ${node.nextSummon.toFixed(1)}` : ""}${node.state.aided ? ` ally heal ${node.state.aided.toFixed(1)}` : ""}`, LOG_CONTEXT.PLANNING)
	}
	// Tour 1 retenu sur une case de meilleure sortie (fiche 158) : sa lecture et celle de la case de repli du groupe.
	logRetreatExit(env, result.best)
	if (steals !== null && result.best !== null) log(() => stealLine(env, result.best!), LOG_CONTEXT.PLANNING)
	if (summon !== null) log(() => summonLine(summon, limit, summonNotes, root, result, trace, catalog.book.items), LOG_CONTEXT.PLANNING)
	// Zones de la marche du tour joué et leur valeur (fiche 137), déjà calculées par la recherche ; absente avec une seule zone.
	const walked = walkLine(env, root)
	if (walked !== null) log(() => `[Book] walk zones: ${walked}`, LOG_CONTEXT.PLANNING)
	// Éclaireur d'approche (fiche 149) : ce que le faisceau en a fait ; aucune ligne sans éclaireur.
	const scout = result.scout
	if (scout !== undefined) log(() => scoutLine(scout, result.beam, catalog.book.items), LOG_CONTEXT.PLANNING)
	return {
		result, catalog, work: budget.work, trace, ops: { prepare: opsPrepared - opsStart, beam: budget.ops() - opsPrepared }, budgetFraction: budget.fraction,
		aimCell: aimer.cellOf, partsAt: (cell) => partsOf(nearestKnown(cell)), objective, targets: enemies,
		// Fiche 328 : la route de mon tour 2 ne sert qu'à mes bulbes qui jouent après moi (mobiles, ou invoqué au tour 1).
		routeOf: (node) => {
			if (walkers.length === 0 && (node.steps[0]?.summon ?? null) === null) return null
			const before = budget.ops()
			const route = nextTurnRoute(env, node, result.beam)
			if (route !== null) log(() => routeLine(route, budget.ops() - before), LOG_CONTEXT.PLANNING)
			return route
		},
		boostCell: (aimed, from, state) => aimedCastFrom(env, state, aimed, from, from.x, from.y)?.cell ?? null,
		careCell: (support, from, state) => support.aim === undefined ? null : aimedCareCell(env, state, support.chip, support.aim, from)
	}
}

/**
 * Plan du tour, ou null sans faisceau (données absentes ou périmées, budget, aucun ennemi) ou si le contrôle du laser écarte tous ses
 * plans : l'appelant a un repli. Un tour 1 vide (rester sur place, ne rien dépenser) est le verdict du score : il est rendu.
 * Le plan rendu laisse les dégâts prévus de ses tours simulés suivants (`notePlannedDamage`) : la valeur d'un boost lancé sur moi ce tour
 * par mes bulbes les lit (`AllySupport.ts`). Pour l'entité qui joue (`Fight.me`), la prévision du danger de son tour 2 simulé est relue au
 * tour suivant (`checkForecast`) ; un plan calculé pour une autre entité n'en lit ni n'en garde.
 */
export function planWithBook(me: Me, context: TacticalContext, profile: LeekProfile, options: BookOptions = {}): TacticalPlan | null {
	const own = me.id === Fight.me?.id
	if (own) checkForecast(me.id, context.threat)
	const run = planBeam(me, context, profile, options)
	if (run === null || run.result.best === null) return null
	const { catalog } = run
	const result = run.result
	const { living } = bookTargets(context)
	const enemies = run.targets
	// Le faisceau est classé du meilleur au moins bon : un plan laser écarté (`laserChecked`) cède au plan SUIVANT du faisceau, pas à un
	// autre planificateur. Les nœuds d'un même premier tour donnent le même plan : jugé une fois.
	const refused = new Set<string>()
	for (const [rank, node] of result.beam.entries()) {
		const first = node.steps[0]!
		if (refused.has(first.key)) continue
		const later = laterOf(catalog, node.steps)
		const plan = laserChecked(me, toPlan(me, catalog, first, enemies, result.depth, result.cut, node.score, later, run.aimCell, run.boostCell, run.careCell))
		if (plan === null) { refused.add(first.key); continue }
		if (rank === 0) log(() => unchosen(node, result.beam, run.trace, catalog.book.items, me.mp), LOG_CONTEXT.PLANNING)
		log(() => `[Book] chosen${rank > 0 ? ` (beam rank ${rank + 1}, laser plans refused before)` : ""}: ${describe({ ...node, steps: [first] }, catalog.book.items)}`, LOG_CONTEXT.PLANNING,
			{ essential: true })
		logLaterAids(node.steps)
		log(() => dangerByEnemy(first, run.partsAt(first.finalCell), living, run.objective), LOG_CONTEXT.PLANNING)
		if (rank === 0 && run.trace.release !== undefined) log(() => releaseLine(run.trace, first, catalog.book.items), LOG_CONTEXT.PLANNING)
		if (own) noteForecast(me.id, node)
		notePlannedDamage(me.id, later.planned)
		// Fiche 328 : route du tour 2 de l'enchaînement retenu et dégâts que j'y perds case par case, publiées pour mes bulbes (`TeamOrders.publishRoute`).
		const route = run.routeOf(node)
		// Perte attendue de l'étape retenue, la valeur de la ligne `danger by enemy` : annoncée par le chef avec son ordre (`Team/LeaderLoss.ts`).
		return {
			...plan, expectedLoss: first.outcome.lossCap ?? run.objective.expectedLoss(first.outcome.exposed, first.outcome.rate),
			...(route === null ? {} : { route })
		}
	}
	return null
}
