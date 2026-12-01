// @version:5.8
// file version: 2
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import {
	MODIFIER_NOT_REPLACEABLE, MODIFIER_ON_CASTER, MODIFIER_STACKABLE, TARGET_ALLIES, TARGET_CASTER, TARGET_NON_SUMMONS, TARGET_SUMMONS, areaFactor,
	areaOffsets, featuresOf, infoOf
} from "../Context/ShotPlan.js"
import { sideOf } from "../Context/Targets.js"
import { CRITICAL_FACTOR, criticalChanceOf } from "./BookDamage.js"
import type { ShieldCast, ShieldEffect, ShieldPart, ShieldReading } from "./BookEnemyModel.js"

/** Boucliers et vulnérabilités du tour réel lus pour le livre (`shieldReadingOf`) : effets actifs et boucliers que mes puces posent. */

/** Identifiants officiels (`Effect.java`) des effets de bouclier que les objets factices ou d'anciennes API ne nomment pas. */
const RAW_ABSOLUTE_SHIELD_ID = 37
const RAW_RELATIVE_SHIELD_ID = 54
const STEAL_ABSOLUTE_SHIELD_ID = 29
const VULNERABILITY_ID = 26
const ABSOLUTE_VULNERABILITY_ID = 27
/** Zone « alliés » du moteur (`Area.TYPE_ALLIES`) : tous les alliés du lanceur, facteur 1, d'où qu'il la lance (`getPowerForCell`). */
const AREA_ALLIES = 15

/**
 * Part de bouclier d'un effet actif (moteur `stats.setStat`) : relatif ou absolu, signe (vulnérabilité : bouclier négatif) ; null pour un
 * autre effet. Bouclier, bouclier brut, bouclier volé (`STEAL_ABSOLUTE_SHIELD`).
 */
function shieldKindOf(type: number): { readonly relative: boolean; readonly sign: number } | null {
	if (type === Effect.ABSOLUTE_SHIELD || type === (Effect.RAW_ABSOLUTE_SHIELD ?? RAW_ABSOLUTE_SHIELD_ID) ||
		type === (Effect.STEAL_ABSOLUTE_SHIELD ?? STEAL_ABSOLUTE_SHIELD_ID)) return { relative: false, sign: 1 }
	if (type === Effect.RELATIVE_SHIELD || type === (Effect.RAW_RELATIVE_SHIELD ?? RAW_RELATIVE_SHIELD_ID)) return { relative: true, sign: 1 }
	if (type === (Effect.ABSOLUTE_VULNERABILITY ?? ABSOLUTE_VULNERABILITY_ID)) return { relative: false, sign: -1 }
	if (type === (Effect.VULNERABILITY ?? VULNERABILITY_ID)) return { relative: true, sign: -1 }
	return null
}

/**
 * Feature de bouclier qu'une puce pose (relance) : relatif ou absolu ; `raw` : brut (`EffectRawAbsoluteShield`, `EffectRawRelativeShield` :
 * sans la résistance du lanceur). Null pour une autre feature (un bouclier volé dépend des dégâts du lancer : pas de relance).
 */
function castKindOf(type: number): { readonly relative: boolean; readonly raw: boolean } | null {
	if (type === Effect.ABSOLUTE_SHIELD) return { relative: false, raw: false }
	if (type === Effect.RELATIVE_SHIELD) return { relative: true, raw: false }
	if (type === (Effect.RAW_ABSOLUTE_SHIELD ?? RAW_ABSOLUTE_SHIELD_ID)) return { relative: false, raw: true }
	if (type === (Effect.RAW_RELATIVE_SHIELD ?? RAW_RELATIVE_SHIELD_ID)) return { relative: true, raw: true }
	return null
}

/** Espérance de `Math.round(low + (high − low) × jet)`, jet uniforme sur [0, 1) (moteur : `Math.round`, la moitié vers le haut). */
function meanRound(low: number, high: number): number {
	if (!(high > low)) return Math.round(low)
	const from = low + 0.5
	const to = high + 0.5
	let sum = 0
	for (let n = Math.floor(from); n < to; n++) sum += n * (Math.min(to, n + 1) - Math.max(from, n))
	return sum / (to - from)
}

/**
 * Facteur de zone d'une puce que l'ennemi lance pour se protéger lui-même (moteur `Attack.getPowerForCell` : 1 − 0,2 × distance au centre) :
 * 1 s'il peut viser sa propre case (portée min 0) ou avec la zone « alliés » ; sinon la case la plus proche que portée et motif permettent
 * et dont la zone le couvre (`areaOffsets`, par distance croissante) ; 0 s'il n'y en a pas.
 */
function selfAreaFactor(chip: Chip): number {
	const { minRange: min, maxRange: max, area, launchType } = infoOf(chip)
	if (!(min > 0) || area === AREA_ALLIES) return 1
	for (const [dx, dy] of areaOffsets(area)) {
		const distance = Math.abs(dx) + Math.abs(dy)
		if (distance >= min && distance <= max && isCellInLaunchPattern(launchType, -dx, -dy)) return areaFactor(distance)
	}
	return 0
}

/**
 * La feature protège-t-elle `target` lancée par un allié à lui (moteur `Attack.filterTarget`) : alliés, le lanceur s'il se protège lui-même
 * (`self`), invocation ou non ? Cibles illisibles (objets factices) : oui.
 */
function protects(feature: Feature, self: boolean, summoned: boolean): boolean {
	const targets = feature.targets
	if (!Number.isInteger(targets)) return true
	return (targets & TARGET_ALLIES) !== 0 && (!self || (targets & TARGET_CASTER) !== 0) &&
		(targets & (summoned ? TARGET_SUMMONS : TARGET_NON_SUMMONS)) !== 0
}

/**
 * Relance de la puce de bouclier `chip` par `caster` sur `target` (fiche 118) : lui-même (`self`, lancée sur sa case ou la plus proche,
 * `selfAreaFactor`) ou un allié à lui (lancée sur la cible, facteur 1). Parts : ses features de bouclier qui l'atteignent (`protects` ; « sur
 * le lanceur », seulement sur lui-même), de durée non nulle, à la valeur espérée du moteur : jet × (1 + résistance du lanceur / 100) (bruts :
 * sans) × facteur de zone × critique (1,3, chance agilité / 1000), arrondi (`meanRound`). Recharge lue `chip.currentCooldownOf(lanceur)`
 * (30 opérations ; absente : 0, prête). Null sans part, si les PT du lanceur (hors de son tour : son total) ne la paient pas, ou si la puce
 * n'a pas été employée : ni son effet sur la cible (`seen`), ni recharge lue > 0 (un ennemi qui porte une puce de bouclier sans la lancer
 * n'est pas supposé la lancer : combat 54940819, aucun bouclier en 63 manches). Features et caractéristiques fixes de la puce : `featuresOf`,
 * `infoOf` (mémoïsées par instance pour le combat).
 */
function shieldCastOf(chip: Chip, caster: Entity, target: Entity, self: boolean, seen: boolean): ShieldCast | null {
	let parts: ShieldPart[] | null = null
	let locked = false
	let summoned: boolean | null = null
	let resistance = 0
	let critical = 0
	let factor = -1
	for (const feature of featuresOf(chip)) {
		const kind = castKindOf(feature.type)
		if (kind === null) continue
		const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
		const onCaster = (modifiers & MODIFIER_ON_CASTER) !== 0
		const turns = feature.turns
		summoned ??= target.summoned === true
		if (onCaster ? !self : !protects(feature, self, summoned)) continue
		if (turns === 0 || !Number.isFinite(turns)) continue
		if (parts === null) {
			const tp = caster.tp
			if (Number.isFinite(tp) && !(infoOf(chip).cost <= tp)) return null
			parts = []
			resistance = caster.resistance || 0
			critical = criticalChanceOf(caster.agility || 0)
		}
		if (!onCaster && factor < 0) factor = self ? selfAreaFactor(chip) : 1
		const scale = (kind.raw ? 1 : 1 + resistance / 100) * (onCaster ? 1 : factor)
		if (!(scale > 0)) continue
		const low = feature.minValue * scale
		const high = feature.maxValue * scale
		const value = (1 - critical) * meanRound(low, high) + critical * meanRound(low * CRITICAL_FACTOR, high * CRITICAL_FACTOR)
		if (!(value > 0)) continue
		parts.push({ type: feature.type, relative: kind.relative ? value : 0, absolute: kind.relative ? 0 : value, turns, stacks: (modifiers & MODIFIER_STACKABLE) !== 0 })
		locked ||= (modifiers & MODIFIER_NOT_REPLACEABLE) !== 0
	}
	if (parts === null || parts.length === 0) return null
	const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(caster) : 0
	if (!seen && !(left > 0)) return null
	const base = infoOf(chip).cooldown ?? 0
	return {
		item: chip.id, ready: Math.max(1, Number.isFinite(left) ? left : 0), every: base < 0 ? Number.POSITIVE_INFINITY : Number.isFinite(base) ? Math.max(1, base) : 1,
		locked, parts
	}
}

/**
 * Boucliers de l'ennemi `enemy` lus au tour réel pour les tours simulés (fiche 118, `BookEnemyModel.shieldAt`) : valeurs en direct
 * (`absoluteShield`, `relativeShield`, 15 opérations chacune), ses effets de bouclier et de vulnérabilité (`effects`, lus une fois par
 * l'appelant ; tours restants, item), ses puces de bouclier déjà employées qui le protègent (`shieldCastOf`) et, pour un bouclier posé par
 * un autre lanceur encore vivant de `foes` (son bulbe : casque) et de son camp (`sideOf`, fiche 213 : une feature « alliés » ne touche que le
 * camp du lanceur ; en battle royale, seules ses invocations ; camp illisible : tous), la puce de ce lanceur (`Effect.caster`, `Effect.item`
 * en objets). Hypothèse « relance dès que possible » : chacun la relance sur lui dès qu'elle est prête.
 */
export function shieldReadingOf(enemy: Entity, effects: readonly Effect[], foes: ReadonlySet<number>): ShieldReading {
	const read: ShieldEffect[] = []
	const others: Array<{ readonly caster: Entity; readonly chip: Chip }> = []
	for (const effect of effects) {
		const kind = shieldKindOf(effect.type)
		const turns = effect.turns
		if (kind === null || !(effect.value > 0) || !(turns > 0 || turns === -1)) continue
		const value = kind.sign * effect.value
		const item = effect.item as Weapon | Chip | number | null | undefined
		const id = typeof item === "number" ? item : item?.id
		read.push({ type: effect.type, relative: kind.relative ? value : 0, absolute: kind.relative ? 0 : value, turns, item: typeof id === "number" ? id : null })
		const caster = effect.caster
		if (kind.sign < 0 || typeof caster !== "object" || caster === null || caster.id === enemy.id || !foes.has(caster.id)) continue
		if (typeof item !== "object" || item === null || !("cooldown" in item)) continue
		const side = sideOf(caster)
		const own = side === null ? null : sideOf(enemy)
		if (own !== null && own !== side) continue
		if (!others.some((other) => other.caster.id === caster.id && other.chip.id === item.id)) others.push({ caster, chip: item })
	}
	const casts: ShieldCast[] = []
	for (const chip of enemy.chips ?? []) {
		const id = chip.id
		const cast = shieldCastOf(chip, enemy, enemy, true, read.some((effect) => effect.item === id))
		if (cast !== null) casts.push(cast)
	}
	for (const { caster, chip } of others) { const cast = shieldCastOf(chip, caster, enemy, false, true); if (cast !== null) casts.push(cast) }
	return { relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0, effects: read, casts }
}
