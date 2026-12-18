// @version:5.8
// file version: 46
import { logSearchCut } from "../../Toolbox/Logger.js"
import { STANDOFF_NEVER_EXPOSED, duelRiskOf } from "./BookStandoff.js"
import { BookCut } from "./BookBudget.js"
import { type Combo, EMPTY_COMBO, shapeOf } from "./CombatBook.js"
import type { CareStats } from "../Context/ItemCare.js"
import type { ClassRead, Group, Pending, Plan, PreparedVariant, SimState, TurnStep, ZoneCell } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import {
	careStatsOf, castsAny, deathAt, fallenWith, freedGain, poisonDueOf, returnedDamage, returnedOf, shieldedExposure, openingShareOf, signatureOf,
	stateDanger, withFreed, withoutFallen
} from "./BeamFacts.js"
import { canCastFrom, progressOf } from "./BeamWalk.js"
import { NO_BOOST } from "./BeamVariants.js"
import { allyOptionsOf } from "./BeamAllyAids.js"
import { guardValueOf } from "./BeamGuard.js"
import { aidLifts } from "./BeamAidBound.js"
import { type CellView, idleStepFrom, stepOf, stepReaderOf } from "./BeamStep.js"
import { betterStep, insertTop, rankOrder } from "./BeamRank.js"
import { leadersOf, refineGroups, retain } from "./BeamRefine.js"
import { followReaders } from "./BeamFollow.js"
import { expandBasis, expandReaders } from "./BeamExpandReads.js"
import { aimedCastFrom } from "./BeamAimedBoost.js"
import { bindCombosOf } from "./BeamBind.js"
import { swapSteps } from "./BookSwap.js"
import type { AimedBoost } from "./BookCatalog.js"

/** Étapes candidates d'un tour simulé du faisceau (`expandTurn`) : lecture de la table par case, cible et variante de boost. */

const NO_PREPARED: readonly PreparedVariant[] = []

const NO_OPTIONS: readonly number[] = []
const NO_READ: ClassRead = { combo: EMPTY_COMBO, net: 0, group: null, damage: 0, won: false, kills: false, finishes: false, regained: 0, heal: 0 }

/**
 * Étapes candidates du tour simulé `k` depuis `state`, ajoutées à `sink` : un candidat par (case atteignable, cible, variante de
 * boost) dont la table donne un tir, et un sans tir par (case, variante) contre l'ennemi le plus proche. La table est lue une fois
 * par (variante, cible, classe de case : distance, ligne de vue, forme), au premier besoin, pas une fois par case. Un tir qui achève sa
 * cible sans gagner (`ClassRead.finishes`) ajoute un candidat « achever puis entamer » par autre ennemi touché (`followOf`, mémoïsé
 * par classe de case des deux ennemis), en concurrence avec le tir ordinaire : le score tranche. Pas de suite avec un soutien d'allié.
 * Aucun ennemi achevable : aucune lecture de plus.
 *
 * Sans `keep`, ou au tour joué avec `env.everyCandidate` (tests, diagnostic complet) : chaque candidat est construit en étape dès sa lecture.
 *
 * Avec `keep` (largeur du faisceau) : chaque candidat est noté en scalaires (même calcul que `stepOf` sans soin ni bouclier lancé ; sans
 * tir, une note par case, car l'objectif ne lit ni `tpSpent` ni `boostsCast`, laissés à 0) et seuls ceux que `selectTop` ou le raffinement
 * peuvent lire sont construits, à leur rang d'arrivée dans `sink` : les `keep` meilleurs (la 2e passe de `selectTop` ne prend que les
 * premiers), le meilleur des `keep` meilleurs groupes (la 1re passe ne prend qu'un meilleur de groupe) et le meilleur des groupes raffinés.
 * Clés distinctes : `selectTop` rend le même résultat (tri stable). Le budget compte tous les candidats, construits ou non. Tours
 * simulés : une coupure abandonne le nœud en cours (`runBeam` ne garde que les parents complets).
 *
 * Tour joué (fiche 139 : niveau 1 jusqu'à 1,4 M d'opérations quand chaque tir sur des invocations presque mortes et chaque suite étaient
 * construits en étape) : aussi noté sans étape, avec ce que lisent en plus `runBeam` et le journal.
 * Versés au puits quels qu'ils soient (`Pending.direct`) : les candidats sans dégâts (pénalité de fuite `penalizeFleeNoShot`, éclaireur
 * `scoutOf`), sauf un tir sur un bulbe de soutien (fiche 160), et ceux qui gagnent (rang de victoire de `betterPlayedStep`). `flee.lost` reçoit les dégâts du meilleur candidat non létal,
 * construit ou non (plancher de la pénalité). Crédit de l'ordre de tir et collatéral (fiche 308) notés comme `stepOf`. Le candidat noté le
 * plus riche en dégâts (puis en score) est construit pour `unchosen` (`env.trace`). Une coupure construit et verse au puits les candidats
 * retenus de ce qui est lu : le tour 1 coupé choisit parmi eux comme parmi toutes les étapes lues.
 *
 * Rend vrai si le tour joué lit une réduction d'effets (fiche 152, `releaseVariants`) : elle a une place de plus dans le faisceau (`runBeam`),
 * que `keep` compte ici.
 */
export function expandTurn(env: BeamEnv, state: SimState, k: number, sink: TurnStep[], keep?: number, flee?: { lost: number }): boolean {
	const { catalog, budget } = env
	const book = catalog.book
	if (!state.enemies.some((enemy) => enemy.life > 0)) return false
	const {
		variants, zone, leaping, mask, readySplash, alive, facts, missing, creditable, startNearest, walk, shieldOf, prepared, releases, freeing
	} = expandBasis(env, state, k, catalog, book)
	if (freeing) { prepared.push(...releases); if (keep !== undefined) keep++ }
	const {
		plainPrepared, leapPrepared, aimPlain, aimLeap, query, shotGroup, idleGroup, groups, shotGroups, idleGroups, newGroup, classCount, reads, readClass,
		orderTarget, readOf, sparing, harms, binding, binds, boosting, lag, ex, ey, zoneSum, others, otherBodies, splashTouch, spreading,
		spreads, familyOf, spreadReads, alternativesOf, planOf
	} = expandReaders(env, state, k, book, budget, alive, prepared, leaping, freeing, mask, facts, missing, startNearest)
	// Case courante (fiche 161) : ses coordonnées, lues une fois par case par la boucle des candidats, relues par `geometry`.
	let cx = 0, cy = 0
	// Géométrie (forme, ligne de vue, éclaboussure) de chaque ennemi vivant depuis la case courante, au premier besoin (boucle des ennemis,
	// ou plus tôt une suite qui vise un ennemi pas encore parcouru), une fois par case et ennemi.
	const geoAt: number[] = new Array(alive.length).fill(-1)
	const shapes: number[] = new Array(alive.length)
	const sights: boolean[] = new Array(alive.length)
	const splashes: number[] = new Array(alive.length)
	const geometry = (e: number, cell: Cell, cellIdx: number, distance: number): void => {
		if (geoAt[e] === cellIdx) return
		geoAt[e] = cellIdx
		const enemy = alive[e]!
		const shape = shapeOf(cx - ex[e]!, cy - ey[e]!)
		const inRange = distance <= book.maxDistance
		let los = false
		if (inRange && book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape)) los = env.lineOfSight(cell, enemy.cell)
		shapes[e] = shape
		sights[e] = los
		// Puce de zone visée sur une case voisine de l'ennemi : la lecture de la classe dépend aussi des items d'éclaboussure permis.
		splashes[e] = readySplash === 0 || !inRange ? 0 : env.aim(cell, enemy.cell, distance, los, shape) & readySplash
		// Somme de zone (fiche 145) : cases visées qui touchent un autre ennemi.
		if (others !== null && readySplash !== 0 && inRange) {
			let touched = 0
			for (let index = 0; splashes[e] !== 0 && index < book.items.length; index++) {
				if ((splashes[e]! & (1 << index)) === 0) continue
				const center = env.aimCell?.(cell, enemy.cell, index, others[e]!) ?? null
				if (center !== null && zoneSum!.touching(1 << index, center, otherBodies![e]!) !== 0) touched |= 1 << index
			}
			splashTouch[e] = touched
			spreading[e] = (env.spread?.(cell, enemy.cell, others[e]!) ?? 0) & readySplash
		} else {
			splashTouch[e] = 0
			spreading[e] = 0
		}
	}
	// Fiche 200 : gain de chaque boost visé de PT depuis la case courante (`aimedCastFrom`), lu une fois par case au premier besoin ; sans variante
	// visée dans l'état (borne de coût, `BeamAimedBoost.ts`), rien n'est lu par case.
	const aiming = aimPlain !== null || aimLeap !== null
	let aimCell: Cell | null = null
	let aimCellIdx = -1
	const aimAt: number[] = aiming ? new Array(catalog.aimed.length).fill(-1) : []
	const aimGains: number[] = aiming ? new Array(catalog.aimed.length).fill(0) : []
	const aimGainOf = (aimed: AimedBoost): number => {
		const i = catalog.aimed.indexOf(aimed)
		if (aimAt[i] !== aimCellIdx) { aimAt[i] = aimCellIdx; aimGains[i] = aimedCastFrom(env, state, aimed, aimCell!, cx, cy)?.gain ?? 0 }
		return aimGains[i]!
	}
	// Distance à chaque ennemi vivant depuis la case courante (remplie par la boucle des candidats, lue par les suites).
	const distances: number[] = new Array(alive.length)
	// Suites (« achever puis entamer ») et relecture à PT réduits (`BeamFollow.ts`).
	const { followOf, reread } = followReaders(env, state, k, alive, prepared, mask, readySplash, facts, missing, shieldOf, distances, shapes, sights, splashes,
		geometry, shotGroups, newGroup, orderTarget)
	// Soutiens d'allié du tour (`allyOptionsOf`, au tour joué et aux tours simulés, fiche 318 : puce de soin pur prête × allié blessé ; boost prêt ×
	// allié, valeur > 0 ; protection prête × allié, poireau ou bulbe, fiche 146), essayés à chaque case candidate d'où la puce atteint l'allié (une
	// protection, si `guardValueOf` > 0 depuis cette case, fiche 320) ; chacun forme ses propres groupes (repli et soin/bouclier comme les autres), le
	// score tranche. Lanceur : moi, poireau ou bulbe (un bulbe mort retire ses effets : valeur pondérée par sa survie, `AllySupport.ts`, `AllyGuard.ts`).
	// Entraves seules (`BeamBind.ts`) : 0 sans tel item, rien n'est lu par candidat que ce test.
	const binders = book.bindLeek | book.bindSummon
	const allyOptions = allyOptionsOf(env, state, k)
	const allyGroups = new Map<string, Group>()
	const guardAt: number[] = new Array(allyOptions.length).fill(-1)
	const guardOk: boolean[] = new Array(allyOptions.length).fill(false)
	// Fiche 187 : la puce de l'option atteint-elle son allié depuis la case (`canCastFrom`), lu une fois par (case, option) au lieu d'une fois par
	// (case, cible, variante, option) ; options que la variante peut payer et ne lance pas déjà sur moi, une fois par variante.
	const castAt: number[] = new Array(allyOptions.length).fill(-1)
	const castOk: boolean[] = new Array(allyOptions.length).fill(false)
	const payable: Array<readonly number[] | undefined> = []
	let guardStats: CareStats | null = null
	const lifts = keep !== undefined && keep >= 1 && k > 0 ? aidLifts(env, state, k, prepared.length) : null
	const viewOf = (cell: Cell, danger: number, nearest: number, progress: number): CellView =>
		({ facts, danger, distance: nearest, progress, prefix: `${cell.id}:${cell.id}:` })
	const prune = keep !== undefined && keep >= 1 && (k > 0 || env.everyCandidate !== true)
	// Tour joué noté sans étape (fiche 139) : collatéral retranché comme `stepOf`, lu une fois par case ; plancher de la pénalité de fuite.
	const played = prune && k === 0
	const charged = played && env.collateral !== undefined
	const fleeing = flee ?? { lost: 0 }
	// Journal du tour joué (`unchosen`) : candidat noté le plus riche en dégâts, puis en score (le premier arrivé), construit au raffinement.
	const tracing = played && env.trace !== undefined
	let richest: Pending | null = null
	let richDamage = 0
	let richScore = 0
	const richer = (damage: number, score: number): boolean => damage > richDamage || (damage === richDamage && damage > 0 && score > richScore)
	// Notation sans étape : `scratch` (champs de `TurnOutcome`) et `probe` (rang), sans allocation ; `top` : les `keep`
	// meilleurs ; `direct` : candidats du tour joué versés au puits ; `arrival` : rang d'arrivée (soutiens d'allié compris).
	const scratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: false, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, regained: 0, killed: undefined as number | undefined, ordered: undefined as number | undefined, share: openingShareOf(env, state, k),
		spared: undefined as number | undefined
	}
	const followScratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: true, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, killed: 0, regained: 0, ordered: undefined as number | undefined, share: scratch.share, spared: undefined as number | undefined
	}
	const probe = { score: 0, danger: 0, tpUsed: 0, beforeMp: 0, afterMp: 0, seq: 0 }
	const top: Pending[] = []
	const direct: Pending[] = []
	let arrival = 0
	// Candidat noté par son étape (combo qui agit sur moi, `hurtsMe` : dégâts sûrs et vulnérabilité sur moi, que la notation par la case ne
	// lit pas ; soutien d'allié) : même rang que les autres, l'étape est gardée pour le raffinement.
	const noteBuilt = (step: TurnStep, read: ClassRead, group: Group, entry: ZoneCell, enemyIdx: number, nearest: number, progress: number, danger: number): void => {
		probe.score = step.score; probe.danger = step.danger; probe.tpUsed = step.tpUsed; probe.beforeMp = entry.cost; probe.seq = arrival
		const leads = group.best === null || betterStep(probe, group.best) < 0
		const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
		const damage = step.outcome.damage
		if (played && !step.lethal && damage > fleeing.lost) fleeing.lost = damage
		const rich = tracing && richer(damage, step.score)
		if (!leads && !ranks && !rich) return
		const pending: Pending = {
			score: step.score, danger: step.danger, cellDanger: danger, tpUsed: step.tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival,
			entry, enemyIdx, read, nearest, progress, group, step: null, built: step
		}
		if (leads) group.best = pending
		if (ranks) insertTop(top, pending, keep!)
		if (rich) { richest = pending; richDamage = damage; richScore = step.score }
	}
	// Tour joué : candidat versé au puits quel qu'il soit (sans dégâts, ou qui gagne), meilleur de son groupe s'il l'est, hors de `top`.
	const noteDirect = (step: TurnStep, read: ClassRead, group: Group, entry: ZoneCell, enemyIdx: number, nearest: number, progress: number, danger: number): void => {
		const pending: Pending = {
			score: step.score, danger: step.danger, cellDanger: danger, tpUsed: step.tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival,
			entry, enemyIdx, read, nearest, progress, group, step: null, built: step, direct: true
		}
		if (group.best === null || betterStep(pending, group.best) < 0) group.best = pending
		direct.push(pending)
	}
	/** Tour joué : le candidat (construit) est-il versé au puits quel qu'il soit ? Sans dégâts hors soutien d'allié (pénalité, éclaireur), ou gagnant. */
	const settled = (step: TurnStep): boolean => step.outcome.won || (step.outcome.damage === 0 && step.allyAid === null)
	const relative = Math.min(100, facts.relative)
	// Boucliers actifs : exposition coup par coup (`shieldedExposure`) ; sinon le danger tel quel, sans lecture des coups.
	const shielded = facts.absolute !== 0 || relative !== 0
	// Mon renvoi de dégâts actif à la phase (Épine, `BeamFacts.returnedOf`), crédité comme `stepOf` (`returnedDamage`) ; 0 sans lui.
	const returning = env.catalog.returns === true ? returnedOf(state.shields) : 0
	const accept = facts.duel === null ? 1 : facts.duel.accept
	// Deux mondes (fiche 181, `SimState.worlds`) : mortel s'il l'est dans celui où il touche (`low`) ; coût `deathAt`.
	const low = state.worlds?.hit ?? state.life
	// Poison posé sur moi qui tombe avant mon prochain tour (fiche 196, `poisonDueOf`), perte sûre retirée de la limite létale comme `stepOf` :
	// sans les morts de l'état (`due`), ni les cibles tuées (`dueWithout`) ; rien à mon dernier tour du combat.
	const ending = env.end !== undefined && k === env.end.last
	// Fiche 204 : `fall` reçoit du même passage ses ticks bruts (`poisonDueOf`), relus aussitôt après `due` ou `dueWithout`.
	const fall = { raw: 0 }
	const due = ending ? 0 : poisonDueOf(state, facts.dead, true, fall)
	const dueWithout = (fallen: readonly number[]): number => ending || state.poison === undefined ? 0 : poisonDueOf(state, [...facts.dead, ...fallen], true, fall)
	// Fiche 204 : ce poison est aussi une perte sûre retranchée du score de toute étape qui ne gagne pas, ticks bruts (`sure`, `killSure`, `fall.raw`
	// d'une suite : le soin posé qui le couvre est rendu dans tous les mondes), au plus mes PV de fin de tour (`poisonLoss` : PV de l'état + soin de
	// la lecture), comme `stepOf`. Sans poison posé (`sure` nul), rien n'est calculé par candidat que ce test ; `charge` (perte du candidat,
	// `Pending.poisonLoss`) reste nulle.
	const sure = ending ? 0 : fall.raw
	let charge = 0
	// Plafond de la perte attendue d'un candidat (fiche 131, `TurnOutcome.lossCap`) : mes PV de l'état plus son soin (`ClassRead.heal`), au
	// facteur de risque du duel de l'exposé jugé. Le soin est positif : une perte sous `life` n'atteint jamais le plafond. En duel, exposé et
	// plafond prennent le facteur de chaque candidat selon ses dégâts (`duelRiskOf`, comme `stepOf`) ; hors duel, un seul test par candidat.
	const life = state.life
	const riskScale = facts.duel !== null && facts.duel.riskScale !== 1 ? facts.duel.riskScale : 1
	const poisonLoss = (raw: number, heal: number): number => raw === 0 ? 0 : env.objective.sureLoss(Math.min(life + heal, raw))
	// Limite létale relevée par le vol de vie d'une lecture (`ClassRead.heal`) et baissée du poison qui tombe (`poison`), comme `stepOf` : (PV + soin
	// − poison) × acceptation du duel.
	const lethalOf = (bare: number, healed: number, poison: number): boolean => bare >= (low + healed - poison) * accept ||
		(facts.duel !== null && facts.duel.accept > 1 && bare >= STANDOFF_NEVER_EXPOSED * low)
	// Case (indice) du dernier candidat sans tir de chaque variante : un seul par case et variante, combos de rechange compris.
	const idleAt: number[] = new Array(prepared.length).fill(-1)
	// Danger de l'état de chaque case de la zone (indice de `zone.cells`) : calculé par la boucle, relu par le repli.
	const dangers: number[] = new Array(zone.cells.length)
	let candidates = 0
	// Sous-phases mesurées (`env.meter`) : quelques lectures d'opérations par appel, jamais par candidat. Coupure : la boucle des candidats
	// est comptée jusqu'à elle, pas le raffinement du nœud coupé (total du niveau exact).
	const meter = env.meter
	let mark = budget.ops()
	try {
		for (let cellIdx = 0; cellIdx < zone.cells.length; cellIdx++) {
			const entry = zone.cells[cellIdx]!
			budget.tick(1)
			// Réserve du raffinement (tour joué, `BookBudget.READ_RESERVE`) : la lecture s'arrête ici, les cases non lues gardent leur danger
			// (relu par le repli) et ce qui est lu est raffiné comme un niveau complet.
			if (played && cellIdx > 0 && !budget.readRoom()) {
				for (let rest = cellIdx; rest < zone.cells.length; rest++) dangers[rest] = stateDanger(env, facts, zone.cells[rest]!.cell, k)
				logSearchCut("livre", "read reserve", `cases=${cellIdx}/${zone.cells.length}`)
				break
			}
			const cell = entry.cell
			cx = cell.x
			cy = cell.y
			// Distance à chaque ennemi vivant (lue par les suites) ; le plus proche (candidat sans tir, recul) : le premier à égalité, un bulbe
			// de soutien après les autres, comme `nearestAlive`.
			let closest = 0
			for (let e = 0; e < alive.length; e++) {
				distances[e] = Math.abs(ex[e]! - cx) + Math.abs(ey[e]! - cy)
				if (distances[e]! + lag[e]! < distances[closest]! + lag[closest]!) closest = e
			}
			const nearest = distances[closest]!
			// Variantes de la case : sans saut, ou de son saut (fiche 144, `ZoneCell.leap`) ; boost visé de PT (fiche 200) : celles dont le gain est
			// celui de la case.
			let variantsAt = entry.leap === undefined ? plainPrepared : leapPrepared.get(entry.leap.item) ?? NO_PREPARED
			if (aiming) {
				const lists = entry.leap === undefined ? aimPlain : aimLeap?.get(entry.leap.item) ?? null
				if (lists !== null) { aimCell = cell; aimCellIdx = cellIdx; variantsAt = lists(aimGainOf) }
			}
			const progress = progressOf(walk, cell)
			const danger = stateDanger(env, facts, cell, k)
			dangers[cellIdx] = danger
			// Vue de la case : pour chaque candidat construit ; notation sans étape, au premier construit. Collatéral (tour joué) au premier besoin.
			let view = prune ? null : viewOf(cell, danger, nearest, progress)
			let collateral: number | null = null
			// Notation sans étape : tour non gagné, crédit des boucliers actifs, exposition et létalité de la case, au premier candidat noté ainsi
			// (`termed` ; tour joué : une case sans tir n'a que des candidats construits) ; note sans tir au premier besoin.
			let termed = false
			let credit = 0
			let exposed = 0
			let feltCell = 0
			let lethal = false
			// Fraction de la perte attendue de la case (fiche 116), sans les morts de l'état. Perte attendue à cette fraction (`loss`), plafonnée
			// par mes PV de chaque candidat (fiche 131, `TurnOutcome.lossCap`).
			let rate: number | undefined
			let loss = 0
			let idleScore: number | null = null
			let idleCharge = 0
			// Tour joué : étape sans tir de la première variante de la case, reprise par les autres (`idleStepFrom`, même étape sans la relire).
			let idleStep: TurnStep | null = null
			for (let enemyIdx = 0; enemyIdx < alive.length; enemyIdx++) {
				const enemy = alive[enemyIdx]!
				budget.tick(variants.length)
				// Tours simulés, tir qui tue cet ennemi sans gagner : mêmes termes sans sa part du danger, au premier besoin (une fois par case et cible).
				let killDanger = -1
				let killCredit = 0
				let killExposed = 0
				let killDue = 0
				let killSure = 0
				let killFelt = 0
				let killLethal = false
				let killRate: number | undefined
				let killLoss = 0
				const distance = distances[enemyIdx]!
				const inRange = distance <= book.maxDistance
				geometry(enemyIdx, cell, cellIdx, distance)
				const shape = shapes[enemyIdx]!
				const los = sights[enemyIdx]!
				const splash = splashes[enemyIdx]!
				let row: Array<ClassRead | undefined> | undefined
				for (const pv of variantsAt) {
					if (entry.cost > state.mp + pv.variant.mpGain) continue
					let read = NO_READ
					if (inRange && pv.variant.tp > 0) {
						if (row === undefined) {
							const slot = (splash * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
							row = reads.get(slot)
							if (row === undefined) reads.set(slot, row = new Array(prepared.length))
						}
						read = row[pv.variantIdx] ??= readClass(pv, enemyIdx, distance, los, shape, splash)
					}
					const shot = read.group !== null
					// Sans tir : un seul candidat par case et variante, contre l'ennemi le plus proche (la cible désignée tant qu'elle vit).
					if (!shot && (enemyIdx !== closest || (sparing && idleAt[pv.variantIdx] === cellIdx))) continue
					candidates++
					arrival++
					const group = read.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
					if (!shot) { if (sparing) idleAt[pv.variantIdx] = cellIdx }
					else if (env.allowRetreat) { group.cells.push(cellIdx); group.costs.push(entry.cost); group.combos.push(read.combo) }
					// Tir qui me blesse (`hurtsMe`) ou touche une entité amie (`harmful`) : noté par son étape, et ses combos de rechange examinés (plus bas).
					const wounds = sparing && shot && harms(read.combo, enemyIdx)
					// Score du candidat sans aide (borne des aides) ; NaN : inconnu.
					let alone = NaN
					if (!prune) {
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view!, group.name)
						sink.push(step)
						if (group.stay === null || betterStep(step, group.stay) < 0) group.stay = step
					} else if (played && (read.won || (read.damage === 0 && alive[enemyIdx]!.support !== true))) {
						const plan = planOf(entry, enemyIdx, pv, read.combo, read.net)
						const step = shot ? stepOf(env, plan, view ??= viewOf(cell, danger, nearest, progress), group.name)
							: idleStep === null ? idleStep = stepOf(env, plan, view ??= viewOf(cell, danger, nearest, progress), group.name)
							: idleStepFrom(idleStep, plan, group.name)
						noteDirect(step, read, group, entry, enemyIdx, nearest, progress, danger)
					} else if (wounds || (binding !== 0 && shot && binds(read.combo)) || (shot && (spreads(read.combo, enemyIdx) || boosting[enemyIdx]!))) {
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view ??= viewOf(cell, danger, nearest, progress), group.name)
						alone = step.score
						noteBuilt(step, read, group, entry, enemyIdx, nearest, progress, danger)
					} else {
						if (!termed) {
							termed = true
							// Borne pour la létalité (`exposed`), coups des plans retenus pour le score (`felt`), comme `stepOf`.
							const bounded = Math.min(danger, facts.absolute + danger * relative / 100)
							exposed = danger - bounded
							const hits = shielded ? shieldedExposure(env, cell, k, facts.enemies, danger, facts.dead, facts.absolute, relative) : null
							const felt = hits ?? exposed
							credit = hits === null ? bounded : danger - hits
							feltCell = felt
							lethal = lethalOf(exposed, 0, due)
							rate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, facts.dead)
							loss = env.objective.expectedLoss(felt, rate)
						}
						// Même calcul que `stepOf` sans soin ni bouclier lancé : tir (issue de la classe) ou sans tir (une note par case).
						const tpUsed = read.combo.tp + pv.variant.cost
						// Cible tuée à coup sûr dans le monde lu (au tour simulé, une mise à mort sûre se lit dans `win`, fiche 188).
						const finishes = read.finishes && read.win === undefined
						// Monde tué d'une mise à mort incertaine d'un ennemi qui n'est pas le dernier (fiche 185) : les mêmes termes.
						const killing = read.win !== undefined && !read.win.last
						if ((finishes || killing) && killDanger < 0) {
							killDanger = withFreed(env, facts, withoutFallen(env, facts, danger, cell, k, enemy), cell, k, fallenWith(facts, enemy))
							const bounded = Math.min(killDanger, facts.absolute + killDanger * relative / 100)
							killExposed = killDanger - bounded
							killDue = dueWithout(fallenWith(facts, enemy))
							if (sure !== 0) killSure = fall.raw
							const hits = shielded
								? shieldedExposure(env, cell, k, facts.enemies, killDanger, [...facts.dead, ...fallenWith(facts, enemy)], facts.absolute, relative) : null
							const felt = hits ?? killExposed
							killCredit = hits === null ? bounded : killDanger - hits
							killFelt = felt
							killLethal = lethalOf(killExposed, 0, killDue)
							killRate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, [...facts.dead, ...fallenWith(facts, enemy)])
							killLoss = env.objective.expectedLoss(felt, killRate)
						}
						// Termes du candidat : ceux de la case, ou sans la part de la cible qu'il tue (`kill*`). Sur ce danger, comme `stepOf` : crédit et
						// exposé jugé coup par coup sous mes boucliers (`shieldedExposure`), létalité sur la borne (`cellExposed`).
						let rankDanger = danger
						let cellCredit = credit
						let cellExposed = exposed
						let cellDue = due
						let cellFelt = feltCell
						let cellLethal = lethal
						let cellRate = rate
						let cellLoss = loss
						if (finishes) {
							rankDanger = killDanger; cellCredit = killCredit; cellExposed = killExposed; cellFelt = killFelt; cellLethal = killLethal; cellRate = killRate
							cellDue = killDue
							cellLoss = killLoss
						}
						const heal = read.heal
						const atLethal = !read.won && (heal > 0 ? lethalOf(cellExposed, heal, cellDue) : cellLethal)
						let score: number
						if (shot || idleScore === null) {
							scratch.damage = read.damage
							scratch.heal = Math.min(heal, creditable)
							scratch.shield = read.won ? 0 : cellCredit
							scratch.exposed = read.won ? 0 : riskScale === 1 ? cellFelt : cellFelt * duelRiskOf(riskScale, cellFelt, read.damage)
							scratch.rate = cellRate
							scratch.lossCap = cellLoss > life && cellLoss > life + heal
								? riskScale === 1 ? life + heal : (life + heal) * duelRiskOf(riskScale, cellFelt, read.damage) : undefined
							scratch.kills = read.kills
							scratch.won = read.won
							scratch.progress = progress
							if (facts.regaining) scratch.regained = read.regained
							scratch.killed = read.killed
							scratch.ordered = read.ordered
							scratch.spared = read.spared
							score = env.objective.score(scratch) -
								(atLethal ? deathAt(env, state, facts.duel, cellExposed, heal, cellDue) : 0)
							if (returning > 0 && !read.won) score += env.objective.dealt(returnedDamage(env, returning, rankDanger, cellRate))
							if (charged) score -= collateral ??= env.collateral!(cell)
							// Perte sûre du poison posé retranchée du score (fiche 204), mondes pesés : `Pending.poisonLoss`.
							if (sure !== 0) { charge = read.won ? 0 : poisonLoss(finishes ? killSure : sure, heal); score -= charge }
							// Mise à mort au jet incertain (fiche 119, comme `stepOf`) : P × monde gagné (rien d'exposé, ni mort ni collatéral) + (1 − P) × monde raté.
							// Fiche 185, cible qui n'est pas le dernier ennemi : P × monde tué (termes `kill*`, sa mort, le collatéral) + (1 − P) × monde raté.
							const win = read.win
							if (win !== undefined) {
								scratch.damage = win.damage
								scratch.kills = true
								if (facts.regaining) scratch.regained = win.regained
								scratch.killed = win.killed
								scratch.ordered = win.ordered
								scratch.spared = win.spared
								if (win.last) {
									scratch.shield = 0
									scratch.exposed = 0
									scratch.rate = undefined
									scratch.lossCap = undefined
									scratch.won = true
									score = win.chance * env.objective.score(scratch) + (1 - win.chance) * score
									charge *= 1 - win.chance
								} else {
									scratch.shield = killCredit
									scratch.exposed = riskScale === 1 ? killFelt : killFelt * duelRiskOf(riskScale, killFelt, win.damage)
									scratch.rate = killRate
									scratch.lossCap = killLoss > life && killLoss > life + heal
										? riskScale === 1 ? life + heal : (life + heal) * duelRiskOf(riskScale, killFelt, win.damage) : undefined
									let killedScore = env.objective.score(scratch) -
										((heal > 0 ? lethalOf(killExposed, heal, killDue) : killLethal) ? deathAt(env, state, facts.duel, killExposed, heal, killDue) : 0)
									if (charged) killedScore -= collateral!
									if (returning > 0) killedScore += env.objective.dealt(returnedDamage(env, returning, killDanger, killRate))
									if (sure !== 0) {
										const killCharge = poisonLoss(killSure, heal)
										killedScore -= killCharge
										charge = win.chance * killCharge + (1 - win.chance) * charge
									}
									score = win.chance * killedScore + (1 - win.chance) * score
								}
							}
							if (!shot) { idleScore = score; idleCharge = charge }
						} else { score = idleScore; charge = idleCharge }
						// Exacte sauf entrave (danger relu) ou vol de vie dans deux mondes.
						if (binding === 0 && (state.worlds === undefined || heal === 0)) alone = score
						if (played && !atLethal && read.damage > fleeing.lost) fleeing.lost = read.damage
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = arrival
						const leads = group.best === null || betterStep(probe, group.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						const rich = tracing && richer(read.damage, score)
						if (leads || ranks || rich) {
							const pending: Pending = {
								score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival, entry, enemyIdx,
								read, nearest, progress, group, step: null, poisonLoss: charge
							}
							if (leads) group.best = pending
							if (ranks) insertTop(top, pending, keep!)
							if (rich) { richest = pending; richDamage = read.damage; richScore = score }
						}
					}
					// Une puce de boost lancée sur moi par cette variante ne peut pas l'être aussi sur l'allié.
					const options = allyOptions.length === 0 ? NO_OPTIONS : payable[pv.variantIdx] ??= allyOptions.flatMap((allyAid, h) =>
						pv.variant.tp - allyAid.cost < 0 || pv.variant.boosts.some((boost) => boost.chip === allyAid.chip) ? [] : [h])
					// Lecture d'étape sans aide, une par combo relu : toutes les aides d'allié de ce combo la finissent (`stepReaderOf`).
					let aidReaders: Array<{ readonly combo: Combo; readonly net: number; readonly reader: (q: Plan, mine?: undefined, name?: string) => TurnStep }> | null = null
					for (const h of options) {
						const allyAid = allyOptions[h]!
						const tp = pv.variant.tp - allyAid.cost
						if (castAt[h] !== cellIdx) { castAt[h] = cellIdx; castOk[h] = canCastFrom(env, allyAid.chip, cell, allyAid.ally.cell) }
						if (!castOk[h]) continue
						if (allyAid.kind === "protect") {
							if (guardAt[h] !== cellIdx) {
								guardAt[h] = cellIdx
								guardOk[h] = guardValueOf(env, state.enemies, allyAid.chip, allyAid.care, allyAid.guard!, allyAid.ally,
									guardStats ??= careStatsOf(env, state, NO_BOOST), k, cell) > 0
							}
							if (!guardOk[h]) continue
						}
						budget.tick(1)
						// Le soin passe d'abord : le combo est relu avec les PT qui restent.
						let combo = read.combo
						let net = read.net
						if (shot && combo.tp > tp) {
							query.distance = distance; query.los = los; query.shape = shape; query.tp = tp; query.mask = mask | splash
							const resolved = pv.resolved[enemyIdx]!
							combo = resolved.table.read(query)
							net = combo.total * resolved.netFactor
						}
						const shoots = combo.items.length > 0
						if (!shoots && enemyIdx !== closest) continue
						arrival++
						const name = `${shoots ? shotGroup(pv.variantIdx, enemyIdx, combo) : idleGroup[pv.variantIdx]!}:h${h}`
						let healGroup = allyGroups.get(name)
						if (healGroup === undefined) {
							allyGroups.set(name, healGroup = newGroup(name, pv, shoots ? enemyIdx : -1))
							healGroup.allyAid = allyAid
						}
						if (shoots && env.allowRetreat) { healGroup.cells.push(cellIdx); healGroup.costs.push(entry.cost); healGroup.combos.push(combo) }
						// Borne des aides (`BeamAidBound.ts`) : sous le meilleur de son groupe et le dernier des `keep`, l'étape n'est pas construite.
						if (lifts !== null && combo === read.combo && !read.won && healGroup.best !== null && top.length >= keep! &&
							lifts.below(alone, h, pv, allyAid, cell, cellIdx, Math.min(healGroup.best.score, top[top.length - 1]!.score))) continue
						const aidView = view ??= viewOf(cell, danger, nearest, progress)
						let shared = aidReaders?.find((known) => known.combo === combo && known.net === net)
						if (shared === undefined) {
							shared = { combo, net, reader: stepReaderOf(env, planOf(entry, enemyIdx, pv, combo, net), aidView) }
							;(aidReaders ??= []).push(shared)
						}
						const healed = shared.reader(planOf(entry, enemyIdx, pv, combo, net, allyAid), undefined, name)
						if (!prune) {
							sink.push(healed)
							if (healGroup.stay === null || betterStep(healed, healGroup.stay) < 0) healGroup.stay = healed
						} else if (healed.outcome.won) noteDirect(healed, read, healGroup, entry, enemyIdx, nearest, progress, danger)
						else noteBuilt(healed, read, healGroup, entry, enemyIdx, nearest, progress, danger)
					}
					// Somme de zone (fiche 145) : combo de rechange qui vise la case touchant le plus d'ennemis (`spreading`), sans le tir direct de sa
					// puce (ses lancers sont ceux de la puce) ; noté par son étape, le score tranche contre le tir ordinaire.
					const spread = spreading[enemyIdx]!
					if (spread !== 0 && inRange && pv.variant.tp > 0) {
						const slot = ((spread * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape)
						let spreadRow = spreadReads.get(slot)
						if (spreadRow === undefined) spreadReads.set(slot, spreadRow = new Array(prepared.length))
						let alt = spreadRow[pv.variantIdx]
						if (alt === undefined) {
							budget.tick(1)
							const resolved = pv.resolved[enemyIdx]!
							const combo = resolved.table.read({ distance, los, shape, tp: pv.variant.tp, mask: ((mask | splash) & ~familyOf(spread)) | spread, held: state.held })
							alt = spreadRow[pv.variantIdx] = readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor)
						}
						if (alt.group !== null && castsAny(alt.combo, spread) && signatureOf(alt.combo) !== signatureOf(read.combo)) {
							candidates++
							arrival++
							const altGroup = alt.group
							if (env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(alt.combo) }
							const step = stepOf(env, planOf(entry, enemyIdx, pv, alt.combo, alt.net), view ??= viewOf(cell, danger, nearest, progress), altGroup.name)
							if (!prune) {
								sink.push(step)
								if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
							} else if (played && settled(step)) noteDirect(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							else noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
						}
					}
					// Tir qui me blesse ou touche un ami : ses combos de rechange (`alternativesOf`), chacun noté par son étape, comme un candidat de la case.
					if (wounds) {
						for (const alt of alternativesOf(read, pv, enemyIdx, distance, los, shape, splash)) {
							const fires = alt.group !== null
							if (!fires && idleAt[pv.variantIdx] === cellIdx) continue
							candidates++
							arrival++
							const altGroup = alt.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
							if (!fires) idleAt[pv.variantIdx] = cellIdx
							if (fires && env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(alt.combo) }
							const step = stepOf(env, planOf(entry, enemyIdx, pv, alt.combo, alt.net), view ??= viewOf(cell, danger, nearest, progress), altGroup.name)
							if (!prune) {
								sink.push(step)
								if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
							} else if (played && settled(step)) noteDirect(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							else noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
						}
					}
					// Suites (« achever puis entamer ») : le tir achève sa cible sans gagner ; chaque autre ennemi vivant reçoit les PT laissés par
					// le combo le moins cher qui l'achève, depuis la même case. Un candidat de plus par ennemi touché, noté par le même score.
					if (!read.finishes) continue
					for (let other = 0; other < alive.length; other++) {
						if (other === enemyIdx) continue
						const followRead = followOf(read, pv, enemyIdx, other, cell, cellIdx, distance, los, shape, splash)
						if (followRead === null) continue
						candidates++
						arrival++
						const followGroup = followRead.group!
						const follow = followRead.follow!
						if (env.allowRetreat) {
							followGroup.cells.push(cellIdx); followGroup.costs.push(entry.cost); followGroup.combos.push(followRead.combo); followGroup.follows!.push(follow)
						}
						if (!prune) {
							const step = stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), view!, followGroup.name)
							sink.push(step)
							if (followGroup.stay === null || betterStep(step, followGroup.stay) < 0) followGroup.stay = step
							continue
						}
						const harmed = (sparing && (harms(followRead.combo, enemyIdx) || harms(follow.combo, other))) || (binding !== 0 && (binds(followRead.combo) || binds(follow.combo))) ||
							spreads(followRead.combo, enemyIdx) || spreads(follow.combo, other) || boosting[enemyIdx]! || boosting[other]!
						// Suite au jet incertain (fiches 119 et 185, `ClassRead.win`) : notée par son étape (`stepOf` mêle les deux mondes).
						if (harmed || followRead.win !== undefined || (played && (followRead.won || followRead.damage === 0))) {
							const step = stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), view ??= viewOf(cell, danger, nearest, progress),
								followGroup.name)
							if (played && settled(step)) noteDirect(step, followRead, followGroup, entry, enemyIdx, nearest, progress, danger)
							else noteBuilt(step, followRead, followGroup, entry, enemyIdx, nearest, progress, danger)
							continue
						}
						// Même calcul que `stepOf` : sans la part de la cible achevée (`killDanger`, lu par le tir ordinaire ; à défaut ici : tir noté par
						// son étape) ni, tuée à coup sûr, celle de la cible de la suite ; tour gagné : aucune part retirée, rien d'exposé.
						if (killDanger < 0) killDanger = withFreed(env, facts, withoutFallen(env, facts, danger, cell, k, enemy), cell, k, fallenWith(facts, enemy))
						const tpUsed = followRead.combo.tp + follow.combo.tp + pv.variant.cost
						const won = followRead.won
						// Corps de la cible de la suite aussi retiré (fiche 210) : relecture sans les deux, moins celle sans la cible seule (dans `killDanger`).
						const rankDanger = won ? danger : !followRead.followSure ? killDanger : Math.max(0,
							withoutFallen(env, facts, killDanger, cell, k, follow.target, enemy) +
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy), ...fallenWith(facts, follow.target)], facts.enemies) -
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy)], facts.enemies))
						// Sur ce danger, comme `stepOf` : mes boucliers coup par coup pour le score, la borne pour la létalité.
						const bounded = Math.min(rankDanger, facts.absolute + rankDanger * relative / 100)
						const bare = won ? 0 : rankDanger - bounded
						const hits = won || !shielded ? null : shieldedExposure(env, cell, k, facts.enemies, rankDanger,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])], facts.absolute, relative)
						const felt = hits ?? bare
						const shield = hits === null ? bounded : rankDanger - hits
						const heal = followRead.heal
						// Poison posé qui tombe, sans celui des cibles tuées (fiche 196).
						const followDue = won ? 0 : dueWithout(followRead.followSure ? [...fallenWith(facts, enemy), ...fallenWith(facts, follow.target)] : fallenWith(facts, enemy))
						const atLethal = !won && lethalOf(bare, heal, followDue)
						followScratch.damage = followRead.damage
						followScratch.heal = Math.min(heal, creditable)
						followScratch.shield = won ? 0 : shield
						followScratch.exposed = riskScale === 1 ? felt : felt * duelRiskOf(riskScale, felt, followRead.damage)
						followScratch.rate = won || env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])])
						const followLoss = env.objective.expectedLoss(felt, followScratch.rate)
						followScratch.lossCap = followLoss > life && followLoss > life + heal
							? riskScale === 1 ? life + heal : (life + heal) * duelRiskOf(riskScale, felt, followRead.damage) : undefined
						followScratch.won = won
						followScratch.progress = progress
						followScratch.killed = followRead.killed!
						if (facts.regaining) followScratch.regained = followRead.regained
						followScratch.ordered = followRead.ordered
						followScratch.spared = followRead.spared
						let score = env.objective.score(followScratch) -
							(atLethal ? deathAt(env, state, facts.duel, bare, heal, followDue) : 0)
						if (charged && !won) score -= collateral ??= env.collateral!(cell)
						if (returning > 0 && !won) score += env.objective.dealt(returnedDamage(env, returning, rankDanger, followScratch.rate))
						// Perte sûre du poison posé (fiche 204), sans celui des cibles tuées ; rien au tour gagné.
						if (sure !== 0) { charge = won ? 0 : poisonLoss(fall.raw, heal); score -= charge }
						if (played && !atLethal && followRead.damage > fleeing.lost) fleeing.lost = followRead.damage
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = arrival
						const leads = followGroup.best === null || betterStep(probe, followGroup.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						const rich = tracing && richer(followRead.damage, score)
						if (!leads && !ranks && !rich) continue
						const pending: Pending = {
							score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival, entry, enemyIdx,
							read: followRead, nearest, progress, group: followGroup, step: null, poisonLoss: charge
						}
						if (leads) followGroup.best = pending
						if (ranks) insertTop(top, pending, keep!)
						if (rich) { richest = pending; richDamage = followRead.damage; richScore = score }
					}
				}
				// Entrave seule (`BeamBind.ts`), après les variantes de la case : par variante, un combo à 0 dégât par item lançable de la classe, sauf si
				// sa zone touche un ami ; noté par son étape (danger de la phase relu sur la cible entravée). Sans tel item : un test par case et cible.
				if (binders !== 0 && inRange) {
					const bound = book.usableAt(distance, los, shape) & mask & binders
					if (bound !== 0) {
						for (const pv of variantsAt) {
							if (entry.cost > state.mp + pv.variant.mpGain || !(pv.variant.tp > 0)) continue
							for (const combo of bindCombosOf(book, enemy.enemy.summoned === true, bound, pv.variant.tp, state.held)) {
								if (harms(combo, enemyIdx)) continue
								const alt = readOf(pv, enemyIdx, combo, 0)
								candidates++
								arrival++
								const altGroup = alt.group!
								if (env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(combo) }
								const step = stepOf(env, planOf(entry, enemyIdx, pv, combo, 0), view ??= viewOf(cell, danger, nearest, progress), altGroup.name)
								if (!prune) {
									sink.push(step)
									if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
								} else noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							}
						}
					}
				}
				// Réductions d'effets (fiche 152), après les variantes de la case comme leur rang : sur leur ennemi, lançables de la case, avec un
				// tir ; notées par leur étape (poison retiré, danger de ses boosts réduits), sans suite ni soutien d'allié.
				if (freeing && inRange && entry.leap === undefined) {
					for (const pv of releases) {
						const release = pv.variant.release!
						if (entry.cost > state.mp || !(pv.variant.tp > 0) || release.enemyId !== enemy.enemy.id ||
							!canCastFrom(env, release.item.chip, cell, enemy.cell)) continue
						if (row === undefined) {
							const slot = (splash * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
							row = reads.get(slot)
							if (row === undefined) reads.set(slot, row = new Array(prepared.length))
						}
						const read = row[pv.variantIdx] ??= readClass(pv, enemyIdx, distance, los, shape, splash)
						const group = read.group
						if (group === null) continue
						candidates++
						arrival++
						if (env.allowRetreat) { group.cells.push(cellIdx); group.costs.push(entry.cost); group.combos.push(read.combo) }
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view ??= viewOf(cell, danger, nearest, progress), group.name)
						if (!prune) {
							sink.push(step)
							if (group.stay === null || betterStep(step, group.stay) < 0) group.stay = step
						} else if (played && settled(step)) noteDirect(step, read, group, entry, enemyIdx, nearest, progress, danger)
						else noteBuilt(step, read, group, entry, enemyIdx, nearest, progress, danger)
					}
				}
			}
		}
		// Regroupement et tri des candidats, dans le bloc (fiche 158) : coupé ici, le tour joué garde aussi ses retenus.
		budget.tick(candidates)
	} catch (error) {
		// Tour joué coupé : les candidats retenus de ce qui est lu sont construits et versés au puits (le tour 1 coupé choisit parmi eux) ;
		// une coupure de plus pendant leur construction garde ceux déjà versés.
		if (played && error instanceof BookCut) {
			try { retain(env, sink, [...top, ...leadersOf(groups, keep!, freeing), ...direct], planOf, viewOf) } catch (again) { if (!(again instanceof BookCut)) throw again }
		}
		throw error
	} finally {
		const now = budget.ops()
		meter.candidates += now - mark
		mark = now
	}
	if (env.trace !== undefined && k === 0) env.trace.candidates = sink
	if (env.trace !== undefined && k === 0 && freeing) env.trace.release = true
	const kept = played ? [...top, ...direct, ...(richest === null ? [] : [richest])] : top
	refineGroups(env, state, k, sink, keep, prune, groups, kept, zone, dangers, facts, planOf, viewOf, reread, mark, freeing, mask, harms)
	// Inversion (`BookSwap.ts`) : tour joué seulement, étapes versées au puits (aucune sans item d'échange au livre).
	if (k === 0 && env.swapZone !== undefined) for (const step of swapSteps(env, state, prepared, alive, mask, zone, startNearest.distance)) sink.push(step)
	return freeing
}
