// @version:5.8
// file version: 3
import { CRITICAL_FACTOR } from "./ItemCare.js"
import { featureReaches, reachesTarget, selfBits } from "./ItemReach.js"

/**
 * Effets de caractéristique sur la durée (fiche 143) : la table « type d'effet → caractéristique, signe, échelle » du moteur
 * (leek-wars-generator, `Effect*.java`, relus), un seul code pour les effets actifs sur moi (`BookCatalog.catalogFor`) et ceux que je pose sur
 * un ennemi (`BookItem.shackles`, `BeamShackle.ts`). Un effet actif est une statistique signée et datée : il vaut tant que ses tours durent
 * (moteur `Entity.startTurn` : un tour de moins au début du tour de son lanceur, retiré à 0), jamais consommé.
 */

/** Caractéristique que change un effet : celles de l'entité, et ses boucliers (`relative` en %, `absolute` en points ; vulnérabilité : négatif). */
export type EffectStat = "strength" | "agility" | "tp" | "mp" | "resistance" | "wisdom" | "magic" | "science" | "power" | "relative" | "absolute"

/**
 * Ligne de la table : caractéristique, signe (entrave et vulnérabilité : -1), statistique du LANCEUR qui l'amplifie (moteur : entrave × (1 +
 * max(0, magie) / 100), boost × (1 + science / 100), bouclier × (1 + résistance / 100) ; « none » : brut) et `targets` : × nombre de cibles
 * de la zone au lieu du facteur de zone (`EffectRawBuffMP`, `EffectRawBuffTP`). Toute valeur est arrondie au plus proche, posée si > 0.
 */
export interface StatEffect {
	readonly stat: EffectStat
	readonly sign: 1 | -1
	readonly scale: "magic" | "science" | "resistance" | "none"
	readonly targets?: true
}

const line = (stat: EffectStat, sign: 1 | -1, scale: StatEffect["scale"], targets = false): StatEffect =>
	targets ? { stat, sign, scale, targets: true } : { stat, sign, scale }

/** Identifiants officiels (`Effect.java`, `constant/get-all`) : la table est celle du moteur, quel que soit l'objet `Effect` de l'API. */
const TABLE: ReadonlyMap<number, StatEffect> = new Map([
	[3, line("strength", 1, "science")], [4, line("agility", 1, "science")], [5, line("relative", 1, "resistance")],
	[6, line("absolute", 1, "resistance")], [7, line("mp", 1, "science")], [8, line("tp", 1, "science")],
	[17, line("mp", -1, "magic")], [18, line("tp", -1, "magic")], [19, line("strength", -1, "magic")],
	[21, line("resistance", 1, "science")], [22, line("wisdom", 1, "science")], [24, line("magic", -1, "magic")],
	[26, line("relative", -1, "none")], [27, line("absolute", -1, "none")], [31, line("mp", 1, "none", true)], [32, line("tp", 1, "none", true)],
	[37, line("absolute", 1, "none")], [38, line("strength", 1, "none")], [39, line("magic", 1, "none")], [40, line("science", 1, "none")],
	[41, line("agility", 1, "none")], [42, line("resistance", 1, "none")], [44, line("wisdom", 1, "none")],
	[47, line("agility", -1, "magic")], [48, line("wisdom", -1, "magic")], [52, line("power", 1, "none")], [54, line("relative", 1, "none")],
	[65, line("strength", -1, "none")]
])

/** Ligne de la table du type d'effet `type`, ou null : pas un effet de caractéristique (dégâts, soin, poison, déplacement…). */
export function statEffectOf(type: number): StatEffect | null {
	return TABLE.get(type) ?? null
}

/** Entraves (`SHACKLE_*`, `RAW_SHACKLE_STRENGTH`) : effets de signe -1 sur une caractéristique de l'entité (pas un bouclier). */
export function isShackleType(type: number): boolean {
	const effect = TABLE.get(type)
	return effect !== undefined && effect.sign < 0 && effect.stat !== "relative" && effect.stat !== "absolute"
}

/** Identifiants officiels de la réduction d'effets (`EFFECT_DEBUFF` 9, `EFFECT_TOTAL_DEBUFF` 60) et de l'antidote (`EFFECT_ANTIDOTE` 23). */
export const DEBUFF_ID = 9
export const TOTAL_DEBUFF_ID = 60
export const ANTIDOTE_ID = 23
/** Modificateur `IRREDUCTIBLE` (16, `Effect.java`) : l'effet résiste à `DEBUFF` (pas à `TOTAL_DEBUFF`, `Entity.reduceEffectsTotal`). */
export const MODIFIER_IRREDUCTIBLE = 16

/** Valeur signée d'un effet actif lu sur une entité (`getEffects` : `value` est la valeur posée, positive) ; 0 hors table ou non finie. */
export function signedValueOf(effect: Pick<Effect, "type" | "value">): number {
	const line = TABLE.get(effect.type)
	return line === undefined || !Number.isFinite(effect.value) ? 0 : line.sign * effect.value
}

/**
 * Espérances déjà calculées par `expectedRound`, par borne basse puis haute. La carte de danger et le livre redemandent sans cesse les mêmes
 * bornes : dans un combat de battle royale à 10 poireaux identiques, 290 000 appels par tour pour 92 couples de bornes en tout, et la boucle
 * pesait un dixième des opérations du tour. Borné à `ROUND_MEMO_MAX` couples : au-delà, la mémoire repart de zéro.
 */
const roundMemo = new Map<number, Map<number, number>>()
let roundMemoSize = 0
export const ROUND_MEMO_MAX = 2000

/** Espérance de `Math.round(x)` (Java : arrondi au plus proche, moitié vers le haut) pour x uniforme sur [`low`, `high`]. */
export function expectedRound(low: number, high: number): number {
	if (!(high > low)) return Math.round(low)
	let byHigh = roundMemo.get(low)
	if (byHigh === undefined) {
		if (roundMemoSize >= ROUND_MEMO_MAX) {
			roundMemo.clear()
			roundMemoSize = 0
		}
		roundMemo.set(low, byHigh = new Map())
	}
	const known = byHigh.get(high)
	if (known !== undefined) return known
	let total = 0
	for (let n = Math.round(low); n <= Math.round(high); n++) {
		const from = Math.max(low, n - 0.5)
		const to = Math.min(high, n + 0.5)
		if (to > from) total += n * (to - from)
	}
	const value = total / (high - low)
	byHigh.set(high, value)
	roundMemoSize++
	return value
}

/**
 * Valeur moyenne qu'un effet de la table pose (moteur : round((valeur1 + jet × valeur2) × amplification × zone × critique), posé si > 0) : jet
 * uniforme entre `minValue` et `maxValue`, amplification `factor` (`scaleFactorOf`), critique 1,3 de chance `critical`. L'arrondi compte : une
 * entrave de PM de 0,7 à 0,8 (hache) ôte 1 PM, critique ou non.
 */
export function castValueOf(feature: Pick<Feature, "minValue" | "maxValue">, factor: number, critical = 0): number {
	const low = feature.minValue * factor
	const high = feature.maxValue * factor
	const plain = Math.max(0, expectedRound(low, high))
	if (!(critical > 0)) return plain
	return (1 - critical) * plain + critical * Math.max(0, expectedRound(low * CRITICAL_FACTOR, high * CRITICAL_FACTOR))
}

/** Amplification d'une ligne par les statistiques du lanceur (magie plancher 0, `EffectShackle*` ; science et résistance telles quelles). */
export function scaleFactorOf(effect: StatEffect, caster: { readonly magic?: number; readonly science?: number; readonly resistance?: number }): number {
	const read = (value: number | undefined): number => Number.isFinite(value) ? value! : 0
	return effect.scale === "magic" ? 1 + Math.max(0, read(caster.magic)) / 100
		: effect.scale === "science" ? 1 + read(caster.science) / 100
		: effect.scale === "resistance" ? 1 + read(caster.resistance) / 100 : 1
}

/**
 * Chance qu'un ennemi lance sa réduction d'effets (libération) sur mon camp, à une phase où elle est prête et où mon camp porte un effet
 * réductible. Mesurée sur l'archive (882 combats, fiche 143, `debuff143.py`) : 9 lancers sur mon camp en 310 tours prêts (2,9 %), 0 en 98
 * tours sans effet à réduire, 2 sur son propre camp. Paramètre du modèle, pas un seuil.
 */
export const DEBUFF_CAST_CHANCE = 9 / 310

/** Chance qu'un ennemi empoisonné lance son antidote à une phase où il est prêt (archive : 5 lancers en 14 tours prêts empoisonné, 36 %). */
export const ANTIDOTE_CAST_CHANCE = 5 / 14

/**
 * Puces d'effet d'un ennemi lues par le livre (fiche 143) : antidote (`ANTIDOTE` sur lui : il retire ses poisons, `Entity.clearPoisons`) et
 * réduction d'effets (`DEBUFF`, `TOTAL_DEBUFF` qui m'atteint : mes effets × (1 − valeur / 100), `Entity.reduceEffects`), chacune avec la
 * première phase adverse où elle est prête (0 : son prochain tour ; Infinity : jamais).
 */
export interface EffectChips {
	readonly antidote?: number
	readonly debuff?: { readonly reduction: number; readonly ready: number }
	/** Une de ses armes ou puces m'entrave (`SHACKLE_*` qui m'atteint) : ses plans sur ma case sont lus pour mes tours suivants. */
	readonly shackles?: true
}

/**
 * Puces d'effet de `chips` (`EffectChips`) d'un ennemi (invocation : `summoned`) face à moi (invocation : `mine`) ; `readyPhase` : première phase
 * où la puce est prête (`ThreatInputs.readyPhaseOf`). Réduction moyenne (valeur1 + valeur2 / 2) / 100, au plus 1 ; la plus forte, puis la plus
 * tôt prête. Entraves : celles de ses puces et de ses armes (`weapons`). Réduction d'effets d'une arme (sabre du désert) : non lue (la chance
 * mesurée est celle d'une puce). Null : aucune.
 */
export function effectChipsOf(
	chips: readonly Chip[], readyPhase: (chip: Chip) => number, summoned = false, mine = false, weapons: readonly Weapon[] = []
): EffectChips | null {
	let antidote = Number.POSITIVE_INFINITY
	let debuff: { reduction: number; ready: number } | null = null
	const shackles = [...chips, ...weapons].some((item) => (item.features ?? []).some((feature) => isShackleType(feature.type) && reachesTarget(feature, mine)))
	for (const chip of chips) {
		for (const feature of chip.features ?? []) {
			if (feature.type === ANTIDOTE_ID && featureReaches(feature, selfBits(summoned))) antidote = Math.min(antidote, readyPhase(chip))
			if ((feature.type === DEBUFF_ID || feature.type === TOTAL_DEBUFF_ID) && reachesTarget(feature, mine)) {
				const reduction = Math.min(1, Math.max(0, (feature.minValue + feature.maxValue) / 2 / 100))
				const ready = readyPhase(chip)
				if (reduction > 0 && (debuff === null || reduction > debuff.reduction || (reduction === debuff.reduction && ready < debuff.ready))) debuff = { reduction, ready }
			}
		}
	}
	if (!Number.isFinite(antidote) && debuff === null && !shackles) return null
	return { ...(Number.isFinite(antidote) ? { antidote } : {}), ...(debuff === null ? {} : { debuff }), ...(shackles ? { shackles: true } : {}) }
}

/** Part de mes effets qui reste, en espérance, après la réduction d'effets d'un ennemi prête (`reduction`, lancée avec la chance `chance`). */
export function debuffKeepOf(reduction: number, chance = DEBUFF_CAST_CHANCE): number {
	return 1 - Math.min(1, Math.max(0, chance)) * Math.min(1, Math.max(0, reduction))
}
