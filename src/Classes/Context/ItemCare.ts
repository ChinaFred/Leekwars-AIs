// @version:5.8
// file version: 3
import { MODIFIER_ON_CASTER, featureReaches } from "./ItemReach.js"
import { MODIFIER_MULTIPLIED_BY_TARGETS, type ShotItem, featuresOf, isHealType } from "./ShotPlan.js"

export { isHealType } from "./ShotPlan.js"

/**
 * Soin, vie et protection d'un item sur une entité, aux formules du moteur (leek-wars-generator, fiche 142) : un seul lecteur pour mes soutiens,
 * mes aides d'allié, mes bulbes, mes alliés soigneurs et le soin ennemi. Les effets qui atteignent l'entité seuls (`ItemReach.featureReaches`).
 * - `HEAL` (`EffectHeal`) : (valeur1 + jet × valeur2) × (1 + sagesse / 100) × zone × critique × cibles (modificateur 2). Sans durée : rendu au
 *   lancer ; avec `turns` > 0 : rien au lancer, la valeur est fixée au lancer et rendue au début de chacun des `turns` tours suivants de la
 *   cible (`applyStartTurn`). Chaque soin est plafonné aux PV manquants de la cible à ce moment (à l'appelant).
 * - `RAW_HEAL` (57, `EffectRawHeal`) : sans sagesse, rendu au lancer.
 * - `BOOST_MAX_LIFE` (12, `EffectVitality`) : × sagesse ; ajoute autant à la vie max qu'aux PV, jamais plafonné.
 * - `NOVA_VITALITY` (45, `EffectNovaVitality`) : × science ; vie max seulement.
 * - `ABSOLUTE_SHIELD`, `RELATIVE_SHIELD` (`EffectAbsoluteShield`, `EffectRelativeShield`) : × (1 + résistance / 100) ; bruts (37, 54) : sans.
 * - `DAMAGE_RETURN` (20, `EffectDamageReturn`) : % renvoyé × (1 + agilité / 100) ; `EffectDamage` et `EffectLifeDamage` renvoient à l'auteur
 *   d'un coup direct cette part de ses dégâts AVANT les boucliers de la cible (ni poison, ni coup sur soi-même).
 * Le critique (× 1,3, chance agilité / 1000 du lanceur, `criticalFactorOf`) vaut pour tout le lancer : son espérance multiplie tout.
 * Une statistique négative ne rend pas l'effet négatif (moteur : `Math.max(0, valeur)`, bouclier posé seulement s'il est > 0). Valeurs moyennes,
 * sans l'arrondi du moteur. Effet « sur le lanceur » (`ON_CASTER`) : facteur de zone 1.
 */

/** Multiplicateur d'un lancer critique (CRITICAL_FACTOR officiel = 1,3, `Effect.createEffect` : `criticalPower`), tous ses effets compris. */
export const CRITICAL_FACTOR = 1.3

/** Chance de critique d'un lanceur d'agilité `agility` : agilité / 1000, entre 0 et 1. */
export function criticalChanceOf(agility: number): number {
	return Math.min(1, Math.max(0, Number.isFinite(agility) ? agility : 0) / 1000)
}

/** Facteur moyen d'un effet d'un lanceur d'agilité `agility` (critiques espérés), avant tout bouclier de la cible. */
export function criticalFactorOf(agility: number): number {
	return 1 + (CRITICAL_FACTOR - 1) * criticalChanceOf(agility)
}

/** Identifiants officiels (`constant/get-all` : EFFECT_BOOST_MAX_LIFE, EFFECT_NOVA_VITALITY, boucliers bruts) si l'API ne les nomme pas. */
const BOOST_MAX_LIFE_ID = 12
const NOVA_VITALITY_ID = 45
const RAW_ABSOLUTE_SHIELD_ID = 37
const RAW_RELATIVE_SHIELD_ID = 54
const DAMAGE_RETURN_ID = 20

const vitalityType = (): number => Effect.BOOST_MAX_LIFE ?? BOOST_MAX_LIFE_ID
const novaType = (): number => Effect.NOVA_VITALITY ?? NOVA_VITALITY_ID
const rawAbsoluteType = (): number => Effect.RAW_ABSOLUTE_SHIELD ?? RAW_ABSOLUTE_SHIELD_ID
const rawRelativeType = (): number => Effect.RAW_RELATIVE_SHIELD ?? RAW_RELATIVE_SHIELD_ID
/** Renvoi de dégâts (`EFFECT_DAMAGE_RETURN` = 20, moteur `Effect.java`) : Épine, Miroir, Ronce. */
export const damageReturnType = (): number => Effect.DAMAGE_RETURN ?? DAMAGE_RETURN_ID

/** La feature est-elle un bouclier (absolu, relatif, bruts compris) ? */
export function isShieldType(type: number): boolean {
	return type === Effect.ABSOLUTE_SHIELD || type === Effect.RELATIVE_SHIELD || type === rawAbsoluteType() || type === rawRelativeType()
}

/** La feature est-elle un soin, un gain de vie max, un bouclier ou un renvoi de dégâts, ce que lit `careBaseOf` ? */
export function isCareType(type: number): boolean {
	return isHealType(type) || isShieldType(type) || type === vitalityType() || type === novaType() || type === damageReturnType()
}

/**
 * Ce qu'un lancer apporte à une entité avant les statistiques de son lanceur (sagesse, résistance, science et critique à 0) : moyennes × zone ×
 * cibles, une valeur par statistique qui l'amplifie (`careAt`).
 */
export interface CareBase {
	/** Soin rendu au lancer (`HEAL` sans durée), × sagesse. */
	readonly heal: number
	/** Soin brut rendu au lancer (`RAW_HEAL`), sans statistique. */
	readonly rawHeal: number
	/** Soin sur la durée (`HEAL`, `turns` > 0), × sagesse : `ticks[0]` au début du prochain tour de la cible, puis un par tour. */
	readonly ticks: readonly number[]
	/** Vie max et PV gagnés (`BOOST_MAX_LIFE`), × sagesse. */
	readonly vitality: number
	/** Vie max seule (`NOVA_VITALITY`), × science. */
	readonly nova: number
	readonly absolute: number
	readonly rawAbsolute: number
	readonly relative: number
	readonly rawRelative: number
	/** Renvoi de dégâts en % (`DAMAGE_RETURN`), × agilité ; absent : aucun. */
	readonly returns?: number
	/** Durée des boucliers et du renvoi en tours, le tour du lancer compris (au moins 1 s'il y en a ; 0 sans eux). */
	readonly turns: number
}

export const NO_CARE: CareBase = {
	heal: 0, rawHeal: 0, ticks: [], vitality: 0, nova: 0, absolute: 0, rawAbsolute: 0, relative: 0, rawRelative: 0, turns: 0
}

/**
 * Lecture d'un item sur une entité de bits `bits` (`ItemReach.targetBits`) : ses features de soin, de vie et de bouclier qui l'atteignent ;
 * `factor` : facteur de zone de la case visée (`ItemReach.areaFactor`, `selfLaunchFactor`), `count` : cibles de la zone que compte un soin
 * multiplié (`MULTIPLIED_BY_TARGETS`, moteur `targetCount`). `NO_CARE` sans effet.
 */
export function careBaseOf(item: ShotItem, bits: number, factor = 1, count = 1): CareBase {
	let heal = 0
	let rawHeal = 0
	let vitality = 0
	let nova = 0
	let absolute = 0
	let rawAbsolute = 0
	let relative = 0
	let rawRelative = 0
	let returns = 0
	let turns = 0
	let ticks: number[] | null = null
	let any = false
	for (const feature of featuresOf(item)) {
		const type = feature.type
		if (!isCareType(type) || !featureReaches(feature, bits)) continue
		const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
		const mean = (feature.minValue + feature.maxValue) / 2 * ((modifiers & MODIFIER_ON_CASTER) !== 0 ? 1 : factor)
		if (!(mean > 0)) continue
		const length = Number.isFinite(feature.turns) && feature.turns > 0 ? feature.turns : 0
		any = true
		if (isHealType(type)) {
			const value = (modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) !== 0 ? mean * Math.max(1, count) : mean
			if (type !== Effect.HEAL) rawHeal += value
			else if (length === 0) heal += value
			else {
				ticks ??= []
				for (let tick = 0; tick < length; tick++) ticks[tick] = (ticks[tick] ?? 0) + value
			}
			continue
		}
		if (type === vitalityType()) { vitality += mean; continue }
		if (type === novaType()) { nova += mean; continue }
		if (type === damageReturnType()) returns += mean
		else if (type === Effect.ABSOLUTE_SHIELD) absolute += mean
		else if (type === Effect.RELATIVE_SHIELD) relative += mean
		else if (type === rawAbsoluteType()) rawAbsolute += mean
		else rawRelative += mean
		turns = Math.max(turns, 1, length)
	}
	return any ? { heal, rawHeal, ticks: ticks ?? [], vitality, nova, absolute, rawAbsolute, relative, rawRelative, ...(returns > 0 ? { returns } : {}), turns } : NO_CARE
}

/** Statistiques du lanceur au moment du lancer (sagesse, résistance, science, agilité : critique). */
export interface CareStats { readonly wisdom: number; readonly resistance: number; readonly science: number; readonly agility: number }

/** Ce qu'un lancer apporte, statistiques du lanceur et critique espéré compris (`careAt`) ; soins non plafonnés. */
export interface Care {
	readonly heal: number
	readonly ticks: readonly number[]
	readonly vitality: number
	readonly nova: number
	readonly absolute: number
	readonly relative: number
	/** Renvoi de dégâts en %, agilité et critique compris ; absent : aucun. */
	readonly returns?: number
	readonly turns: number
}

/** Facteur d'une statistique : 1 + valeur / 100, jamais négatif (moteur : effet ≥ 0) ; non finie : 1. */
function statScale(value: number): number {
	return Math.max(0, 1 + (Number.isFinite(value) ? value : 0) / 100)
}

/** `base` aux statistiques `stats` de son lanceur (moteur : sagesse, résistance ou science, puis critique espéré). */
export function careAt(base: CareBase, stats: CareStats): Care {
	if (base === NO_CARE) return { heal: 0, ticks: [], vitality: 0, nova: 0, absolute: 0, relative: 0, turns: 0 }
	const critical = criticalFactorOf(stats.agility)
	const wisdom = statScale(stats.wisdom) * critical
	const resistance = statScale(stats.resistance) * critical
	return {
		heal: base.heal * wisdom + base.rawHeal * critical, ticks: base.ticks.map((tick) => tick * wisdom), vitality: base.vitality * wisdom,
		nova: base.nova * statScale(stats.science) * critical, absolute: base.absolute * resistance + base.rawAbsolute * critical,
		relative: base.relative * resistance + base.rawRelative * critical,
		...(base.returns === undefined ? {} : { returns: base.returns * statScale(stats.agility) * critical }), turns: base.turns
	}
}

/**
 * Soin total d'un lancer de lanceur de sagesse `wisdom` et d'agilité `agility` : rendu au lancer et ticks à venir, non plafonné. Aides d'allié,
 * bulbes, alliés soigneurs et soin ennemi, qui ne suivent pas les PV de leur cible tour par tour : le soin sur la durée y compte en entier.
 */
export function healAt(base: CareBase, wisdom: number, agility: number): number {
	if (base === NO_CARE) return 0
	let ticks = 0
	for (const tick of base.ticks) ticks += tick
	return ((base.heal + ticks) * statScale(wisdom) + base.rawHeal) * criticalFactorOf(agility)
}
