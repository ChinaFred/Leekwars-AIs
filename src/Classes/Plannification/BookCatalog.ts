// @version:5.8
// file version: 32
import { MODIFIER_ON_CASTER, SELF_LEEK, TARGET_CASTER, allyBits, castsOnSelf, featureReaches, selfBits } from "../Context/ItemReach.js"
import { type CareBase, NO_CARE, careBaseOf, damageReturnType, healAt, isCareType, isHealType, isShieldType } from "../Context/ItemCare.js"
import {
	MODIFIER_NOT_REPLACEABLE, MODIFIER_STACKABLE, agilityBoostOf, agilityBoostTurns, featuresOf, infoOf, mpBoostOf, mpBoostTurns, ownCellTargets,
	magicBoostOf, magicBoostTurns, resistanceBoostOf, resistanceBoostTurns, strengthBoostOf, strengthBoostTurns, tpBoostOf, tpBoostTurns, wisdomBoostOf,
	wisdomBoostTurns
} from "../Context/ShotPlan.js"
import { ANTIDOTE_ID, DEBUFF_ID, MODIFIER_IRREDUCTIBLE, TOTAL_DEBUFF_ID, castValueOf, scaleFactorOf, signedValueOf, statEffectOf } from "../Context/StatEffects.js"
import { type MoveCast, leapOf } from "../Context/Movement.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import { BookItem, bookItemOf, inertOf, withSplashItems } from "./BookItem.js"
import { type AimedBoost, aimedBoostOf, aimedPeak } from "./BeamAimedBoost.js"
import { type CareAim, careAimOf } from "./BeamAimedCare.js"
import { CombatBook } from "./CombatBook.js"
import { validCost } from "./TacticalTypes.js"

/**
 * Boost actif sur moi, ou entrave (`value` < 0, fiche 143 : lue au tour réel, `catalogFor`, ou attendue d'un ennemi) : `turns` = tours restants,
 * le tour courant compte (1 = dernier tour). `item` : arme (indice dans `book.items`) dont les tirs simulés ont posé ce bonus de force
 * (`BookItem.self`, `nextState`) ; ce n'est pas une puce de boost déjà lancée (le moteur cumule les effets d'items différents). Absent : puce de
 * boost, bulbe, ou effet lu au tour réel (`catalogFor`). Une entrave n'est pas un boost actif : elle n'empêche pas d'en lancer un.
 */
/**
 * Valeur négative : une entrave sur moi (seules les entraves ôtent une caractéristique, `StatEffects`) ; `locked` : irréductible (`IRREDUCTIBLE`),
 * un Affranchissement ne la retire pas (moteur `Entity.removeShackles`, `BoostItem.frees`).
 */
export interface Buff {
	readonly stat: "strength" | "tp" | "agility" | "mp" | "resistance" | "wisdom" | "magic"; readonly value: number; readonly turns: number; readonly item?: number
	readonly locked?: true
}

/**
 * Bouclier actif sur moi (négatif : vulnérabilité, fiche 143) : `absolute` = points retirés de chaque coup (moteur : jamais consommés), `relative` = % de réduction, `turns` =
 * tours restants (comme `Buff.turns` : le tour courant compte, 1 = dernier tour : il protège la phase adverse qui suit). `item` :
 * identifiant de la puce qui l'a posé (relance : `SupportItem.stacks`) ; absent : inconnu, jamais remplacé. `returned` : renvoi de dégâts en %
 * (Épine, `EffectDamageReturn`, sans bouclier : `absolute` et `relative` à 0), crédité par `BeamFacts.returnedDamage` ; absent : aucun.
 */
export interface ShieldBuff { readonly absolute: number; readonly relative: number; readonly turns: number; readonly item?: number; readonly returned?: number }

export interface BoostItem {
	readonly chip: Chip
	readonly stat: Buff["stat"]
	/** Force, PT ou PM (par tour d'effet, entiers : PT arrondis comme le moteur, PM tronqués) ou agilité ajoutés. */
	readonly gain: number
	/** Durée de l'effet en tours, le tour du lancer compris : PARAMÈTRE non vérifié en combat (`docs/strategies.md`, « Limites connues »). */
	readonly turns: number
	readonly cost: number
	/** Boost visé (fiches 200 et 202) : lancé sur une case de sa portée, gain selon les cibles de sa zone (`BeamAimedBoost.ts`). Absent : sur ma case. */
	readonly aimed?: AimedBoost
	/**
	 * La puce retire aussi mes entraves (Affranchissement, `REMOVE_SHACKLES` 49, moteur `EffectRemoveShackles` : avant ses autres effets) : la
	 * variante me rend ce tour les PT, PM et caractéristiques ôtés (`BeamVariants.freedOf`), l'état suivant n'en porte plus (`nextState`).
	 */
	readonly frees?: true
	/**
	 * PV que la puce ôte à l'entité boostée (contrecoup, `AFTEREFFECT`, Dopage ; moteur `EffectAftereffect` : (v1 + jet × v2) × (1 + science / 100)
	 * au lancer, puis autant au début de chacun de ses `turns` tours) : sur le 1er boost de la puce seulement. Retranché du gain d'un boost d'allié
	 * (`AllySupport.allyBoostGain`). Absent : aucun.
	 */
	readonly hurt?: number
}

/** Identifiant officiel du retrait d'entraves (`constant/get-all` : EFFECT_REMOVE_SHACKLES = 49). */
const REMOVE_SHACKLES_ID = 49
/** Identifiant officiel du contrecoup (`constant/get-all` : EFFECT_AFTEREFFECT = 25). */
const AFTEREFFECT_ID = 25

/** Contrecoup moyen que la puce pose sur une entité de bits `bits` (`BoostItem.hurt`), coup du lancer et ticks de sa durée compris ; 0 : aucun. */
function aftereffectOf(chip: Chip, science: number, bits: number): number {
	let hurt = 0
	for (const feature of featuresOf(chip)) {
		if (feature.type !== (Effect.AFTEREFFECT ?? AFTEREFFECT_ID) || !featureReaches(feature, bits)) continue
		const mean = (feature.minValue + feature.maxValue) / 2
		const ticks = Number.isFinite(feature.turns) && feature.turns > 0 ? feature.turns : 0
		if (mean > 0) hurt += mean * (1 + (Number.isFinite(science) && science > 0 ? science : 0) / 100) * (1 + ticks)
	}
	return hurt
}

export type { AimedBoost } from "./BeamAimedBoost.js"

/**
 * Puce de soutien lancée sur moi (`supportOf`) : sa lecture de BASE sur moi (`ItemCare.CareBase` : soin, soin sur la durée, vie max, boucliers),
 * relue aux statistiques du tour simulé (`ItemCare.careAt` : sagesse et résistance boostées, Connaissance, Solidification ; critique espéré).
 */
export interface SupportItem extends CareBase {
	readonly chip: Chip
	readonly cost: number
	/** Soin rendu au lancer (`heal`, `rawHeal`) : rien à rendre à PV pleins. */
	readonly heals: boolean
	/**
	 * Soin sur la durée ou vie max (`ticks`, `vitality`, `nova`) : vaut aussi à PV pleins (`BeamVariants.supportSubsets`), sauf un soin sur la durée
	 * seul (ni vie max ni vie max ôtée), proposé seulement si quelqu'un de mon équipe est blessé.
	 */
	readonly lasting: boolean
	/**
	 * Soin rendu au lancer d'une puce utilisable une fois par combat (recharge -1, Régénération) : proposé seulement à une blessure sérieuse
	 * (`seriouslyHurt`), pour ne pas la perdre sur quelques PV manquants. Absent : non.
	 */
	readonly once?: true
	/** Bouclier ou renvoi de dégâts (`CareBase.turns` > 0) : posé en `ShieldBuff` pour sa durée, permis par `allowShielding`. */
	readonly shields: boolean
	/**
	 * Relance pendant son effet (moteur `Effect.createEffect`) : cumulable (`STACKABLE` sur ses effets de bouclier), le nouveau bouclier
	 * s'ajoute ; sinon il REMPLACE celui de la même puce. `locked` (`NOT_REPLACEABLE`, `Attack.applyOnCell`) : tant qu'un effet de la
	 * puce est sur moi, son bouclier n'est pas posé.
	 */
	readonly stacks: boolean
	readonly locked: boolean
	/**
	 * Un effet `ANTIDOTE` m'atteint (fiche 201, moteur `EffectAntidote` : `Entity.clearPoisons`, au lancer) : tous les poisons sur moi sont retirés,
	 * de tout lanceur (`BeamStep.stepReaderOf` : perte sûre évitée ; `BeamNext.nextState`). Proposée seulement quand un poison posé est sur moi
	 * (`BeamVariants.supportSubsets`).
	 */
	readonly cleanses: boolean
	/**
	 * Réduction d'effets qui m'atteint (Libération lancée sur moi, effet `DEBUFF` : moteur `Entity.reduceEffects`) : part de chaque effet sur moi
	 * qu'elle retire, sans critique (au plus 1). Elle retire cette part de mes poisons (`BeamStep.stepReaderOf`, `BeamNext.nextState`), mais aussi de
	 * mes boosts et de mes boucliers : proposée seulement quand un poison posé est sur moi et que je ne porte ni boost, ni bouclier, ni soin sur la
	 * durée, et jamais avec un boost du même tour (`BeamVariants.supportSubsets`, `BeamRefine.purgeFits`). Absent : aucune.
	 */
	readonly purges?: number
	/**
	 * Soutien visé (`BeamAimedCare.ts`, Perfusion) : portée min > 0, lancé sur une case voisine dont la zone me couvre ; sa lecture sur moi est déjà
	 * × `aim.factor`. Proposé seulement si une case convient depuis la case de lancer (`BeamVariants.supportSubsets`). Absent : sur ma case.
	 */
	readonly aim?: CareAim
}

/**
 * Ce qu'une puce apporte à un allié autre que moi, lancée sur sa case : soin pur de BASE (sagesse et agilité à 0, 0 : aucun, `pureCareOf`), sa
 * lecture (`care`, relue à la sagesse et l'agilité du tour : `ItemCare.healAt`), boosts, et protection (`guard`, fiche 146 : boucliers et vie
 * max de BASE, `guardCareOf` ; `NO_CARE` : aucune) avec ses règles de relance sur un allié qui porte encore son bouclier (`relaunch`, mêmes
 * règles que `SupportItem.stacks` et `locked`).
 */
export interface AidReach {
	readonly heal: number; readonly care: CareBase; readonly boosts: readonly BoostItem[]; readonly guard: CareBase
	readonly relaunch: { readonly stacks: boolean; readonly locked: boolean }
	/** La puce retire les poisons de cet allié (effet `ANTIDOTE` qui l'atteint, avec seulement des soins : Antidote, puce 110). Absent : non. */
	readonly cleanses?: true
}

/**
 * Puce lançable sur un allié (fiche 141) : ce qu'elle apporte à un poireau allié (`leek`) et à une invocation alliée (`summon`), effets qui
 * les atteignent seuls (`ItemReach.allyBits`). Légalité depuis ma case : `BeamWalk.canCastFrom`.
 */
export interface AidItem { readonly chip: Chip; readonly cost: number; readonly leek: AidReach; readonly summon: AidReach }

/**
 * Boost réservé aux invocations (fiche 141) : la puce apporte un boost à une invocation alliée et rien à un poireau allié (Férocité, Fouet :
 * cibles 22). Seuls ceux-là vont sur mes bulbes ; un boost qu'un poireau peut aussi recevoir (protéine) n'y va pas (question à l'éleveur).
 */
export function reservedForSummons(aid: AidItem): boolean {
	return aid.summon.boosts.length > 0 && aid.leek.boosts.length === 0 && aid.leek.heal === 0
}

/**
 * Saut (fiche 144, `Movement.leapOf`) : sa géométrie de lancer et les effets de caractéristique qu'il pose sur moi, son lanceur (Saut : agilité
 * +100, 2 tours ; moteur : un effet « sur le lanceur » l'atteint où que la puce soit lancée). Variante du faisceau (`Variant.leap`).
 */
export interface LeapItem { readonly chip: Chip; readonly cast: MoveCast; readonly cost: number; readonly buffs: readonly Buff[] }

/**
 * Effets « sur le lanceur » d'une puce de saut, en bonus (valeur espérée arrondie comme le moteur, science pour les boosts non bruts ; PT et
 * PM bruts multipliés par les cibles : `ownCellTargets`, le lanceur n'est pas compté).
 */
function leapItemOf(chip: Chip, science: number): LeapItem | null {
	const cast = leapOf(chip)
	if (cast === null) return null
	const buffs: Buff[] = []
	for (const feature of featuresOf(chip)) {
		const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
		const line = (modifiers & MODIFIER_ON_CASTER) !== 0 ? statEffectOf(feature.type) : null
		if (line === null || line.sign < 0) continue
		const stat = line.stat
		if (stat !== "strength" && stat !== "tp" && stat !== "agility" && stat !== "mp" && stat !== "resistance" && stat !== "wisdom") continue
		const value = castValueOf(feature, scaleFactorOf(line, { science })) * ownCellTargets(feature)
		if (value > 0) buffs.push({ stat, value, turns: Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1) })
	}
	return { chip, cast, cost: cast.cost, buffs }
}

export interface Catalog {
	readonly book: CombatBook
	/** Toutes mes puces (sans doublon) : l'indice sert aux tableaux de cooldowns. */
	readonly chips: readonly Chip[]
	readonly chipIndex: ReadonlyMap<Chip, number>
	/** Boosts et soutiens sur moi : lancés sur ma case (`castsOnSelf` ; soutien visé : `SupportItem.aim`), effets qui m'atteignent seuls (`ItemReach.selfBits`). */
	readonly boosts: readonly BoostItem[]
	readonly supports: readonly SupportItem[]
	/** Mes puces de soin pur ou de boost lançables sur un allié (`AidItem`). */
	readonly aids: readonly AidItem[]
	/** Mes puces de saut (fiche 144, `LeapItem`) ; vide sans elles. */
	readonly leaps: readonly LeapItem[]
	/** Mes boosts visés (fiche 200, `AimedBoost`), de PT d'abord ; vide sans eux. */
	readonly aimed: readonly AimedBoost[]
	/** Statistiques SANS les boosts actifs, et les boosts actifs à part (ils expirent). */
	readonly base: {
		readonly strength: number; readonly magic: number; readonly agility: number; readonly tp: number; readonly mp: number
		readonly resistance: number; readonly wisdom: number
		/** Science (nova vitalité de mes soutiens, `ItemCare.careAt`) : aucun boost ne la change dans le livre. */
		readonly science: number
	}
	readonly buffs: readonly Buff[]
	/** Boucliers déjà actifs au début du tour. */
	readonly shields: readonly ShieldBuff[]
	/** Mes boosts de magie sur moi (Sorcellerie, Prisme : stat « magic »), lus même sans objet qui lit ma magie ; absent : aucun. */
	readonly magicBoosts?: readonly BoostItem[]
	/** Un boost de magie et un objet du livre qui lit ma magie : alors seulement `magicBoosts` est dans `boosts`, essayé par le faisceau. */
	readonly magicBoosted?: true
	/** Un de mes boosts retire mes entraves (`BoostItem.frees`, Affranchissement) : seul alors le faisceau les retire. Absent : aucun. */
	readonly freeing?: true
	/** Un renvoi de dégâts parmi mes soutiens ou actif sur moi (`ShieldBuff.returned`) : seul alors le faisceau le crédite. Absent : aucun. */
	readonly returns?: true
}

/**
 * Boosts d'une puce lancée par un lanceur de science `science` sur une entité de bits `bits` (`ItemReach.targetBits` ; défaut : le lanceur
 * poireau) : force, PT, PM, résistance, sagesse, agilité (gains par tour d'effet, PT et PM entiers ; durée `turns` ≥ 1), ses effets qui
 * l'atteignent seuls (`featureReaches`) ; non bruts (force, PT, PM, agilité, résistance 21, sagesse 22) × (1 + science / 100). Sur le
 * lanceur (bit `TARGET_CASTER`) : lancée sur sa case, rien si sa portée min l'interdit (`castsOnSelf` : Férocité, Rempart). Mes boosts
 * (`catalogFor`), mes aides d'allié, celles d'un bulbe simulé (`BookSummon.ts`).
 */
export function boostItemsOf(chip: Chip, science: number, bits = SELF_LEEK): BoostItem[] {
	if ((bits & TARGET_CASTER) !== 0 && !castsOnSelf(infoOf(chip))) return []
	const boosts: BoostItem[] = []
	const strength = strengthBoostOf(chip, science, bits)
	const tp = tpBoostOf(chip, science, bits)
	const agility = agilityBoostOf(chip, science, bits)
	if (strength > 0) boosts.push({ chip, stat: "strength", gain: strength, turns: Math.max(1, strengthBoostTurns(chip, bits)), cost: chip.cost })
	// PT arrondis au plus proche, comme le moteur (`EffectBuffTP`, `EffectRawBuffTP`) : Fouet (0,6 à 0,7) donne 1 PT (fiche 141).
	const tpGain = Math.round(tp)
	if (tpGain >= 1) boosts.push({ chip, stat: "tp", gain: tpGain, turns: Math.max(1, tpBoostTurns(chip, bits)), cost: chip.cost })
	const mp = Math.floor(mpBoostOf(chip, science, bits))
	if (mp >= 1) boosts.push({ chip, stat: "mp", gain: mp, turns: Math.max(1, mpBoostTurns(chip, bits)), cost: chip.cost })
	const resistance = resistanceBoostOf(chip, science, bits)
	const wisdom = wisdomBoostOf(chip, science, bits)
	if (resistance > 0) boosts.push({ chip, stat: "resistance", gain: resistance, turns: Math.max(1, resistanceBoostTurns(chip, bits)), cost: chip.cost })
	if (wisdom > 0) boosts.push({ chip, stat: "wisdom", gain: wisdom, turns: Math.max(1, wisdomBoostTurns(chip, bits)), cost: chip.cost })
	if (agility > 0) boosts.push({ chip, stat: "agility", gain: agility, turns: Math.max(1, agilityBoostTurns(chip, bits)), cost: chip.cost })
	const hurt = boosts.length === 0 ? 0 : aftereffectOf(chip, science, bits)
	if (hurt > 0) boosts[0] = { ...boosts[0]!, hurt }
	return boosts
}

/**
 * Lecture d'une puce de soin pur (toutes ses features `HEAL` ou `RAW_HEAL`) sur une entité de bits `bits` (`ItemCare.careBaseOf` : ses effets
 * qui l'atteignent, lancée sur sa case) ; `NO_CARE` pour une autre puce ou si aucun soin ne l'atteint.
 */
export function pureCareOf(chip: Chip, bits: number): CareBase {
	const features = featuresOf(chip)
	if (features.length === 0 || !features.every((feature) => isHealType(feature.type))) return NO_CARE
	return careBaseOf(chip, bits)
}

/**
 * Soin d'une puce de soin pur lancée par un lanceur de sagesse `wisdom` et d'agilité `agility` sur une entité de bits `bits` (défaut : un
 * poireau allié), comme le moteur (`ItemCare.healAt` : × (1 + sagesse / 100), critique espéré, soin sur la durée compté en entier) ; 0 pour
 * une autre puce. Une seule règle pour les soins de mes bulbes (`BookSummon.ts`), ceux d'un poireau allié soigneur (fiche 136) et l'objectif
 * d'un suiveur (`BulbObjectives.ts`) ; mes aides d'allié gardent la lecture (`AidReach.care`).
 */
export function pureHealOf(chip: Chip, wisdom: number, bits = allyBits(false), agility = 0): number {
	return healAt(pureCareOf(chip, bits), wisdom, agility)
}

const isGuard = (feature: Feature): boolean => isShieldType(feature.type)

/**
 * Protection d'une puce de soutien (seulement des soins, des gains de vie max et des boucliers, `ItemCare.isCareType`) lancée sur la case d'une
 * entité de bits `bits` (fiche 146) : sa lecture (`careBaseOf`) si un bouclier ou un gain de vie qui rend des PV (`BOOST_MAX_LIFE`) l'atteint ;
 * `NO_CARE` sinon (soin pur : `pureCareOf` ; vie max seule, `NOVA_VITALITY` : aucun PV gardé face au danger).
 */
export function guardCareOf(chip: Chip, bits: number): CareBase {
	const features = featuresOf(chip)
	if (features.length === 0 || !features.every((feature) => isCareType(feature.type))) return NO_CARE
	const care = careBaseOf(chip, bits)
	return care.absolute + care.rawAbsolute + care.relative + care.rawRelative + care.vitality > 0 ? care : NO_CARE
}

/** Règles de relance des boucliers d'une puce (`SupportItem.stacks`, `locked`) : ses features de bouclier qui atteignent `bits`. */
export function relaunchOf(chip: Chip, bits: number): { readonly stacks: boolean; readonly locked: boolean } {
	const guards = featuresOf(chip).filter((feature) => isGuard(feature) && featureReaches(feature, bits))
	const modifiers = (feature: Feature): number => Number.isInteger(feature.modifiers) ? feature.modifiers : 0
	return {
		stacks: guards.length > 0 && guards.every((feature) => (modifiers(feature) & MODIFIER_STACKABLE) !== 0),
		locked: guards.some((feature) => (modifiers(feature) & MODIFIER_NOT_REPLACEABLE) !== 0)
	}
}

/**
 * Blessure sérieuse : part de la vie max qui doit manquer pour lancer un soin utilisable une fois par combat (Régénération), sur moi ou sur
 * un allié. En dessous, elle est gardée pour plus tard.
 */
export const SERIOUS_WOUND = 0.4

/** La puce ne sert qu'une fois par combat (recharge -1). */
export const oncePerFight = (chip: Chip): boolean => chip.cooldown < 0

/** `missing` PV manquants sur `maxLife` font-ils une blessure sérieuse (`SERIOUS_WOUND`) ? */
export const seriouslyHurt = (missing: number, maxLife: number): boolean => missing > 0 && missing >= SERIOUS_WOUND * maxLife

/**
 * Puce de soutien (seulement des soins, des gains de vie max, des boucliers, des renvois de dégâts, `ItemCare.isCareType`, et des antidotes, fiche 201) lancée sur moi,
 * sur ma case (`castsOnSelf`), ou sur une case voisine dont la zone me couvre (soutien visé, `BeamAimedCare.careAimOf` : Perfusion, portée 2-6,
 * cercle 2, lue × 0,6) : sa lecture sur moi (`ItemCare.careBaseOf`, `bits` : `selfBits`) et son antidote (`SupportItem.cleanses`) ; null
 * sans effet sur moi. Rempart (portée 2-7, case seule) : null ; une version lançable sur soi n'y compterait que son effet de cibles 14 (moteur
 * `filterTarget`), pas celui de cibles 22. Antidote (puce 110 : `ANTIDOTE` puis soin, cibles 30) : un soutien qui retire mes poisons et soigne.
 */
function supportOf(chip: Chip, bits: number): SupportItem | null {
	const features = featuresOf(chip)
	const debuff = (feature: Feature): boolean => feature.type === DEBUFF_ID || feature.type === TOTAL_DEBUFF_ID
	if (features.length === 0 || !features.every((feature) => isCareType(feature.type) || feature.type === ANTIDOTE_ID || debuff(feature))) return null
	const aim = castsOnSelf(infoOf(chip)) ? null : careAimOf(chip)
	if (aim === null && !castsOnSelf(infoOf(chip))) return null
	const cleanses = features.some((feature) => feature.type === ANTIDOTE_ID && featureReaches(feature, bits))
	// Réduction d'effets sur moi (17 décembre 2026, Libération contre le poison) : seulement lancée sur ma case et sans autre effet que des soins.
	const reducer = aim === null ? features.find((feature) => debuff(feature) && featureReaches(feature, bits)) : undefined
	const purges = reducer === undefined ? 0 : Math.min(1, Math.floor((reducer.minValue + reducer.maxValue) / 2) / 100)
	const care = careBaseOf(chip, bits, aim?.factor ?? 1)
	if (care === NO_CARE && !cleanses && !(purges > 0)) return null
	return {
		...care, chip, cost: chip.cost, heals: care.heal > 0 || care.rawHeal > 0, lasting: care.ticks.length > 0 || care.vitality > 0 || care.nova > 0,
		...(oncePerFight(chip) && (care.heal > 0 || care.rawHeal > 0) ? { once: true as const } : {}), shields: care.turns > 0, ...relaunchOf(chip, bits), cleanses, ...(purges > 0 ? { purges } : {}), ...(aim === null ? {} : { aim })
	}
}

/** Ce que `chip` apporte à un allié poireau et à un allié invocation (`AidItem`) ; null si elle n'aide aucun des deux. */
function aidOf(chip: Chip, science: number): AidItem | null {
	const reach = (summoned: boolean): AidReach => {
		const bits = allyBits(summoned)
		// Antidote sur un allié (14 décembre 2026) : un effet `ANTIDOTE` qui l'atteint et rien d'autre que des soins ; son soin est lu avec lui.
		const features = featuresOf(chip)
		const cleanses = features.some((feature) => feature.type === ANTIDOTE_ID && featureReaches(feature, bits)) &&
			features.every((feature) => isHealType(feature.type) || feature.type === ANTIDOTE_ID)
		const care = cleanses ? careBaseOf(chip, bits) : pureCareOf(chip, bits)
		const heal = healAt(care, 0, 0)
		return {
			heal, care, boosts: heal > 0 || cleanses ? [] : boostItemsOf(chip, science, bits), guard: heal > 0 || cleanses ? NO_CARE : guardCareOf(chip, bits),
			relaunch: relaunchOf(chip, bits), ...(cleanses ? { cleanses: true as const } : {})
		}
	}
	const leek = reach(false)
	const summon = reach(true)
	const helps = (aid: AidReach): boolean => aid.heal > 0 || aid.boosts.length > 0 || aid.guard !== NO_CARE || aid.cleanses === true
	return helps(leek) || helps(summon) ? { chip, cost: chip.cost, leek, summon } : null
}

/**
 * Boucliers actifs sur l'entité `ownerId` (effets `effects`, lus une fois ; vulnérabilités : négatives), par la table du moteur (`StatEffects.ts`,
 * fiche 143) : mes boucliers (`catalogFor`) et ceux d'un allié que je protège (fiche 146). Puce qui l'a posé (objet ou identifiant selon l'API,
 * `Effect.item`) : une relance non cumulable de la même puce le remplace. Vulnérabilité posée par un autre (un ennemi) : sans item ; elle perd un
 * tour au début du tour de son lanceur, AVANT qu'il tire à la phase qui suit : elle couvre une phase de moins (shotgun, 1 tour : aucune ;
 * neutrino, 2 tours : la prochaine). `playsFirst` : l'entité joue avant la phase adverse qui vient (mon bulbe, lu à mon tour) : les effets
 * qu'elle s'est posés perdent aussi un tour avant elle. Renvoi de dégâts (Épine) : `ShieldBuff.returned`, sans bouclier.
 */
export function shieldBuffsOf(effects: readonly Effect[], ownerId: number, playsFirst = false): ShieldBuff[] {
	const shields: ShieldBuff[] = []
	for (const effect of effects) {
		if (!(effect.turns > 0)) continue
		const returned = effect.type === damageReturnType()
		const line = returned ? null : statEffectOf(effect.type)
		if (!returned && (line === null || (line.stat !== "absolute" && line.stat !== "relative"))) continue
		const value = returned ? effect.value : signedValueOf(effect)
		if (returned ? !(value > 0) : value === 0) continue
		const source = typeof effect.item === "number" ? effect.item : effect.item?.id
		const item = value > 0 && typeof source === "number" ? { item: source } : {}
		const caster = typeof effect.caster === "number" ? effect.caster : effect.caster?.id
		const turns = (value < 0 && caster !== ownerId) || (playsFirst && caster === ownerId) ? effect.turns - 1 : effect.turns
		if (turns > 0) {
			shields.push(returned ? { absolute: 0, relative: 0, turns, ...item, returned: value }
				: { absolute: line!.stat === "absolute" ? value : 0, relative: line!.stat === "relative" ? value : 0, turns, ...item })
		}
	}
	return shields
}

/**
 * Livre de chaque entité planifiée dans ce module, par identifiant : moi, ou un bulbe (il exécute le module de son invocateur). Un bulbe
 * mort laisse son livre ici (quelques tables).
 */
const books = new Map<number, { items: ReadonlySet<Weapon | Chip>; book: CombatBook; science: number | null }>()

/** PT du tour : `maxTP` (boosts actifs compris), jamais moins que ce qu'il reste (`tp`) ; sans `maxTP`, `tp`. Les tours simulés en partent. */
const turnTp = (me: Me): number => Math.max(me.tp, me.maxTP ?? me.tp)

/**
 * Plafond de PT de la table : PT du tour + meilleur boost de PT, arrondi à 5, au plus 30 (`TACTICAL_LIMITS.tp`) ; `exact` : sans arrondi (relevé
 * par un boost visé, `catalogFor`).
 */
function bookTp(me: Me, tpGain: number, exact = false): number {
	const need = Math.max(1, turnTp(me) + tpGain)
	return Math.min(30, exact ? need : Math.ceil(need / 5) * 5)
}

/**
 * Livre du combat de `me` (items d'éclaboussure des puces de zone compris, `withSplashItems`) : gardé par entité, reconstruit seulement
 * si l'ensemble de ses armes et puces change, si son plafond de PT ne suffit plus, ou si sa science change quand une arme pose un bonus
 * de force amplifié sur son lanceur (`SelfBoost.science`). L'arme en main n'en fait pas partie (elle se lit
 * avec `held`) : un livre gardé garde l'ordre de sa construction (arme alors en main d'abord), qui départage les combos de même total.
 * Chaque item est lu contre un poireau et contre une invocation (cibles de ses features, `bookItemOf`) ; sans effet sur l'une des deux
 * sortes, il y est inerte (`inertOf`) ; la liste contre les invocations n'est gardée que si elle diffère (`CombatBook.summonItems`).
 * `exact` : un livre reconstruit l'est au plafond juste (`bookTp`).
 */
export function bookFor(me: Me, tpGain = 0, science = Number.isFinite(me.science) ? me.science : 0, exact = false): CombatBook {
	const refs = [...new Set([...(me.weapon ? [me.weapon] : []), ...me.weapons, ...me.chips])]
	const need = Math.min(30, Math.max(1, turnTp(me) + tpGain))
	const kept = books.get(me.id)
	if (kept !== undefined && kept.book.maxTp >= need && (kept.science === null || kept.science === science) && kept.items.size === refs.length &&
		refs.every((ref) => kept.items.has(ref))) return kept.book
	const weapons = new Set<Weapon | Chip>([...(me.weapon ? [me.weapon] : []), ...me.weapons])
	const leeks: BookItem[] = []
	const summons: BookItem[] = []
	let differs = false
	for (const ref of refs) {
		if (!validCost(ref.cost)) continue
		const leek = bookItemOf(ref, !weapons.has(ref), science)
		const summon = bookItemOf(ref, !weapons.has(ref), science, true)
		if (leek === null && summon === null) continue
		leeks.push(leek ?? inertOf(summon!))
		summons.push(summon ?? inertOf(leek!))
		differs ||= leek === null || summon === null || CombatBook.keyOf([leek], 0) !== CombatBook.keyOf([summon], 0)
	}
	// Entrave ou vie max ôtée seule contre les deux sortes de cible (`BeamBind.ts`) : lancée sur sa cible seulement, sans item d'éclaboussure (rangs des deux listes gardés).
	const acts = (item: BookItem): boolean => item.hits.length > 0 || item.poses !== undefined || item.kill === true
	const bare = new Set<number>()
	leeks.forEach((item, i) => { if (!acts(item) && !acts(summons[i]!)) bare.add(i) })
	const book = new CombatBook(withSplashItems(leeks, bare), bookTp(me, tpGain, exact), differs ? withSplashItems(summons, bare) : undefined)
	books.set(me.id, { items: new Set(refs), book, science: book.items.some((item) => item.self?.science === true) ? science : null })
	return book
}

/**
 * Recharge d'une puce au début du tour simulé qui suit son lancer (tours avant qu'elle soit relançable, 0 = prête). Moteur
 * (`Entity.addCooldown`) : une recharge de base négative (une fois par combat) devient `MAX_TURNS + 2`, plus que le combat : la puce ne
 * revient pas (Infinity). Sinon la recharge de base moins le tour qui commence, au moins 0.
 */
export function cooldownAfterCast(base: number): number {
	return base < 0 ? Number.POSITIVE_INFINITY : Math.max(0, base - 1)
}

/**
 * Recharge d'une puce au tour réel (`Chip.currentCooldown`) : une puce une fois par combat déjà lancée (recharge de base négative, recharge
 * courante > 0) ne revient pas avant la fin du combat (Infinity, comme `cooldownAfterCast`).
 */
export function currentCooldownOf(chip: Chip): number {
	return chip.cooldown < 0 && chip.currentCooldown > 0 ? Number.POSITIVE_INFINITY : chip.currentCooldown
}

/** Oublie les livres (tests ; un nouveau combat repart d'un module neuf). */
export function resetBookCache(): void { books.clear() }

/**
 * Inventaire du tour : le livre d'attaque, les boosts et les puces de soin et de bouclier sur moi, mes aides d'allié, et les boosts déjà
 * actifs. Moi : un poireau, ou un bulbe (il exécute le module de son invocateur) : cibles des effets selon ma sorte (`selfBits`). Plafond de PT du
 * livre : PT du tour + meilleur boost de PT. Un boost visé prêt (recharge 0) y compte à son plus grand gain construit sur `enemies` à leur case du
 * tour (fiche 200, `aimedPeak`, borne de coût comprise : Convoitise sans deux ennemis qu'une même zone couvre ne le relève pas) ; un livre qu'il
 * relève l'est au plus juste (sans arrondi à 5 : borne de coût, les tables grandissent avec le plafond), puis gardé comme un autre. Un gain plus
 * grand aux tours simulés est lu au plafond.
 */
export function catalogFor(me: Me, enemies: readonly Entity[] = []): Catalog {
	const chips = [...new Set(me.chips)]
	const science = Number.isFinite(me.science) ? me.science : 0
	const self = selfBits(isAllySummon(me))
	const boosts: BoostItem[] = []
	const supports: SupportItem[] = []
	const aids: AidItem[] = []
	const leaps: LeapItem[] = []
	const aimed: AimedBoost[] = []
	let bestTp = 0
	let aimedTp = 0
	const buffs: Buff[] = []
	const effects = me.effects ?? []
	// Effets actifs sur moi, lus par la table du moteur (`StatEffects.ts`, fiche 143) : boucliers et vulnérabilités (négatives), bruts compris
	// (`shieldBuffsOf`) ; boosts et entraves (négatives) de mes caractéristiques, retirés de la base : ils tombent à leur durée aux tours simulés.
	// Magie active et science restent lues au tour réel (seul un boost de magie lancé au faisceau varie) ; ma puissance n'est pas lue par le livre.
	const shieldBuffs = shieldBuffsOf(effects, me.id)
	const removed = { strength: 0, tp: 0, agility: 0, mp: 0, resistance: 0, wisdom: 0 }
	for (const effect of effects) {
		if (!(effect.turns > 0)) continue
		const line = statEffectOf(effect.type)
		const value = signedValueOf(effect)
		if (line === null || value === 0 || line.stat === "absolute" || line.stat === "relative") continue
		const stat = line.stat
		if (stat !== "strength" && stat !== "tp" && stat !== "agility" && stat !== "mp" && stat !== "resistance" && stat !== "wisdom") continue
		const locked = value < 0 && ((Number.isInteger(effect.modifiers) ? effect.modifiers : 0) & MODIFIER_IRREDUCTIBLE) !== 0
		buffs.push({ stat, value, turns: effect.turns, ...(locked ? { locked: true as const } : {}) })
		removed[stat] += value
	}
	const magicBoosts: BoostItem[] = []
	// PT que mes entraves réductibles m'ôtent (Affranchissement les rend : plafond du livre).
	const freedTp = buffs.reduce((sum, buff) => buff.value < 0 && buff.locked !== true && buff.stat === "tp" ? sum - buff.value : sum, 0)
	for (const chip of chips) {
		if (!validCost(chip.cost)) continue
		const frees = featuresOf(chip).some((feature) => feature.type === (Effect.REMOVE_SHACKLES ?? REMOVE_SHACKLES_ID) && featureReaches(feature, self))
		for (const found of boostItemsOf(chip, science, self)) {
			const boost: BoostItem = frees ? { ...found, frees: true } : found
			boosts.push(boost)
			if (boost.stat === "tp") bestTp = Math.max(bestTp, boost.gain + (frees ? freedTp : 0))
		}
		const magic = castsOnSelf(infoOf(chip)) ? magicBoostOf(chip, self) : 0
		if (magic > 0) magicBoosts.push({ chip, stat: "magic", gain: magic, turns: Math.max(1, magicBoostTurns(chip, self)), cost: chip.cost })
		const support = supportOf(chip, self)
		if (support !== null) supports.push(support)
		const aid = aidOf(chip, science)
		if (aid !== null) aids.push(aid)
		const leap = leapItemOf(chip, science)
		if (leap !== null) leaps.push(leap)
		const aim = aimedBoostOf(chip)
		if (aim !== null) {
			aimed.push(aim)
			if (aim.stat === "tp" && currentCooldownOf(chip) === 0) aimedTp = Math.max(aimedTp, aimedPeak(aim, enemies))
		}
	}
	const book = aimedTp > bestTp ? bookFor(me, aimedTp, science, true) : bookFor(me, bestTp, science)
	// Boost de magie sur moi (Sorcellerie) : variante du faisceau seulement si un objet du livre lit ma magie (poison, entrave × magie : `magicBoosted`).
	// Lu par la table (`CombatBook.resolveBoost`) et mes entraves (`phaseEnemiesOf`) ; une magie déjà active reste lue au tour réel (base).
	const readsMagic = (item: BookItem): boolean => item.stat === "magic" || item.ticks !== undefined || item.shackles?.some((step) => step.scaled) === true
	const magicBoosted = magicBoosts.length > 0 && (book.items.some(readsMagic) || book.summonItems?.some(readsMagic) === true)
	if (magicBoosted) boosts.push(...magicBoosts)
	return {
		book, chips, chipIndex: new Map(chips.map((chip, i) => [chip, i])), boosts, supports, aids, leaps,
		aimed: aimed.length < 2 ? aimed : aimed.sort((a, b) => Number(a.stat === "mp") - Number(b.stat === "mp")),
		base: {
			strength: Math.max(0, me.strength - removed.strength), magic: me.magic || 0,
			agility: Math.max(0, (me.agility || 0) - removed.agility), tp: Math.max(0, turnTp(me) - removed.tp),
			mp: Math.max(0, Math.max(me.mp, me.maxMP ?? me.mp) - removed.mp),
			resistance: Math.max(0, (me.resistance || 0) - removed.resistance), wisdom: Math.max(0, (me.wisdom || 0) - removed.wisdom), science
		},
		buffs, shields: shieldBuffs, ...(magicBoosts.length === 0 ? {} : { magicBoosts }), ...(magicBoosted ? { magicBoosted: true as const } : {}), ...(boosts.some((boost) => boost.frees) ? { freeing: true as const } : {}),
		...(supports.some((support) => support.returns !== undefined) || shieldBuffs.some((shield) => shield.returned !== undefined) ? { returns: true as const } : {})
	}
}
