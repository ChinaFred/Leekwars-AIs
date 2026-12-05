// @version:5.8
// file version: 109
import { LOG_CONTEXT, cutOperations, isBulbTurnLogging, log, logSearchCut } from "../../Toolbox/Logger.js"
import { chestDangerOf, chestZoneOf } from "../Context/ChestDanger.js"
import { type ReachableCells, computeReachableCells } from "../Context/ReachableCells.js"
import { laserKinds } from "../Context/LaserShot.js"
import { aliveChests } from "../Context/Targets.js"
import type { BodyRef, EnemyPart } from "../Context/ThreatMap.js"
import type { LeekProfile } from "../LeekProfile.js"
import {
	type AllyTarget, BEAM_DEPTH, BEAM_WIDTH, type BeamEnv, type BeamMeter, type BeamResult, type BeamTrace, type DuelState, type FreedParts,
	type SimEnemy, type SimState, type SummonEnv, type Zone
} from "./BeamTypes.js"
import { bestReadyBoost } from "./BeamVariants.js"
import { ALLY_HEAL_CHANCE, allyHealersOf } from "./BeamAllyHeal.js"
import { runBeam } from "./BookBeam.js"
import { logRetreatExit } from "./BeamRetreatExit.js"
import { type BulbAid, type SimBulb, type SummonOption, bulbModelOf, bulbModelOfEntity, simBulbOf } from "./BookSummon.js"
import { bulbWorthOf, livingBulbOf, valueWeights } from "./BookSummonValue.js"
import { type FriendBody, friendlyFireOf } from "./BookFriendlyFire.js"
import { ZoneSum, zoneSumOf } from "./BookZoneSum.js"
import { criticalHealOf, invincibleEnd } from "../Context/RareEffects.js"
import { isSummonChip, summonLimit } from "../../Team/BulbSummoning.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import { allyBoostGain, allyBoostValue, allyTurnDamage, notePlannedDamage } from "./AllySupport.js"
import { aidServed } from "../Context/AidShare.js"
import { bookAimer } from "./BookAim.js"
import { BOOK_DUEL_SEARCH_FRACTION, BookBudget } from "./BookBudget.js"
import { type Catalog, catalogFor, currentCooldownOf } from "./BookCatalog.js"
import { MAX_BOOK_ITEMS } from "./BookItem.js"
import type { Shield } from "./BookDamage.js"
import type { EnemyHeal, EnemySteal } from "../Context/EnemyMemory.js"
import { healPhasesText } from "../Context/HealModel.js"
import { ANTIDOTE_CAST_CHANCE, type EffectChips } from "../Context/StatEffects.js"
import {
	type EnemyMover, type KnownDanger, type MovedEnemy, type ShieldReading, type WeakEnemy, advanceSteps, advanceToward, advanceTowardMe,
	followedDangerOf, followedFreedOf, moverByAdvance, nearestKnownOf, partOf, partsOf, poisonOf, shieldAt, weakenedDangerOf
} from "./BookEnemyModel.js"
import { debuffAt, weakeningOf, weakens } from "./BeamShackle.js"
import { type BookObjective, type OrderKind, objectiveOf } from "./BookObjective.js"
import type { StandoffTracker } from "./BookStandoff.js"
import { hasExecutionRoom } from "./ExecutionBudget.js"
import type { TacticalContext, TacticalPlan } from "./TacticalTypes.js"
import { bookEnemiesOf, supportLine } from "./BookSupportBulbs.js"
import { shieldReadingOf } from "./BookShieldReading.js"
import { alliesOf, bookTargets, bulbAidTargets, bulbLifeOf, collateralOf, friendsOf, needyAids, poisonedOf, siblingsOf, summonersOf } from "./BookEntities.js"
import { checkForecast, dangerByEnemy, describe, logLaterAids, noteForecast, releaseLine, scoutLine, summonLine, unchosen } from "./BookJournal.js"
import { type Releasable, type Released, releasableOf, releaseFactsOf, releaseItemsOf } from "./BeamRelease.js"
import { laserChecked, laterOf, toPlan } from "./BookToPlan.js"
import { walkLine } from "./BeamWalk.js"
import { leapsOf } from "./BookLeap.js"
import { endLine, endedEnv, fightEndOf, fightMaxTurns } from "./BeamEnd.js"
import { stealLine, stealsOf } from "./BeamSteal.js"
import { cutMapLine, readCutMap } from "./BookCutMap.js"

/**
 * Plan du tour par faisceau sur la table de combos (`BookBeam.ts`), parallèle à `TacticalPlanner.ts` (qu'il ne modifie
 * ni n'appelle). Le tour 1 du meilleur enchaînement devient un `TacticalPlan` exécuté par `executeTacticalPlan` (ordre : boost
 * de PM, bond, approche, boost, protection, aide aux alliés, équipement, puces, tirs, suite, déplacement, invocation en dernier) ;
 * on replanifie à chaque tour (horizon glissant).
 */
export interface BookOptions {
	readonly objective?: BookObjective
	readonly width?: number
	readonly depth?: number
	/** Hypothèse de déplacement de l'ennemi aux tours simulés (`BookEnemyModel.ts`). */
	readonly mover?: EnemyMover
	/**
	 * Avance nette moyenne observée de l'ennemi (`EnemyStanceReport.advance`, null sans tour observé) : sans `mover`, il avance d'autant à
	 * chaque tour simulé (`BookEnemyModel.moverByAdvance`). Absente : tous ses PM.
	 */
	readonly advanceOf?: (enemyId: number) => number | null
	/**
	 * Chance que l'ennemi garde sa distance quand mon tour le presse (fiche 217, `EnemyMemory.keepOf`) : l'étape du tour simulé suivant est
	 * aussi notée dans ce monde (`BeamKeep.ts`). Absente : un seul monde.
	 */
	readonly keepOf?: (enemyId: number) => number
	/**
	 * Soin de l'ennemi à ses phases adverses simulées (fiche 149, `EnemyMemory.healOf` : puces de soin, PT, recharges en cours), lu une fois par
	 * ennemi de l'état (`BeamEnv.heals`) ; null ou défaut : aucun soin.
	 */
	readonly healOf?: (enemy: Entity) => EnemyHeal | null
	/**
	 * Soin attendu par tour d'un bulbe ennemi sur son invocateur et cet invocateur (`EnemyMemory.ownerHealOf`, fiche 142), ajouté au soin de son
	 * poireau à chaque phase adverse simulée où tous deux vivent (`BeamEnv.nurses`) ; null : aucun. Défaut : aucun.
	 */
	readonly ownerHealOf?: (bulbId: number) => { readonly owner: number; readonly heal: number } | null
	/** Vol de vie de l'ennemi à ses phases simulées (fiche 218, `EnemyMemory.stealOf`), lu une fois par ennemi de l'état (`BeamEnv.steals`). */
	readonly stealOf?: (enemy: Entity) => EnemySteal | null
	/**
	 * Puces d'effet d'un ennemi face à moi (fiche 143, `EnemyMemory.effectChipsOf`) : antidote (mon poison sur lui vaut moins) et réduction d'effets
	 * (mes boucliers valent moins), avec la première phase où chacune est prête. Défaut : aucune.
	 */
	readonly effectChipsOf?: (enemy: Entity, me: Entity) => EffectChips | null
	/**
	 * Fraction de ma perte attendue sous les coups de l'ennemi (fiche 116, `EnemyMemory.lossFraction`, apprise pendant le combat) : la fraction
	 * d'une case est la moyenne de celles des ennemis vivants qui la menacent, pondérée par leur part (`BeamEnv.lossRateAt`). Absente : la
	 * fraction de l'objectif partout (`DAMAGE_TAKEN_FRACTION`).
	 */
	readonly lossRateOf?: (enemyId: number) => number
	/**
	 * Poireaux alliés vivants (sans invocations ni moi) : au tour 1 du livre, chacun peut recevoir un soin (s'il est blessé et que le
	 * profil permet le soin) ou un boost (`BeamEnv.allies`) ; le score le compare aux tirs et à mon propre soin. Absent : aucun.
	 */
	readonly allies?: readonly Entity[]
	/** Chef élu de l'équipe (`TeamRoles.electLeader`) : sa protection vaut `LeekProfile.leaderGuardFactor` fois (`alliesOf`). Absent : aucun. */
	readonly leaderId?: number | null
	/**
	 * Zone atteignable d'un allié calculée à l'observation de ce tour (`EnemyMemory.getReachable`, ses PM du prochain tour) : un poireau allié de
	 * `allies` qui a une puce de soin pur me soigne depuis elle après mes tours simulés (fiche 136, `BeamEnv.allyHealers`). Absent : aucun.
	 */
	readonly reachableOf?: (entityId: number) => ReachableCells | null
	/**
	 * Objectif du bulbe pour ce tour (fiche 308, `Team/BulbObjectives.ts`) : l'action demandée (soin ou boost du poireau allié `target` avec la
	 * puce `chip`, tir sur l'ennemi `target`) ; son crédit au tour joué compte `factor` fois son poids (`LeekProfile.orderFactor`, `objectiveOf`),
	 * l'action reste jugée par le score avec les autres ; un soin ou un boost : la marche vise la zone d'où sa puce atteint l'allié (`BeamEnv.order`).
	 * Absent : le profil seul.
	 */
	readonly order?: { readonly kind: OrderKind; readonly target: number; readonly chip: Chip | null; readonly factor: number }
	/**
	 * Compter, au tour joué, la perte attendue de mes entités amies sous les coups de zone des ennemis qui me visent sur ma case finale (fiche
	 * 308, `BeamEnv.collateral`) : le tour d'un bulbe (`Team/BulbTurn.ts`). Absent : non comptée.
	 */
	readonly collateral?: boolean
	/**
	 * Profil des bulbes que j'invoque (`Main/`) : leurs poids choisissent leurs actions dans le faisceau (`BookSummon.ts`). Absent :
	 * mon profil.
	 */
	readonly bulbProfile?: LeekProfile
	/** Plafond d'unités de travail (tests) ; sans lui, seul le plafond d'opérations du jeu coupe. */
	readonly workLimit?: number
	/** Compteur de duel (`BookStandoff.ts`) : lu seulement en posture AGGRESSIVE. */
	readonly standoff?: StandoffTracker
	/** Impose ou interdit le niveau 2 (tests) ; sinon `worthDeepening`. */
	readonly deepen?: boolean
	/** Tour joué : chaque candidat construit en étape (tests, diagnostic complet, `BeamEnv.everyCandidate`) ; sinon ceux que la recherche lit. */
	readonly everyCandidate?: boolean
	/** Budget fourni (tests : opérations simulées) ; sinon créé ici avec la part de `BOOK_SEARCH_FRACTION` ou du duel. */
	readonly budget?: BookBudget
}

/** Aucun ennemi retiré d'une case (fraction de la perte attendue du tour réel, `rateOfEntry`). */
const NO_REMOVED: readonly number[] = []
/** Aucun item de zone lu sur les autres ennemis (un seul ennemi). */
const NO_ZONE = new ZoneSum([])

export interface BeamRun {
	readonly result: BeamResult
	readonly catalog: Catalog
	readonly work: number
	readonly trace: BeamTrace
	readonly ops: { readonly prepare: number; readonly beam: number }
	/** Part du total d'opérations accordée au faisceau (`BOOK_SEARCH_FRACTION`, `BOOK_DUEL_SEARCH_FRACTION` en duel). */
	readonly budgetFraction: number
	/** Case visée d'un item d'éclaboussure lu pour ce couple (case de tir, case ennemie) pendant le faisceau ; null sinon. */
	readonly aimCell: (shot: Cell, enemy: Cell, index: number, others?: readonly Cell[]) => Cell | null
	/** Parts du danger par ennemi de la case connue de `cell` (`ThreatMap.breakdownAt`, zone du boost de PM comprise) : journal. */
	readonly partsAt: (cell: Cell) => readonly EnemyPart[]
	/** Objectif de la recherche (perte attendue de la case finale retenue : journal). */
	readonly objective: BookObjective
	/** Ennemis de l'état : les cibles, sous le plafond (fiche 157, `capTargets`). */
	readonly targets: Entity[]
}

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
	const stateEnemies = bookEnemiesOf(living, eligible, me, threat)
	if (stateEnemies === null) return null
	const { enemies, foes, supports, effectsOf } = stateEnemies

	const order = options.order
	const objective = options.objective ?? objectiveOf(profile.weights, undefined, undefined, order === undefined ? undefined : { kind: order.kind, factor: order.factor })
	// Duel : actif dès que le compteur de duel (`BookStandoff.ts`) le constate.
	const duel: DuelState | null = options.standoff?.active
		? { accept: options.standoff.accept, riskScale: options.standoff.riskScale, beyond: options.standoff.beyond } : null
	const budget = options.budget ?? new BookBudget(options.workLimit, duel === null ? undefined : BOOK_DUEL_SEARCH_FRACTION)
	const opsStart = budget.ops()
	const catalog = catalogFor(me)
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
	const bulbObjective = summonChips.length === 0 ? objective : objectiveOf((options.bulbProfile ?? profile).weights)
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
		// Ce que vaut la vie de chacun (fiche 132), lu une fois sur mon état du tour réel avec les poids des bulbes : son coût de mort simulé.
		const mine = summons.filter((ally) => ally.summoner?.id === me.id).sort((a, b) => b.id - a.id).map((entity) => simBulbOf(entity, bulbModelOfEntity(entity)))
		const living = mine.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), bulb.cooldowns))
		rootBulbs = mine.map((bulb, i) => ({ ...bulb, death: bulbLifeOf(bulb.model, me, bulbObjective, foes, living.filter((_, j) => j !== i)) }))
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
	if (unread.length > 0) { const cut = readCutMap(known, unread); log(() => cutMapLine(cut), LOG_CONTEXT.PLANNING) }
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
	const root: SimState = {
		cell: me.cell, life: me.life, tp: me.tp, mp: me.mp, cooldowns: catalog.chips.map(currentCooldownOf),
		buffs: catalog.buffs, shields: catalog.shields, enemies: rootEnemies,
		held: me.weapon === null ? -1 : catalog.book.items.findIndex((item) => item.ref === me.weapon), bulbs: rootBulbs,
		...(rootDebuff === undefined ? {} : { debuff: rootDebuff })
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
	const mpGain = context.mpZone === undefined ? 0 : bestReadyBoost({ me, catalog }, root, "mp")?.gain ?? 0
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
	// Sauts prêts (fiche 144, `BookLeap.ts`) : zone et danger du tour réel (cases en plus dans `known`), zones des tours simulés.
	const leaps = leapsOf(me, context, catalog, root.cooldowns, known, budget)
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
	// l'objectif (`chestRate`). Sans part d'ennemi vivant, aucune : la fraction de l'objectif.
	const lossRateOf = options.lossRateOf
	const enemyRates = new Map<number, number>()
	const chestRate = lossRateOf === undefined ? 0 : objective.expectedLoss(1)
	const rateOfEntry = (entry: KnownDanger | null, removed: readonly number[], chest: number): number | undefined => {
		if (lossRateOf === undefined || entry === null || entry.parts === undefined) return undefined
		let total = 0
		let weighted = 0
		for (const part of entry.parts) {
			if (removed.length > 0 && removed.includes(part.enemyId)) continue
			let rate = enemyRates.get(part.enemyId)
			if (rate === undefined) enemyRates.set(part.enemyId, rate = lossRateOf(part.enemyId))
			total += part.damage
			weighted += part.damage * rate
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
	// Cases d'invocation et pas du bulbe : une case de la zone du tour (déjà lue) évite l'appel natif ; sinon `Field.cellFromXY`, une
	// fois par case pour tout le faisceau. Déplacements du bulbe (`moveToward` : pas de `advanceTowardMe`) mémoïsés. `known` est indexé
	// par identifiant de case : sa table par coordonnées est bâtie au premier appel, sur les coordonnées rangées dans ses entrées.
	const summonCellsAt = new Map<number, Cell | null>()
	let knownAt: Map<number, Cell> | null = null
	const cellAt = (x: number, y: number): Cell | null => {
		if (knownAt === null) {
			knownAt = new Map()
			for (const entry of known.values()) knownAt.set(entry.x * 4096 + entry.y, entry.cell)
		}
		const zoned = knownAt.get(x * 4096 + y)
		if (zoned !== undefined) return zoned
		const id = (x + 2048) * 4096 + y + 2048
		let cell = summonCellsAt.get(id)
		if (cell === undefined) { budget.tick(1); summonCellsAt.set(id, cell = Field.cellFromXY(x, y)) }
		return cell
	}
	const bulbMoves = new Map<number, Cell>()
	// Boost d'une puce de bulbe sur moi (hors « déjà boosté », jugé sur l'état simulé) ou sur un poireau allié : une fois par puce et allié.
	const BULB_CASTER = { bulb: true }
	const leaderBoosts = new Map<Chip, number>()
	const allyBoosts = new Map<string, number>()
	// Mes dégâts par tour à PT pleins (D̂ de la valeur moyenne d'un bulbe invoqué, `BookSummonValue.ts`) : une fois par force.
	const turnDamages = new Map<number, number>()
	const summon: SummonEnv | null = summonChips.length === 0 ? null : {
		options: summonOptions, slots, rootBulbs: rootBulbs.length, cellAt, weights: valueWeights(objective),
		damageAt: (force: number) => {
			let value = turnDamages.get(force)
			if (value === undefined) { budget.tick(1); turnDamages.set(force, value = allyTurnDamage(me, force, catalog.base.tp, catalog.base.agility)) }
			return value
		},
		world: {
			lineOfSight, tick: (units) => budget.tick(units), objective: bulbObjective,
			move: (from, to, mp) => {
				const id = (from.id * 4096 + to.id) * 128 + mp
				let cell = bulbMoves.get(id)
				if (cell === undefined) { budget.tick(mp); bulbMoves.set(id, cell = advanceToward({ cell: from, mp }, to, cellAt)) }
				return cell
			}
		},
		// Lanceur : un bulbe. Sur moi, mes dégâts prévus ne sont pas encore connus (c'est cette recherche qui les donne) : modèle de contact. Boosts
		// sur moi ou un allié : à la part servie de ses aides (fiche 153).
		leaderBoost: (aid: BulbAid) => {
			let value = leaderBoosts.get(aid.chip)
			if (value === undefined) { budget.tick(1); leaderBoosts.set(aid.chip, value = allyBoostGain(me, aid.boosts, BULB_CASTER, null, false, aidServed(me.id))) }
			return value
		},
		allyBoost: (ally: AllyTarget, aid: BulbAid) => {
			const id = `${ally.entity.id}:${aid.chip.id}`
			let value = allyBoosts.get(id)
			if (value === undefined) { budget.tick(1); allyBoosts.set(id, value = allyBoostValue(ally.entity, aid.boosts, BULB_CASTER, aidServed(ally.entity.id))) }
			return value
		}
	}
	// Mes coups de zone sur mes entités amies (fiche 128) : seulement si un item de zone du livre peut en toucher une. Mêmes entités et prix pour
	// les coups de zone ennemis sur ma case finale qui les toucheraient (fiche 308, `BookOptions.collateral`).
	const fire = friendlyFireOf(catalog.book.items)
	const pricedFriends = (): FriendBody[] => friendsOf(me, objective, catalog, rootBulbs,
		(known.get(me.cell.id)?.danger ?? 0) + chestDanger(me.cell), rateOfEntry(known.get(me.cell.id) ?? null, NO_REMOVED, chestDanger(me.cell)),
		foes.reduce((sum, enemy) => sum + Math.max(0, enemy.life), 0),
		(force) => summon?.damageAt(force) ?? allyTurnDamage(me, force, catalog.base.tp, catalog.base.agility))
	const bodies = fire.bits === 0 ? [] : pricedFriends()
	const friends = fire.bits !== 0 && (bodies.length > 0 || summon !== null) ? { fire, bodies } : null
	if (bodies.length > 0) {
		log(() => `[Book] friends in my zone shots: ${bodies.map((body) => `#${body.id} ${body.price.toFixed(2)}/HP`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	// Prix lus seulement si une case a du collatéral (sans item de zone ennemi qui touche un ami avec moi : aucun).
	const collateral = options.collateral === true ? collateralOf(threat, fire.bits === 0 ? pricedFriends : () => bodies, objective) : null
	// Poireaux alliés, avec ce qu'une protection lit d'eux si une de mes puces les protège (fiche 146).
	const allies = alliesOf(me, options.allies, profile.allowHealing, catalog, objective, foes,
		options.leaderId == null ? undefined : { id: options.leaderId, factor: profile.leaderGuardFactor })
	// Mes bulbes reçoivent les boosts dont un effet les atteint (fiche 141), les bulbes de mon camp mes protections (fiche 146) : cibles des
	// soutiens du tour 1 avec les poireaux alliés.
	const bulbTargets = bulbAidTargets(me, catalog, objective, foes, rootBulbs)
	const aidTargets = bulbTargets.length === 0 ? allies : [...allies, ...bulbTargets]
	// Zones de soutien de ma marche (fiches 126, 130 et 137) : les soins et boosts d'allié que le tour 1 note, si mon profil note leur terme.
	const needy = needyAids(me, catalog, aidTargets, profile.weights)
	// Objectif de soin ou de boost du bulbe (fiche 308) : sa marche vise la zone d'où sa puce atteint l'allié nommé (`walkOf`).
	const orderedAlly = order === undefined || order.chip === null ? undefined : allies.find((ally) => ally.entity.id === order.target)
	// Poireaux alliés soigneurs (fiche 136) : leurs puces, sagesse et zone lues une fois par recherche ; leur soin me revient après mes tours simulés.
	const allyHealers = options.reachableOf === undefined ? []
		: allyHealersOf(me, options.allies ?? [], options.reachableOf, lineOfSight, (units) => budget.tick(units))
	const advanceOf = options.advanceOf
	// Je suis un bulbe (fiche 132) : ma vie a un prix, ce que je vaux encore pour mon invocateur ; un tour mortel le paie une fois par enchaînement.
	// Ses autres bulbes vivants passent avant moi (fiche 133).
	const death = isAllySummon(me) ? bulbLifeOf(bulbModelOfEntity(me), me.summoner ?? null, objective, foes, siblingsOf(me)) : undefined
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
	const env: BeamEnv = endedEnv({
		me, catalog, objective, ...(death === undefined ? {} : { death }), budget, meter, rootMpGain: boostedZone === null ? 0 : mpGain,
		mover: options.mover ?? (advanceOf === undefined ? advanceTowardMe : moverByAdvance(advanceOf)),
		// Même hypothèse que `mover` (sans `mover` imposé) : PM dont il avance par tour simulé, lus par le crédit d'un boost sans tir.
		...(options.mover !== undefined || advanceOf === undefined ? {} : { stepsOf: (enemy: Entity) => advanceSteps(advanceOf(enemy.id), enemy.mp) }),
		...(options.keepOf === undefined ? {} : { keepOf: options.keepOf }),
		allowRetreat: profile.allowHiding, duel, deepen: options.deepen, trace, summon, ...(options.everyCandidate === true ? { everyCandidate: true } : {}),
		...(leaps === null ? {} : leaps),
		zone(state, k, mp) {
			if (k === 0) return mp > me.mp && boostedZone !== null ? boostedZone : rootZone
			const id = (k * 4096 + state.cell.id) * 128 + mp
			let zone = zones.get(id)
			if (zone === undefined) {
				const computed = computeReachableCells({ id: me.id, cell: state.cell }, mp, Fight.turn + k)
				budget.tick(computed.size * 4)
				zones.set(id, zone = toZone([...computed.entries()]))
			}
			return zone
		},
		shieldAt: shieldsAt, ...(release === undefined ? {} : { release }), ...(supports.size === 0 ? {} : { supports }),
		dangerAt: (cell, k, enemies) => k < meInvincible ? 0 : (entryAt(cell, k, enemies)?.danger ?? 0) + chestDanger(cell),
		partAt: (cell, enemyId, k, enemies) => partOf(entryAt(cell, k, enemies), enemyId),
		poisonAt: (cell, k, enemies) => poisonOf(entryAt(cell, k, enemies)),
		partsAt: (cell, k, enemies) => partsOf(entryAt(cell, k, enemies)),
		...(lossRateOf === undefined ? {} : {
			lossRateAt: (cell: Cell, k: number, enemies: readonly SimEnemy[], removed: readonly number[]) => rateOfEntry(entryAt(cell, k, enemies), removed, chestDanger(cell))
		}),
		// Carte faite à la main (tests) : aucune relecture possible, le faisceau ne la demande pas.
		...(threat.rereadsBodies ? { freedAt } : {}),
		lineOfSight,
		aim: aimer.bits,
		...(criticalHeal > 0 ? { criticalHeal } : {}),
		...(zone.bits === 0 ? {} : { zoneSum: zone, aimCell: aimer.cellOf, spread: (shot: Cell, enemy: Cell, others: readonly Cell[]) => aimer.spread(shot, enemy, others).bits }),
		...(heals.size === 0 ? {} : { heals }),
		...(nurses.size === 0 ? {} : { nurses }), ...(steals === null ? {} : { steals }),
		...(cleansers.size === 0 ? {} : { cleansers }), ...(debuffers.length === 0 ? {} : { debuffers }),
		...(shacklers ? { shacklers: true } : {}),
		supportAllowed: (state) => ({ heal: profile.allowHealing && state.life < (state.maxLife ?? me.maxLife), shield: profile.allowShielding, life: profile.allowHealing }),
		allies, ...(bulbTargets.length === 0 ? {} : { aidTargets }), ...(needy.length === 0 ? {} : { needy }), ...(allyHealers.length === 0 ? {} : { allyHealers }),
		...(chestZone === null ? {} : { chestZone }), ...(friends === null ? {} : { friends }),
		...(collateral === null ? {} : { collateral }),
		...(order === undefined ? {} : {
			order: { kind: order.kind, target: order.target, ...(orderedAlly === undefined || order.chip === null ? {} : { zone: { ally: orderedAlly, chip: order.chip } }) }
		}),
		summoners: summonersOf(enemies)
	}, end)
	if (allyHealers.length > 0) {
		log(() => `[Book] ally healers (chance ${ALLY_HEAL_CHANCE}): ${allyHealers.map((healer) => `${healer.entity.name} #${healer.entity.id} ` +
			`${healer.heals.map((heal) => `${heal.chip.name} ${heal.heal.toFixed(1)}${heal.first > 0 ? ` from turn ${heal.first + 1}` : ""}`).join("+")} ` +
			`from ${healer.zone.length} cells`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	const patients = [...new Set(needy.filter((aid) => aid.kind === "heal").map((aid) => aid.ally))]
	if (patients.length > 0) {
		log(() => `[Book] support walk: ${patients.map((ally) => `${ally.entity.name} #${ally.entity.id} missing ${ally.missing}`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	if (heals.size > 0) {
		log(() => `[Book] enemy heal per simulated turn: ${enemies.filter((enemy) => heals.has(enemy.id)).map((enemy) =>
			`${enemy.name} #${enemy.id} ${healPhasesText(heals.get(enemy.id)!, depth)}`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	if (nurses.size > 0) {
		log(() => `[Book] enemy bulbs heal their summoner: ${[...nurses].flatMap(([owner, list]) => list.map((nurse) => `#${nurse.id} > #${owner} ${nurse.heal.toFixed(1)}`)).join(", ")}`,
			LOG_CONTEXT.PLANNING)
	}
	if (eligible.length < living.length) log(() => supportLine(living, eligible, supports, nurses), LOG_CONTEXT.PLANNING)
	// Ennemis protégés à l'un des tours de la recherche : `absolu/relatif` à chacun (fiche 118 ; la ligne se compare au journal des tours suivants).
	const shielded = root.enemies.filter((enemy) => {
		const reading = shieldReadings.get(enemy.enemy.id)
		return reading !== undefined && (reading.absolute !== 0 || reading.relative !== 0 || reading.casts.length > 0)
	})
	if (shielded.length > 0) {
		const value = (amount: number): string => Number.isInteger(amount) ? `${amount}` : amount.toFixed(1)
		log(() => `[Book] enemy shields by turn: ${shielded.map(({ enemy }) => `${enemy.name} #${enemy.id} ` +
			Array.from({ length: depth }, (_, k) => { const shield = shieldsAt(enemy, k); return `${value(shield.absolute)}/${value(shield.relative)}` }).join(" > ")).join(", ")}`,
			LOG_CONTEXT.PLANNING)
	}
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
		aimCell: aimer.cellOf, partsAt: (cell) => partsOf(nearestKnown(cell)), objective, targets: enemies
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
		const plan = laserChecked(me, toPlan(me, catalog, first, enemies, result.depth, result.cut, node.score, later, run.aimCell))
		if (plan === null) { refused.add(first.key); continue }
		if (rank === 0) log(() => unchosen(node, result.beam, run.trace, catalog.book.items, me.mp), LOG_CONTEXT.PLANNING)
		log(() => `[Book] chosen${rank > 0 ? ` (beam rank ${rank + 1}, laser plans refused before)` : ""}: ${describe({ ...node, steps: [first] }, catalog.book.items)}`, LOG_CONTEXT.PLANNING,
			{ essential: true })
		logLaterAids(node.steps)
		log(() => dangerByEnemy(first, run.partsAt(first.finalCell), living, run.objective), LOG_CONTEXT.PLANNING)
		if (rank === 0 && run.trace.release !== undefined) log(() => releaseLine(run.trace, first, catalog.book.items), LOG_CONTEXT.PLANNING)
		if (own) noteForecast(me.id, node)
		notePlannedDamage(me.id, later.planned)
		return plan
	}
	return null
}
