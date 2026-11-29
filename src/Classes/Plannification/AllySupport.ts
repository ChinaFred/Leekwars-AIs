// @version:5.8
// file version: 3
import { isAgilityBoostType, isStrengthBoostType, isTpBoostType } from "../Context/ShotPlan.js"
import type { BoostItem } from "./BookCatalog.js"

/**
 * Valeur d'un BOOST lancé sur un poireau allié (option du tour 1 du livre, `BookBeam.ts`) : dégâts moyens que le boost lui fait
 * gagner, par tour de l'allié, multipliés par ses tours couverts. Modèle (hypothèses non vérifiées en combat) :
 * - un tour de l'allié = son meilleur item à dégâts (arme ou puce) répété dans ses PT (`maxUses` ; puce à recharge : une fois),
 *   dégâts moyens × (1 + force / 100), × (1 + 0,3 × agilité / 1000) pour les critiques ; il est supposé attaquer de tous ses PT ;
 * - tours couverts = durée − 1 (le tour du lancer compte pour 1 ; l'allié joue au moins une fois dans la durée restante) ;
 * - PT de l'allié : `maxTP` (doc officielle), sinon le plus grand `tp` vu ;
 * - aucun boost d'une caractéristique déjà boostée chez lui (pas d'empilement supposé), comme pour mes propres boosts.
 * Boosts valorisés : force, PT, agilité. PM, résistance, sagesse : non valorisés (0).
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
}

function meanDamage(item: Weapon | Chip): number {
	let total = 0
	for (const feature of item.features) {
		if (feature.type === Effect.DAMAGE) total += (feature.minValue + feature.maxValue) / 2
	}
	return total
}

/** Dégâts moyens d'un tour de l'allié avec cette force, ces PT et cette agilité (meilleur item répété). */
export function allyTurnDamage(ally: Entity, strength: number, tp: number, agility: number): number {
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
	const crit = 1 + (CRITICAL_FACTOR - 1) * Math.min(1, Math.max(0, agility) / 1000)
	return best * (1 + Math.max(0, strength) / 100) * crit
}

function boosted(ally: Entity, test: (type: number) => boolean): boolean {
	return (ally.effects ?? []).some((effect) => effect.turns > 0 && test(effect.type))
}

/** Valeur d'une puce de boost (ses entrées du catalogue) sur `ally` ; 0 si rien de valorisé ou caractéristique déjà boostée. */
export function allyBoostValue(ally: Entity, boosts: readonly BoostItem[]): number {
	const valued = (stat: BoostItem["stat"]): boolean => boosts.some((boost) => boost.stat === stat && boost.gain > 0)
	if ((valued("strength") && boosted(ally, isStrengthBoostType)) || (valued("tp") && boosted(ally, isTpBoostType)) ||
		(valued("agility") && boosted(ally, isAgilityBoostType))) return 0
	return allyBoostGain(ally, boosts)
}

/**
 * Même valeur sans regarder les effets actifs de `ally` : le faisceau juge « déjà boosté » sur son état simulé (boost de Kassbi
 * par un bulbe simulé, `BookSummon.ts`).
 */
export function allyBoostGain(ally: Entity, boosts: readonly BoostItem[]): number {
	let strength = 0, tp = 0, agility = 0, turns = Number.POSITIVE_INFINITY
	for (const boost of boosts) {
		if (boost.stat === "strength") strength += boost.gain
		else if (boost.stat === "tp") tp += boost.gain
		else if (boost.stat === "agility") agility += boost.gain
		else continue
		turns = Math.min(turns, boost.turns)
	}
	if (strength === 0 && tp === 0 && agility === 0) return 0
	const covered = Math.max(0, turns - 1)
	if (covered === 0) return 0
	const baseTp = allyTp(ally)
	const base = allyTurnDamage(ally, ally.strength, baseTp, ally.agility)
	const gain = allyTurnDamage(ally, ally.strength + strength, baseTp + tp, ally.agility + agility) - base
	return Math.max(0, gain) * covered
}
