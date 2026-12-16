// @version:5.8
// file version: 14
import { type AidServed, FULL_SERVICE } from "../Context/AidShare.js"
import { isAgilityBoostType, isStrengthBoostType, isTpBoostType } from "../Context/ShotPlan.js"
import { aliveEnemies } from "../Context/Targets.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import type { BoostItem, Buff } from "./BookCatalog.js"
import { BULB_BEHAVIOR, BULB_SURVIVAL } from "./BookSummonValue.js"
import { laterWeight } from "./BeamTypes.js"

/**
 * Valeur d'un BOOST lancé sur un poireau allié ou sur mon bulbe (option du tour 1 du livre, `BeamVariants.ts`, fiche 141 ; choix d'un bulbe simulé,
 * `BookSummon.ts`) :
 * dégâts que le boost lui fait gagner, sommés sur ses tours couverts. Modèle (hypothèses non vérifiées en combat) :
 * - tours couverts = durée : le moteur retire un effet au début du tour de son LANCEUR, lancé sur un autre il couvre `durée` tours de
 *   la cible (la cible n'est jamais le lanceur : mes propres boosts sont dans l'état du faisceau). Lanceur bulbe : chaque tour couvert t
 *   est pondéré par sa survie S(t) (`BULB_SURVIVAL`), le moteur retirant les effets d'un lanceur mort (`Entity.die`) ;
 * - dégâts prévus connus (`notePlannedDamage` : le livre de la cible a rendu son plan dans ce module ce tour, le chef pour ses bulbes, mon
 *   bulbe à la manche précédente (il joue juste après moi : son 1er tour simulé est celui de cette manche), ou
 *   la cible, un poireau allié, les a annoncés avec son profil et je les ai lus ce tour, `TeamProfiles.ts`, fiche 130) :
 *   le tour couvert t vaut les dégâts prévus de son t-ième tour simulé suivant × gain relatif du boost à la force qui les a donnés
 *   (force : gain / (100 + force) ; PT et agilité : rapport des tours modélisés ci-dessous). Un chef qui ne prévoit pas de tir : 0 ; une
 *   caractéristique que son plan se booste lui-même à ce tour (`PlannedTurn.own`, sa protéine) : aucun gain de caractéristique pour elle
 *   (fiche 308 : pas d'empilement) ; s'il comptait se la lancer à ce tour (`PlannedTurn.cast`), le boost du bulbe la bloque (`bestReadyBoost`)
 *   et lui épargne son coût : le tour vaut ses dégâts prévus ÷ ses PT du tour (`PlannedTurn.tp`) × ce coût en PT (fiche 311, même règle pour
 *   force, PT et agilité) ; dégâts annoncés, les tours couverts au-delà des siens valent 0 (le modèle de contact ne sert que sans annonce) ;
 * - sinon (poireau allié sans annonce lue ce tour, plan hors livre ou à la profondeur 1, tour au-delà des tours simulés de mon module,
 *   recherche du chef lui-même) : modèle de contact du livre (`idleBoostCredit`, sans déplacement de la cible au tour du lancer) : premier tir au tour
 *   s = max(1, ⌈(distance − portée max) / (ses PM + PM de l'ennemi)⌉), ennemi vivant le plus favorable ; un tour couvert t ≥ s vaut le gain d'un tour de l'allié
 *   (son meilleur item à dégâts répété dans ses PT, `maxUses` ; puce à recharge : une fois ; × (1 + force / 100), × (1 + 0,3 × agilité /
 *   1000) pour les critiques) × le taux d'usage mesuré du boost (`BULB_BEHAVIOR.boost`, 0,33) ;
 * - PT de l'allié : `maxTP` (doc officielle), sinon le plus grand `tp` vu ;
 * - aucun boost d'une caractéristique déjà boostée chez lui (pas d'empilement supposé), comme pour mes propres boosts ;
 * - lancé à mon tour simulé `later` (fiche 318) : ses effets du tour réel ont perdu `later` tours, les tours couverts sont ses tours `later` + 1 et
 *   suivants (tours prévus et contact décalés d'autant), et mes boosts de l'enchaînement encore actifs sur lui comptent comme les siens (`given`) ;
 * - au faisceau (`weighted`, fiche 321) : le tour couvert t compte au poids de son tour relatif à celui du lancer (`laterWeight(later, t − 1)`, la
 *   règle de l'invocation et de la protection) : un même tour couvert pèse pareil, le boost lancé maintenant ou plus tard ; objectif d'un suiveur
 *   et bulbe simulé : sans poids.
 * Boosts valorisés : force, PT, agilité. PM, résistance, sagesse : non valorisés (0).
 * Part servie (fiche 153, `served`, `AidShare.ts`) : la part PT du gain (PT en plus, PT épargnés d'un boost de PT) × la part PT apprise de l'allié,
 * la part dégâts (force et agilité, PT épargnés de leurs boosts) × sa part dégâts ; décomposition exacte : (a × b − 1) = (a − 1) + a × (b − 1).
 */
const CRITICAL_FACTOR = 1.3

const tpSeen = new Map<number, number>()

/**
 * PT d'un allié pour son prochain tour : `maxTP` (doc officielle `leekwars.d.ts`, PT maximaux), sinon le plus grand `tp` vu depuis
 * le début du combat (hors de son tour, `tp` vaut ses restes : 0 juste après une invocation, combat 55084891).
 */
export function allyTp(ally: Entity): number {
	const tp = Math.max(tpSeen.get(ally.id) ?? 0, Number.isFinite(ally.tp) ? ally.tp : 0)
	tpSeen.set(ally.id, tp)
	return Number.isFinite(ally.maxTP) && ally.maxTP! > 0 ? ally.maxTP! : tp
}

/** PM d'un allié pour son prochain tour : `maxMP` (doc officielle), sinon son `mp` actuel. */
export function allyMp(ally: Entity): number {
	return Number.isFinite(ally.maxMP) && ally.maxMP! > 0 ? ally.maxMP! : ally.mp
}

/** Tests : chaque combat repart de zéro. */
export function resetAllyTp(): void {
	tpSeen.clear()
	filled.clear()
	filledTurn = -1
}

/**
 * Un tour simulé après le tour 1 du meilleur enchaînement : ses dégâts prévus (suite comprise), la force qui les a donnés, les
 * caractéristiques que l'entité s'y booste elle-même (`own` : ses boosts du livre lancés à ce tour ou avant, encore actifs ; absent : aucune),
 * ses PT du tour (`tp` : début de tour + boost de PT lancé ; absent : `allyTp`) et les boosts qu'elle s'y lance (`cast` : caractéristique et
 * coût en PT de la puce ; absent : aucun).
 */
export interface PlannedTurn {
	readonly damage: number; readonly strength: number; readonly own?: readonly Buff["stat"][]; readonly tp?: number
	readonly cast?: readonly { readonly stat: Buff["stat"]; readonly cost: number }[]
}

/**
 * Dégâts prévus de chaque entité planifiée par le livre dans ce module (moi, mes bulbes), pour le tour où son plan a été rendu, et de chaque
 * poireau allié qui les a annoncés, pour le tour où je les ai lus.
 */
const planned = new Map<number, { readonly turn: number; readonly turns: readonly PlannedTurn[]; readonly announced: boolean }>()

/**
 * Le livre a rendu le plan de `entityId` ce tour (`planWithBook`), ou le poireau allié `entityId` l'a annoncé (`announced`, `receiveProfiles`) :
 * dégâts prévus de ses tours simulés suivants (`TacticalPlan.later`).
 */
export function notePlannedDamage(entityId: number, turns: readonly PlannedTurn[], announced = false): void {
	planned.set(entityId, { turn: Fight.turn, turns, announced })
}

/** Plan de `entityId` laissé ou lu CE tour (`lag` 0) ou à la manche précédente (`lag` 1) ; undefined sinon. */
function plannedEntry(entityId: number, lag = 0): { readonly turns: readonly PlannedTurn[]; readonly announced: boolean } | undefined {
	const entry = planned.get(entityId)
	return entry === undefined || entry.turn !== Fight.turn - lag ? undefined : entry
}

/** Dégâts prévus de `entityId` laissés par son plan de CE tour ou annoncés et lus ce tour ; null sinon. */
export function plannedDamageOf(entityId: number): readonly PlannedTurn[] | null {
	return plannedEntry(entityId)?.turns ?? null
}

/** Tests : chaque combat repart de zéro. */
export function resetPlannedDamage(): void {
	planned.clear()
}

function meanDamage(item: Weapon | Chip): number {
	let total = 0
	for (const feature of item.features) {
		if (feature.type === Effect.DAMAGE) total += (feature.minValue + feature.maxValue) / 2
	}
	return total
}

/** Dégâts moyens du meilleur item de l'allié répété dans `tp` PT, sans force ni critiques. */
function bestItemDamage(ally: Entity, tp: number): number {
	const items: Array<{ mean: number; cost: number; uses: number }> = []
	for (const weapon of ally.weapons ?? []) {
		const maxUses = weapon.maxUses ?? -1
		items.push({ mean: meanDamage(weapon), cost: weapon.cost, uses: maxUses > 0 ? maxUses : Number.POSITIVE_INFINITY })
	}
	for (const chip of ally.chips ?? []) {
		items.push({ mean: meanDamage(chip), cost: chip.cost, uses: chip.cooldown > 0 ? 1 : (chip.maxUses ?? -1) > 0 ? chip.maxUses! : Number.POSITIVE_INFINITY })
	}
	let best = 0
	for (const item of items) {
		if (!(item.mean > 0) || !(item.cost > 0)) continue
		const uses = Math.min(item.uses, Math.floor(tp / item.cost))
		best = Math.max(best, uses * item.mean)
	}
	return best
}

/** Mémo de `filledDamage` : clé id × 64 + PT, vidé à chaque tour. */
const filled = new Map<number, number>()
let filledTurn = -1

/**
 * Dégâts moyens que l'allié tire de `tp` PT en remplissant son tour avec TOUS ses items à dégâts (sac à dos borné : chaque item au plus ses
 * lancers permis, puce à recharge une fois), sans force ni critiques. Sert au gain d'un boost de PT : avec le seul meilleur item répété, des PT
 * en plus qui ne paient pas un lancer de plus de cet item valaient 0 (manche Éleveur du tournoi d'IA, 16 déc. : Fouet lancé 0,6 fois par
 * combat contre 20 chez le top 30, mêmes poireaux et mêmes puces ; 3 gabarits sur 4 gagnaient 0 dégât avec 4 PT de plus).
 */
export function filledDamage(ally: Entity, tp: number): number {
	const budget = Math.max(0, Math.min(63, Math.floor(tp)))
	if (filledTurn !== Fight.turn) { filled.clear(); filledTurn = Fight.turn }
	const key = ally.id * 64 + budget
	const known = filled.get(key)
	if (known !== undefined) return known
	const best: number[] = new Array(budget + 1).fill(0)
	const add = (mean: number, cost: number, uses: number): void => {
		if (!(mean > 0) || !(cost > 0) || cost > budget) return
		const copies = Math.min(uses, Math.floor(budget / cost))
		for (let n = 0; n < copies; n++) for (let t = budget; t >= cost; t--) best[t] = Math.max(best[t]!, best[t - cost]! + mean)
	}
	for (const weapon of ally.weapons ?? []) {
		const maxUses = weapon.maxUses ?? -1
		add(meanDamage(weapon), weapon.cost, maxUses > 0 ? maxUses : Number.POSITIVE_INFINITY)
	}
	for (const chip of ally.chips ?? []) {
		add(meanDamage(chip), chip.cost, chip.cooldown > 0 ? 1 : (chip.maxUses ?? -1) > 0 ? chip.maxUses! : Number.POSITIVE_INFINITY)
	}
	const value = best[budget]!
	filled.set(key, value)
	return value
}

const strengthFactor = (strength: number): number => 1 + Math.max(0, strength) / 100
const criticalFactor = (agility: number): number => 1 + (CRITICAL_FACTOR - 1) * Math.min(1, Math.max(0, agility) / 1000)

/** Dégâts moyens d'un tour de l'allié avec cette force, ces PT et cette agilité (meilleur item répété). */
export function allyTurnDamage(ally: Entity, strength: number, tp: number, agility: number): number {
	return bestItemDamage(ally, tp) * strengthFactor(strength) * criticalFactor(agility)
}

function boosted(ally: Entity, test: (type: number) => boolean, later: number): boolean {
	return (ally.effects ?? []).some((effect) => effect.turns > later && test(effect.type))
}

/** Lanceur d'un boost d'allié : un bulbe (ses effets tombent à sa mort) ou un poireau. */
export interface BoostCaster { readonly bulb: boolean }

/**
 * Valeur d'une puce de boost (ses entrées du catalogue) lancée par `caster` sur `ally`, avec les dégâts prévus de `ally` ce tour s'ils
 * sont connus ; 0 si rien de valorisé ou caractéristique déjà boostée. `later` : mon tour simulé du lancer (fiche 318) ; `given` : les
 * caractéristiques que mes boosts de l'enchaînement lui donnent encore ; `weighted` : chaque tour couvert au poids de son tour (fiche 321).
 */
export function allyBoostValue(
	ally: Entity, boosts: readonly BoostItem[], caster: BoostCaster, served: AidServed = FULL_SERVICE, later = 0, given?: ReadonlyArray<Buff["stat"]>,
	weighted = false
): number {
	const valued = (stat: BoostItem["stat"]): boolean => boosts.some((boost) => boost.stat === stat && boost.gain > 0)
	const active = (stat: BoostItem["stat"], test: (type: number) => boolean): boolean =>
		valued(stat) && (given?.includes(stat) === true || boosted(ally, test, later))
	if (active("strength", isStrengthBoostType) || active("tp", isTpBoostType) || active("agility", isAgilityBoostType)) return 0
	// Mon bulbe joue juste après moi (moteur `Order.addSummon`) : sans plan de cette manche, celui de la précédente prévoit ses tours qui viennent
	// (son 1er tour simulé est celui de cette manche, le 1er que mon boost couvre ; fiche 141).
	const entry = plannedEntry(ally.id) ?? (isAllySummon(ally) && ally.summoner?.id === Fight.me?.id ? plannedEntry(ally.id, 1) : undefined)
	return allyBoostGain(ally, boosts, caster, entry?.turns ?? null, entry?.announced === true, served, later, weighted)
}

/**
 * Premier tour de l'allié (1 : son prochain) où un tir est possible : chaque camp avance de ses PM, l'allié n'a pas bougé au tour du
 * lancer (`contactWindow`, `OpeningWeapon.ts`) ; le plus tôt sur les ennemis vivants. Infini sans ennemi ni item à dégâts.
 */
function contactTurn(ally: Entity): number {
	let reach = -1
	for (const item of [...(ally.weapons ?? []), ...(ally.chips ?? [])]) if (meanDamage(item) > 0) reach = Math.max(reach, item.maxRange)
	if (reach < 0) return Number.POSITIVE_INFINITY
	const mp = allyMp(ally)
	let first = Number.POSITIVE_INFINITY
	for (const enemy of aliveEnemies()) {
		const gap = Math.abs(enemy.cell.x - ally.cell.x) + Math.abs(enemy.cell.y - ally.cell.y) - reach
		const speed = (Number.isFinite(mp) ? Math.max(0, mp) : 0) + (Number.isFinite(enemy.mp) ? Math.max(0, enemy.mp) : 0)
		first = Math.min(first, gap <= 0 ? 1 : speed > 0 ? Math.max(1, Math.ceil(gap / speed)) : Number.POSITIVE_INFINITY)
	}
	return first
}

/**
 * Même valeur sans regarder les effets actifs de `ally` : le faisceau juge « déjà boosté » sur son état simulé (boost de Kassbi
 * par un bulbe simulé, `BookSummon.ts`). `turns` : dégâts prévus de `ally` (null : modèle de contact pour tous les tours couverts) ;
 * `announced` : ils viennent de son annonce (fiche 130) : au-delà de ses tours, rien, le modèle de contact ne sert que sans annonce ;
 * `served` : part servie de ses aides (fiche 153), crédit entier par défaut ; `later` : mon tour simulé du lancer (fiche 318), les tours couverts
 * commencent à son tour `later` + 1 ; `weighted` (faisceau, fiche 321) : le tour couvert t à `laterWeight(later, t − 1)`, sinon à 1.
 */
export function allyBoostGain(
	ally: Entity, boosts: readonly BoostItem[], caster: BoostCaster, turns: readonly PlannedTurn[] | null = null, announced = false,
	served: AidServed = FULL_SERVICE, later = 0, weighted = false
): number {
	let strength = 0, tp = 0, agility = 0, covered = Number.POSITIVE_INFINITY, hurt = 0
	for (const boost of boosts) {
		if (boost.hurt !== undefined) hurt += boost.hurt
		if (boost.stat === "strength") strength += boost.gain
		else if (boost.stat === "tp") tp += boost.gain
		else if (boost.stat === "agility") agility += boost.gain
		else continue
		covered = Math.min(covered, boost.turns)
	}
	if (strength === 0 && tp === 0 && agility === 0) return 0
	const baseTp = allyTp(ally)
	// Gain de PT lu sur le tour rempli de tous ses items (`filledDamage`) ; sans boost de PT, le meilleur item répété, comme avant.
	const plain = tp === 0 ? bestItemDamage(ally, baseTp) : filledDamage(ally, baseTp)
	const lifted = tp === 0 ? plain : filledDamage(ally, baseTp + tp)
	const critical = criticalFactor(ally.agility + agility) / criticalFactor(ally.agility)
	// Crédit entier : les expressions d'avant (même résultat au bit près) ; sinon chaque part à sa part servie.
	const full = served.tp === 1 && served.damage === 1
	// Repli : gain d'un tour de tir modélisé, au taux d'usage ; premier tour de tir lu seulement s'il sert. Parts : PT en plus aux facteurs
	// d'avant, puis facteurs en plus sur les dégâts relevés.
	const factor = strengthFactor(ally.strength) * criticalFactor(ally.agility)
	const shotGain = Math.max(0, full ? lifted * strengthFactor(ally.strength + strength) * criticalFactor(ally.agility + agility) -
		plain * strengthFactor(ally.strength) * criticalFactor(ally.agility)
		: served.tp * (lifted - plain) * factor + served.damage * lifted * (strengthFactor(ally.strength + strength) * criticalFactor(ally.agility + agility) - factor))
	let contact = -1
	let value = 0
	for (let t = 1; t <= covered; t++) {
		// Survie du lanceur bulbe, et au faisceau le poids de ce tour relatif au lancer (fiche 321).
		const weight = (caster.bulb ? BULB_SURVIVAL[Math.min(t, BULB_SURVIVAL.length - 1)]! : 1) * (weighted ? laterWeight(later, t - 1) : 1)
		const turn = turns?.[t - 1 + later]
		if (turn !== undefined) {
			// Caractéristique que l'allié se booste lui-même à ce tour : aucun gain pour elle (pas d'empilement supposé).
			const own = turn.own
			const gain = own?.includes("strength") ? 0 : strength
			const lift = own?.includes("tp") ? 1 : lifted / plain
			const ratio = !(plain > 0) ? 0 : full ? lift * strengthFactor(turn.strength + gain) / strengthFactor(turn.strength) *
				(own?.includes("agility") ? 1 : critical) - 1
				: served.tp * (lift - 1) + served.damage * lift * (strengthFactor(turn.strength + gain) / strengthFactor(turn.strength) *
					(own?.includes("agility") ? 1 : critical) - 1)
			// Boosts qu'il comptait se lancer à ce tour sur une caractéristique que celui-ci donne : leurs PT lui restent, au prix moyen d'un PT du
			// tour, à la part servie de la sorte de ce boost.
			let freed = 0
			for (const mine of turn.cast ?? []) {
				const given = mine.stat === "strength" ? strength : mine.stat === "tp" ? tp : mine.stat === "agility" ? agility : 0
				if (given > 0) freed += full ? mine.cost : (mine.stat === "tp" ? served.tp : served.damage) * mine.cost
			}
			const turnTp = turn.tp ?? baseTp
			const damage = Math.max(0, turn.damage)
			value += weight * (damage * Math.max(0, ratio) + (freed > 0 && turnTp > 0 ? damage / turnTp * freed : 0))
			continue
		}
		if (announced) break
		if (contact < 0) contact = contactTurn(ally)
		if (t + later >= contact) value += weight * BULB_BEHAVIOR.boost * shotGain
	}
	// Contrecoup (Dopage, `BoostItem.hurt`) : PV de l'allié ôtés, retranchés au pair ; rien s'il peut en mourir (vie max à défaut de PV lisibles).
	if (hurt === 0) return value
	const life = Number.isFinite(ally.life) ? ally.life : ally.maxLife
	return life > hurt ? value - hurt : 0
}
