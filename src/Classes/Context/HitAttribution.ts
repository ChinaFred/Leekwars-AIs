// @version:5.8
// file version: 2
import { EnemyProfile } from "./EnemyProfile.js"
import { featuresOf, infoOf } from "./ShotPlan.js"
import { EnemyThreat } from "./ThreatTypes.js"

/** Attribution des coups reçus à un item, poisons d'avant et exposition sous mes boucliers (fiche 216 : découpage de `EnemyMemory.ts`). */

/** Multiplicateur de coup critique : constante officielle CRITICAL_FACTOR = 1.3. */
export const CRITICAL_FACTOR = 1.3

/** Marge (en PV) sur les bornes de dégâts pour l'arrondi du moteur. */
export const DAMAGE_TOLERANCE = 1

export type Item = Weapon | Chip

export function isChipItem(item: Item): item is Chip {
	return "cooldown" in item || "currentCooldown" in item
}

/** Id d'une entité/item donné soit par un objet soit par un id numérique (forme non précisée par la doc). */
export function idOf(value: Entity | Item | number | null | undefined): number | null {
	if (value === null || value === undefined) {
		return null
	}
	return typeof value === "number" ? value : value.id
}

/** Poison en cours sur moi : lanceur, item et valeur d'un tick (`Effect.value`). */
export interface PoisonMark { readonly caster: number | null; readonly item: number | null; readonly value: number }

export function poisonsOn(me: Me): PoisonMark[] {
	const marks: PoisonMark[] = []
	for (const effect of me.effects ?? []) {
		if (effect.type === Effect.POISON) marks.push({ caster: idOf(effect.caster), item: idOf(effect.item), value: effect.value })
	}
	return marks
}

/**
 * Ticks, au début de mon tour, de mes poisons posés avant la fin de mon tour précédent (`before`) : chaque poison encore sur moi (`now`) de
 * même lanceur et même item en compte un, au plus sa valeur d'alors (un poison empilé pendant la phase garde l'excédent dans la perte). Un
 * poison posé pendant la phase n'y est pas : son 1er tick est compté dans le danger annoncé (`EnemyThreat.damage`).
 */
export function oldTicks(before: readonly PoisonMark[], now: readonly PoisonMark[]): number {
	const left = [...before]
	let total = 0
	for (const mark of now) {
		const i = left.findIndex((old) => old.caster === mark.caster && old.item === mark.item)
		if (i < 0) continue
		total += Math.min(left[i]!.value, mark.value)
		left.splice(i, 1)
	}
	return total
}

/**
 * Mon exposition à la part d'un ennemi sous mes boucliers (`absolute`, `relative` plafonné à 100), même règle que le livre
 * (`BeamFacts.shieldedExposure`, moteur `EffectDamage`) : chaque coup connu (`EnemyThreat.hits`) perd le relatif puis l'absolu, moins la
 * vulnérabilité que son plan pose, plancher 0, le poison passe ; coups inconnus : la borne d'une déduction. Sous des boucliers positifs,
 * jamais plus que la part.
 */
export function exposureOf(part: EnemyThreat, absolute: number, relative: number): number {
	const damage = part.damage
	if (absolute === 0 && relative === 0) return damage
	const hits = part.hits
	if (hits === undefined) return damage - Math.min(damage, absolute + damage * relative / 100)
	let exposed = 0
	for (const hit of hits) {
		exposed += hit.count * (!hit.shielded ? hit.amount
			: Math.max(0, hit.amount * (1 - (relative - (hit.relative ?? 0)) / 100) - (absolute - (hit.absolute ?? 0))))
	}
	return absolute >= 0 && relative >= 0 ? Math.min(damage, exposed) : exposed
}

/**
 * Objet fourni : utilisé tel quel. Id numérique : retrouvé parmi les armes/puces connues de l'ennemi,
 * seulement si un unique item correspond (les espaces d'ids armes/puces peuvent se recouvrir).
 */
export function resolveItem(profile: EnemyProfile, raw: Item | number | null | undefined): Item | null {
	if (raw === null || raw === undefined) {
		return null
	}
	if (typeof raw === "object") {
		return raw
	}
	const chips = profile.knownChips.filter((chip) => chip.id === raw)
	const weapons = profile.knownWeapons.filter((weapon) => weapon.id === raw)
	return chips.length + weapons.length === 1 ? (chips[0] ?? weapons[0] ?? null) : null
}

/**
 * Un effet déjà vu et toujours actif n'est pas un nouvel usage. Nouvel usage si : jamais vu,
 * ou expiré depuis, ou durée restante supérieure à celle attendue (relancé). Effet permanent (turns < 0) : une seule fois.
 * `turns` est la plus grande durée restante des effets de l'item sur cette cible dans l'appel courant.
 */
export function isNewEffect(profile: EnemyProfile, key: string, turn: number, turns: number): boolean {
	const previous = profile.effectSeen.get(key)
	profile.effectSeen.set(key, { turn, turns })
	if (previous === undefined) {
		return true
	}
	if (turns < 0 || previous.turns < 0) {
		return false
	}
	const expected = previous.turns - (turn - previous.turn)
	return expected <= 0 || turns > expected
}

function baseDamage(item: Item): { min: number, max: number } {
	let min = 0
	let max = 0
	for (const feature of featuresOf(item)) {
		if (feature.type === Effect.DAMAGE) {
			min += feature.minValue
			max += feature.maxValue
		}
	}
	return { min, max }
}

/**
 * Plage de dégâts plausible : min = valeur min × (1 + force/100) pour 1 utilisation sans critique ;
 * max = valeur max × (1 + force/100) × CRITICAL_FACTOR × utilisations × tours écoulés.
 * Utilisations par tour : floor(PT du tour joué / coût) pour une arme ; 1 pour une puce à cooldown.
 * Les boucliers réduisent les dégâts reçus et peuvent faire sortir la perte observée de la plage.
 */
export function isCompatible(item: Item, amount: number, strength: number, tpBudget: number, elapsedTurns: number): boolean {
	const base = baseDamage(item)
	if (base.max <= 0) {
		return false
	}
	const scale = 1 + strength / 100
	const info = infoOf(item)
	const limitedByCooldown = isChipItem(item) && (info.cooldown ?? 0) !== 0
	const usesPerTurn = limitedByCooldown ? 1 : Math.max(1, Math.floor(tpBudget / Math.max(1, info.cost)))
	const min = base.min * scale
	const max = base.max * scale * CRITICAL_FACTOR * usesPerTurn * elapsedTurns
	return amount + DAMAGE_TOLERANCE >= min && amount - DAMAGE_TOLERANCE <= max
}
