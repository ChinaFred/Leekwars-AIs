// @version:5.8
// file version: 25
import { type AidReach, type BoostItem, type Buff, type Catalog, type SupportItem, oncePerFight, reservedForSummons, seriouslyHurt } from "./BookCatalog.js"
import { type CareBase, NO_CARE } from "../Context/ItemCare.js"
import { type Boost, type Shield, type Stats, criticalChanceOf } from "./BookDamage.js"
import { type CombatTable, SHAPE } from "./CombatBook.js"
import type { BookItem } from "./BookItem.js"
import { allyBoostValue } from "./AllySupport.js"
import { aidServed } from "../Context/AidShare.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import {
	type AllyAid, type AllyTarget, type PreparedVariant, type SimEnemy, type SimState, type Variant
} from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { maxLifeOf, wisdomOf } from "./BeamFacts.js"
import { aimedCastFrom, aimedGains } from "./BeamAimedBoost.js"
import { aimedCareCell } from "./BeamAimedCare.js"

/**
 * Premier tir après un tour sans tir (fiche 167), lu par le crédit d'un boost de force posé sans tir (`idleShotShare`) : chance que mon
 * premier tir (arme ou puce de dégâts) tombe à mon t-ième tour suivant (colonne t − 1, t = 1 à 6 ; le reste : plus tard ou jamais), ligne
 * du contact du modèle ŝ (`idleBoostCredit` ; la dernière pour ŝ ≥ 3). Mesuré sur l'archive v9 à v20 hors combats internes : 1 308 tours
 * de nos poireaux sans tir non létal au faisceau (122 combats ; ŝ = 1 : 1 223 tours, 2 : 72, ≥ 3 : 13). Validation croisée par version sur
 * les 109 tours où le crédit s'appliquait (protéine, profondeur 1) : erreur quadratique 0,363 contre 0,649 pour l'ancien 0,75 × (durée − ŝ).
 */
export const FIRST_SHOT_CHANCE: readonly (readonly number[])[] = [
	[0.28, 0.168, 0.108, 0.063, 0.038, 0.031],
	[0.083, 0.222, 0.056, 0.083, 0.028, 0.014],
	[0, 0.077, 0.385, 0.154, 0, 0]
]

/**
 * Ce que le tour peut lancer en plus du tir : variantes de boost (`boostVariants`) préparées pour la lecture de la table
 * (`prepareVariants`, crédit d'un boost sans tir `idleBoostCredit`), soins et boucliers sur moi (`supportSubsets`) et soutiens d'allié
 * (`allyAidsOf` ; valeur d'une protection d'allié : `BeamGuard.guardValueOf`, fiches 146 et 320).
 */

/** Rien pour cet allié (un bulbe et une puce non réservée aux invocations). */
const NO_AID: AidReach = { heal: 0, care: NO_CARE, boosts: [], guard: NO_CARE, relaunch: { stacks: false, locked: false } }

/**
 * Soutiens d'allié qu'un tour du faisceau sait noter (fiche 130 ; tours simulés, fiche 318 : `BeamAllyAids.ts`, cibles lues à l'état), dans l'ordre
 * des options du tour : puce de soin pur × allié blessé, puis puce de boost × allié de valeur positive (`allyBoostValue`, lanceur `caster`, à la part
 * servie de ses aides : `AidShare.aidServed`, fiche 153 ; au tour `AllyTarget.turn`, rien sur une caractéristique que mes boosts de l'enchaînement
 * lui donnent encore), puis, avec `guard` (fiche 146), puce de protection × allié (poireau ou bulbe) dont la protection lit les faits
 * (`AllyTarget.guard`) : sa valeur dépend de ma case finale (fiche 320, `BeamGuard.guardValueOf`), l'appelant ne l'essaie qu'où elle vaut quelque
 * chose ; soin, boosts et protection : ce que la puce lui apporte selon sa sorte, poireau ou bulbe (`Catalog.aids`, effets qui l'atteignent seuls,
 * fiche 141) ; mon bulbe : boosts réservés aux invocations seuls ; le bulbe d'un autre (`AllyTarget.guardOnly`) : protections seules. `ready` :
 * puce prête ; `permitted` : soutien gardé (zone de soutien de la marche : soins et boosts, sans `guard`). Légalité depuis la case : `canCastFrom`,
 * à l'appelant.
 */
export function allyAidsOf(
	catalog: Catalog, allies: readonly AllyTarget[], caster: { readonly bulb: boolean }, ready: (chip: Chip) => boolean,
	permitted: (ally: AllyTarget, kind: AllyAid["kind"]) => boolean, guard = false
): AllyAid[] {
	const aids: AllyAid[] = []
	// Un bulbe ne reçoit que les boosts réservés aux invocations (`reservedForSummons`), jamais un soin ; celui d'un autre, rien de cela.
	const reachOf = (aid: Catalog["aids"][number], ally: AllyTarget) =>
		!isAllySummon(ally.entity) ? aid.leek : ally.guardOnly !== true && reservedForSummons(aid) ? aid.summon : NO_AID
	for (const aid of catalog.aids) {
		if (!ready(aid.chip)) continue
		for (const ally of allies) {
			const { heal, care, cleanses } = reachOf(aid, ally)
			// Antidote (14 décembre 2026) : un allié empoisonné le reçoit même à PV pleins, il lui épargne son poison (`AllyTarget.poison`).
			const cleansed = cleanses === true && (ally.poison ?? 0) > 0
			// Puce d'une fois par combat (Régénération) : seulement sur un allié sérieusement blessé (`seriouslyHurt`).
			const wounded = oncePerFight(aid.chip) ? seriouslyHurt(ally.missing, ally.entity.maxLife) : ally.missing > 0
			if (((heal > 0 && wounded) || cleansed) && permitted(ally, "heal")) {
				aids.push({ chip: aid.chip, cost: aid.cost, ally, kind: "heal", heal, care, boost: 0, ...(cleansed ? { cleanses: true as const } : {}) })
			}
		}
	}
	for (const aid of catalog.aids) {
		if (!ready(aid.chip)) continue
		for (const ally of allies) {
			const boosts = reachOf(aid, ally).boosts
			if (boosts.length === 0 || !permitted(ally, "boost")) continue
			// Chaque tour couvert au poids de son tour relatif à celui du lancer (fiche 321, `weighted`).
			const value = allyBoostValue(ally.entity, boosts, caster, aidServed(ally.entity.id), ally.turn ?? 0, ally.boosted?.map((boost) => boost.stat), true)
			if (value > 0) aids.push({ chip: aid.chip, cost: aid.cost, ally, kind: "boost", heal: 0, care: NO_CARE, boost: value })
		}
	}
	if (!guard) return aids
	for (const aid of catalog.aids) {
		if (!ready(aid.chip)) continue
		for (const ally of allies) {
			const reach = isAllySummon(ally.entity) ? aid.summon : aid.leek
			if (reach.guard === NO_CARE || ally.guard === undefined || !permitted(ally, "protect")) continue
			aids.push({ chip: aid.chip, cost: aid.cost, ally, kind: "protect", heal: 0, care: reach.guard, boost: 0, guard: reach.relaunch })
		}
	}
	return aids
}

/** Variante sans boost : statistiques du tour réel d'une protection essayée avant le choix des boosts (`BeamExpand`, `careStatsOf`). */
export const NO_BOOST: Variant = { boosts: [], cost: 0, tpGain: 0, buffs: [], tp: 0, mpGain: 0 }

/**
 * Le meilleur boost PRÊT d'une statistique (puce prête, abordable, aucun effet de la même statistique actif), ou undefined.
 * Aucun seuil de PV : à PV bas, le danger exposé et le classement des tours mortels jugent la variante. Le bonus d'une arme simulé
 * (`Buff.item`) ne compte pas comme effet actif : le moteur le cumule avec celui d'une puce.
 */
export function bestReadyBoost(env: Pick<BeamEnv, "me" | "catalog">, state: SimState, stat: Buff["stat"]): BoostItem | undefined {
	if (state.buffs.some((buff) => buff.stat === stat && buff.value > 0 && buff.turns > 0 && buff.item === undefined)) return undefined
	let best: BoostItem | undefined
	let bestGain = 0
	for (const boost of env.catalog.boosts) {
		if (boost.stat !== stat || state.cooldowns[env.catalog.chipIndex.get(boost.chip)!] !== 0 || boost.cost > state.tp) continue
		// Affranchissement : ses PT et ceux de mes entraves qu'il retire (`freedOf`).
		const gain = boost.frees === true && stat === "tp" ? boost.gain + freedOf(state).tp : boost.gain
		if (best === undefined || gain > bestGain || (gain === bestGain && boost.cost < best.cost)) { best = boost; bestGain = gain }
	}
	return best
}

/** Ce qu'un retrait de mes entraves (`BoostItem.frees`) me rend ce tour : PT, PM, et un bonus opposé à chacune pour les lectures du tour. */
interface Freed { readonly tp: number; readonly mp: number; readonly buffs: readonly Buff[] }
const NOT_FREED: Freed = { tp: 0, mp: 0, buffs: [] }

/**
 * Entraves réductibles que je porte à l'état (`Buff` négatif sans `locked` : lues sur moi, posées par les ennemis aux phases simulées) : retirées avant les autres
 * effets de la puce (moteur `EffectRemoveShackles`, `Entity.removeShackles`), elles rendent leurs PT et PM et leurs caractéristiques au tour ;
 * l'état suivant ne les porte plus (`BeamNext.nextState`).
 */
export function freedOf(state: SimState): Freed {
	let tp = 0
	let mp = 0
	let buffs: Buff[] | null = null
	for (const buff of state.buffs) {
		if (buff.locked === true || !(buff.value < 0) || !(buff.turns > 0)) continue
		if (buff.stat === "tp") tp -= buff.value
		else if (buff.stat === "mp") mp -= buff.value
		if (buffs === null) buffs = []
		buffs.push({ stat: buff.stat, value: -buff.value, turns: buff.turns })
	}
	return buffs === null ? NOT_FREED : { tp, mp, buffs }
}

/** Le soutien lit-il la résistance (boucliers non bruts, moteur `EffectAbsoluteShield`, `EffectRelativeShield`) ou la sagesse (soin, vie max) ? */
const usesResistance = (care: CareBase): boolean => care.absolute > 0 || care.relative > 0
const usesWisdom = (care: CareBase): boolean => care.heal > 0 || care.ticks.length > 0 || care.vitality > 0

/**
 * Un boost de résistance ou de sagesse sur moi peut-il valoir quelque chose ? Élagage à valeur nulle démontrable, pas un seuil : la simulation
 * juge la variante (`careStatsOf`, `wisdomOf`, tours simulés par `state.buffs`). Faux seulement si aucun de mes objets ne lit la statistique :
 * résistance, aucun bouclier non brut parmi mes soutiens (permis par le profil) et mes protections d'allié ; sagesse, ni soin ni vie max parmi
 * mes soutiens (permis) et mes aides d'allié, ni objet du livre à dégâts directs (vol de vie, moteur `EffectDamage`) ou qui soigne sa cible.
 */
function amplifies(env: BeamEnv, state: SimState, stat: "resistance" | "wisdom"): boolean {
	const allowed = env.supportAllowed(state)
	const uses = stat === "resistance" ? usesResistance : usesWisdom
	const permitted = stat === "resistance" ? allowed.shield : allowed.life ?? allowed.heal
	if (permitted && env.catalog.supports.some(uses)) return true
	// Aides d'allié : soin d'un poireau, protection d'un poireau ou d'un bulbe (un bulbe ne reçoit jamais de soin, `allyAidsOf`).
	if (env.catalog.aids.some((aid) => uses(aid.leek.care) || uses(aid.leek.guard) || uses(aid.summon.guard))) return true
	if (stat === "resistance") return false
	const book = env.catalog.book
	const steals = (item: BookItem): boolean => (item.heal ?? 0) > 0 || (item.poison !== true && item.hits.some((hit) => hit > 0))
	return book.items.some(steals) || (book.summonItems?.some(steals) ?? false)
}

/**
 * Variantes de boost du tour : aucune, ou un sous-ensemble du meilleur boost PRÊT par statistique (PT, force, agilité, PM, magie, résistance et sagesse
 * si un de mes objets les lit : `amplifies`), sans empiler un effet déjà actif, à tout niveau de PV (le score juge). Le boost de PT est lancé
 * d'abord (ses PT servent aux autres), celui de PM avant tout déplacement. Au tour 0 le boost de PM exige la zone et le danger
 * à PM + gain (`env.rootMpGain`) ; aux tours simulés la zone est calculée à PM + gain. Saut prêt (fiche 144) : chaque variante sans boost de
 * PM, aussi avec lui (`Variant.leap`).
 */
const STATS = ["tp", "strength", "agility", "mp", "resistance", "wisdom"] as const
const STATS_MAGIC = [...STATS, "magic"] as const
export function boostVariants(env: BeamEnv, state: SimState, k: number): Variant[] {
	const none: Variant = { boosts: [], cost: 0, tpGain: 0, buffs: [], tp: state.tp, mpGain: 0 }
	// Magie (Sorcellerie) : seulement si un objet du livre la lit (`Catalog.magicBoosted`) ; sinon la liste reste la même.
	const ready = (env.catalog.magicBoosted === true ? STATS_MAGIC : STATS)
		.map((stat) => (stat !== "resistance" && stat !== "wisdom") || amplifies(env, state, stat) ? bestReadyBoost(env, state, stat) : undefined)
		.filter((boost): boost is BoostItem => boost !== undefined && !(boost.stat === "mp" && k === 0 && boost.gain > env.rootMpGain))
	const variants: Variant[] = [none]
	// Retrait de mes entraves (Affranchissement, `freedOf`) : lu seulement si un de mes boosts les retire. Tour 0 : ses PM au plus le gain de la zone lue.
	const freed = env.catalog.freeing === true ? freedOf(state) : NOT_FREED
	for (let bits = 1; bits < 1 << ready.length; bits++) {
		const boosts = ready.filter((_, i) => (bits & (1 << i)) !== 0)
		if (new Set(boosts.map((boost) => boost.chip)).size !== boosts.length) continue
		const frees = freed !== NOT_FREED && boosts.some((boost) => boost.frees === true)
		const tpBoost = boosts.find((boost) => boost.stat === "tp")
		const tpGain = (tpBoost?.gain ?? 0) + (frees ? freed.tp : 0)
		const cost = boosts.reduce((sum, boost) => sum + boost.cost, 0)
		if ((tpBoost?.cost ?? 0) > state.tp || cost > state.tp + tpGain) continue
		const mpBoost = boosts.find((boost) => boost.stat === "mp")?.gain ?? 0
		const mpFreed = frees && (k !== 0 || mpBoost + freed.mp <= env.rootMpGain) ? freed.mp : 0
		const buffs = boosts.map((boost): Buff => ({ stat: boost.stat, value: boost.gain, turns: boost.turns }))
		variants.push({ boosts, cost, tpGain, tp: state.tp - cost + tpGain, mpGain: mpBoost + mpFreed, buffs: frees ? [...buffs, ...freed.buffs] : buffs })
	}
	aimedVariants(env, state, k, variants)
	// Saut prêt (fiche 144) : chaque variante sans boost de PM, le saut en plus (son coût, ses effets sur moi) ; il est lancé pendant le
	// déplacement, avant les boosts : ses PT se paient sur ceux du début du tour. Tour 0 : seulement si sa zone et son danger sont lus.
	const plain = variants.slice()
	for (const leap of env.catalog.leaps) {
		if (env.leapZone === undefined || state.cooldowns[env.catalog.chipIndex.get(leap.chip)!] !== 0 || leap.cost > state.tp ||
			(k === 0 && env.rootLeaps?.has(leap.chip) !== true)) continue
		for (const variant of plain) {
			const cost = variant.cost + leap.cost
			if (variant.mpGain !== 0 || variant.boosts.some((boost) => boost.chip === leap.chip) || cost > state.tp + variant.tpGain) continue
			variants.push({ ...variant, cost, tp: state.tp - cost + variant.tpGain, buffs: [...variant.buffs, ...leap.buffs], leap })
		}
	}
	return variants
}

/**
 * Boosts visés prêts (fiche 200, `BeamAimedBoost.ts`), ajoutés après les variantes `variants` (sans saut) et combinés à chacune, comme un boost de
 * leur caractéristique : prêt, payable, aucun effet de la même caractéristique actif (`bestReadyBoost`), un seul boost de PT et un seul de PM par
 * variante. PT visé (lancé après l'approche, avant les autres boosts, payable après le boost de PM de la variante : `paidBefore`) : une variante
 * seulement par gain construit de l'état (`aimedGains`, borne de coût comprise) PLUS GRAND QUE SON COÛT (fiche 202 : il agrandit le combo du tour),
 * lue aux seules cases de tir d'où ce gain est le meilleur lancer (`Variant.aim`) ; un gain au plus égal au coût n'agrandit jamais le combo du tour :
 * c'est une option du raffinement des groupes gardés (`BeamRefine.aimedSteps`). PM visé : lancé de ma case de départ, son gain y est lu
 * (`aimedCastFrom`) ; tour 0 : au plus le gain de la zone lue (`env.rootMpGain`). Aucun seuil : le score juge ce que valent ses PT ou PM contre son
 * coût.
 */
function aimedVariants(env: BeamEnv, state: SimState, k: number, variants: Variant[]): void {
	if (env.catalog.aimed.length === 0 || env.cellAt === undefined) return
	let plain: Variant[] | null = null
	let bases: Variant[] | null = null
	// PT visés d'abord (ordre du catalogue) : un PM visé se combine aussi avec eux.
	for (const aimed of env.catalog.aimed) {
		if (state.cooldowns[env.catalog.chipIndex.get(aimed.chip)!] !== 0 || aimed.cost > state.tp ||
			state.buffs.some((buff) => buff.stat === aimed.stat && buff.value > 0 && buff.turns > 0 && buff.item === undefined)) continue
		const turns = aimed.turns
		if (aimed.stat === "tp") {
			for (const gain of aimedGains(env, state, aimed)) {
				// Gains décroissants : au plus le coût, plus aucune variante (option du raffinement).
				if (gain <= aimed.cost) break
				const boost: BoostItem = { chip: aimed.chip, stat: "tp", gain, turns, cost: aimed.cost, aimed }
				for (const base of plain ??= variants.slice()) {
					if (base.tpGain !== 0 || base.boosts.some((other) => other.stat === "tp" || other.chip === aimed.chip)) continue
					const cost = base.cost + aimed.cost
					if (cost > state.tp + gain || paidBefore(base) + aimed.cost > state.tp) continue
					variants.push({
						boosts: [boost, ...base.boosts], cost, tpGain: gain, tp: state.tp - cost + gain, mpGain: base.mpGain,
						buffs: [{ stat: "tp", value: gain, turns }, ...base.buffs], aim: { boost: aimed, gain }
					})
				}
			}
			continue
		}
		const cast = aimedCastFrom(env, state, aimed, state.cell, state.cell.x, state.cell.y)
		if (cast === null || (k === 0 && cast.gain > env.rootMpGain)) continue
		const boost: BoostItem = { chip: aimed.chip, stat: "mp", gain: cast.gain, turns, cost: aimed.cost, aimed }
		for (const base of bases ??= variants.slice()) {
			if (base.mpGain !== 0 || base.boosts.some((other) => other.chip === aimed.chip)) continue
			const cost = base.cost + aimed.cost
			// Lancé le premier (avant le déplacement et le boost de PT de la variante, qu'il faut encore payer après lui).
			const tpBoost = base.boosts.find((other) => other.stat === "tp")
			if (aimed.cost + (tpBoost?.cost ?? 0) > state.tp || cost > state.tp + base.tpGain) continue
			variants.push({
				...base, boosts: [...base.boosts, boost], cost, tp: state.tp - cost + base.tpGain, mpGain: cast.gain,
				buffs: [...base.buffs, { stat: "mp", value: cast.gain, turns }]
			})
		}
	}
}

/**
 * PT payés avant le lancer d'un boost de PT de la variante (`TacticalExecution`) : son boost de PM (1re action) et son saut (pendant l'approche).
 * Un boost visé de PT n'est lancé que s'il en reste son coût (fiche 202).
 */
export function paidBefore(variant: Variant): number {
	let paid = variant.leap?.cost ?? 0
	for (const boost of variant.boosts) if (boost.stat === "mp") paid += boost.cost
	return paid
}

/**
 * Sous-ensembles non vides de puces de soin/bouclier prêtes, permis par le profil (soin rendu au lancer seulement si des PV manquent, et pour une
 * puce d'une fois par combat comme la Régénération, seulement à une blessure sérieuse : `SupportItem.once` ; vie max, `SupportItem.lasting`,
 * aussi à PV pleins : `life` ; soin sur la durée seul, à PV pleins seulement si un allié poireau est blessé : `team`), abordables avec `tp` PT. Antidote (`SupportItem.cleanses`, fiche 201) :
 * seulement quand un poison posé au tour réel est encore sur moi (`PendingPoison.posed`, perte sûre de la fiche 196 : ce qu'il évite), à tout
 * niveau de PV ; sans lui, il n'est pas proposé (comme avant la fiche), même contre le poison qu'un plan ennemi poserait à une phase simulée.
 * Soutien visé (`SupportItem.aim`, Perfusion) : seulement si une case visée convient depuis `from`, la case de lancer (`aimedCareCell`, lue en
 * dernier) ; sans `from`, jamais.
 */
/**
 * Réduction d'effets sur moi (`SupportItem.purges`, Libération) proposable : un poison posé au tour réel est sur moi (ce qu'elle évite en partie) et
 * elle ne retire rien d'autre que le modèle ne compte pas : ni boost positif (sauf d'agilité, qui ne règle que la chance de critique : celui du
 * Saut, presque toujours là, y perd 40 points, environ 1 % de mes dégâts), ni bouclier, ni soin sur la durée sur moi. Mes entraves (boosts
 * négatifs) peuvent rester : elle les réduit aussi, à mon avantage, sans crédit.
 */
export function purgeAllowed(state: SimState): boolean {
	return state.poison?.some((entry) => entry.posed === true) === true && !state.buffs.some((buff) => buff.value > 0 && buff.stat !== "agility") &&
		state.shields.length === 0 && !(state.healing?.some((tick) => tick > 0) ?? false)
}

/** Soin sur la durée seul (ni vie max, ni vie max ôtée) : il ne vaut que si quelqu'un est blessé. */
const onlyTicks = (support: SupportItem): boolean => support.vitality === 0 && support.nova === 0

export function supportSubsets(env: BeamEnv, state: SimState, tp: number, from?: Cell): SupportItem[][] {
	const allowed = env.supportAllowed(state)
	const ready = env.catalog.supports.filter((support) =>
		state.cooldowns[env.catalog.chipIndex.get(support.chip)!] === 0 && support.cost <= tp &&
		(support.purges !== undefined ? purgeAllowed(state) && (allowed.life ?? allowed.heal)
			: support.cleanses ? state.poison?.some((entry) => entry.posed === true) === true && (allowed.life ?? allowed.heal)
			: support.lasting ? (onlyTicks(support) ? allowed.heal || allowed.team === true : allowed.life ?? allowed.heal)
			: !support.heals || (allowed.heal && (support.once !== true || seriouslyHurt(maxLifeOf(env, state) - state.life, maxLifeOf(env, state))))) && (!support.shields || allowed.shield) &&
		(support.aim === undefined || (from !== undefined && aimedCareCell(env, state, support.chip, support.aim, from) !== null)))
	const subsets: SupportItem[][] = []
	for (let bits = 1; bits < 1 << ready.length; bits++) {
		const subset = ready.filter((_, i) => (bits & (1 << i)) !== 0)
		if (subset.reduce((sum, support) => sum + support.cost, 0) <= tp) subsets.push(subset)
	}
	return subsets
}

/**
 * Variantes de boost du tour `k` préparées pour `expandTurn` : une résolution par (variante, cible vivante de `alive`), pas par case
 * (table à lire et facteurs, `CombatBook.resolveBoost`, boucliers de la cible par `shieldOf`), et crédit d'un boost de force sans tir
 * (`idleBoostCredit`), au tour 1 seulement (les tours simulés valent les boosts pour de vrai).
 */
export function prepareVariants(
	env: BeamEnv, state: SimState, k: number, variants: readonly Variant[], alive: readonly SimEnemy[],
	startNearest: { enemy: SimEnemy; distance: number }, mask: number, shieldOf: (enemy: SimEnemy) => Shield
): PreparedVariant[] {
	const { catalog } = env
	const book = catalog.book
	// Mes PV du tour : dégâts selon mes PV (`BookItem.life`), lus par la table seulement si un item en a.
	const stats = { strength: catalog.base.strength, magic: catalog.base.magic, life: state.life }
	const preparedBase = variants.map((variant, variantIdx) => {
		let agility = catalog.base.agility
		const boosts: Boost[] = []
		for (const buff of [...state.buffs, ...variant.buffs]) {
			if (buff.stat === "strength" || buff.stat === "magic") boosts.push({ stat: buff.stat, value: buff.value, turns: Math.max(1, buff.turns) })
			else if (buff.stat === "agility") agility += buff.value
		}
		// Critiques dans la table (avant les boucliers de la cible, moteur `EffectDamage`) : une table par chance de critique. Sagesse : soin que
		// mes tirs rendent à leur cible (b_laser, fiche 142), lue par la table seulement si un item en a.
		const wisdom = wisdomOf(env, state, variant)
		const own: Stats = { ...stats, critical: criticalChanceOf(agility), wisdom }
		return {
			variant, variantIdx, boosts, stats: own, wisdom,
			resolved: alive.map((enemy) => book.resolveBoost(own, boosts, 0, shieldOf(enemy)))
		}
	})
	const prepared: PreparedVariant[] = preparedBase.map((entry) => ({ ...entry, idle: 0 }))
	const nearestIdx = alive.indexOf(startNearest.enemy)
	const idleOf = (index: number): number => {
		const pv = prepared[index]!
		const boost = pv.variant.boosts.find((candidate) => candidate.stat === "strength")
		if (k !== 0 || boost === undefined) return 0
		return idleBoostCredit(env, state.mp, startNearest.distance, startNearest.enemy, boost, prepared[0]!, pv, nearestIdx, mask, state.held)
	}
	prepared.forEach((entry, index) => { entry.idle = idleOf(index) })
	return prepared
}

/**
 * Part du gain d'un boost de force posé sans tir (fiche 167) : mon premier tir tombe à mon t-ième tour suivant avec la chance mesurée
 * `FIRST_SHOT_CHANCE` (ligne du contact du modèle `contact`, la dernière au-delà). Le boost de durée `turns` (le tour du lancer compte pour 1)
 * couvre mes tours 1 à `turns` − 1 dès le premier tir : Σ P(1er tir ≤ t). Posé maintenant, il manque le premier tir qui tombe pendant sa
 * recharge après son expiration (tours `turns` à `cooldown` − 1, recharge de base ; une puce une fois par combat ne revient pas) : un tour de
 * gain par tel premier tir, retranché. Négative quand ce risque l'emporte ; 0 sans contact (personne n'avance).
 */
export function idleShotShare(contact: number, turns: number, cooldown: number): number {
	if (!Number.isFinite(contact)) return 0
	const chances = FIRST_SHOT_CHANCE[Math.min(Math.max(1, contact), FIRST_SHOT_CHANCE.length) - 1]!
	const back = cooldown < 0 ? Number.POSITIVE_INFINITY : cooldown
	let share = 0
	let reached = 0
	for (let t = 1; t < turns || (t < back && t <= chances.length); t++) {
		const chance = chances[t - 1] ?? 0
		reached += chance
		share += t < turns ? reached : -chance
	}
	return share
}

/**
 * Crédit d'un boost de force posé sans tir. Un boost compte pour de vrai quand le tour suivant est simulé ; sinon (niveau 2
 * non ouvert) un plan « boost seul » vaudrait le plan vide. Contact du modèle : l'ennemi avance de ses pas des tours simulés (`stepsOf`, ses
 * PM sans modèle) et moi de mes PM, le premier tir est possible au tour `ŝ` = max(1, ⌈(distance − mes PM − portée max) / (mes PM + ses
 * pas)⌉) (1 si l'écart est nul ; jamais si personne n'avance). Crédit = `idleShotShare` (premier tir réel mesuré après ce contact, tours
 * couverts moins premier tir pendant la recharge) × gain de dégâts du meilleur tour de tir avec ce boost (au meilleur éloignement, tous mes
 * PT, plafonné aux PV de la cible).
 */
function idleBoostCredit(
	env: BeamEnv, mp: number, distance: number, target: SimEnemy, boost: BoostItem,
	plain: { resolved: ReadonlyArray<{ table: CombatTable; netFactor: number }> },
	boosted: { resolved: ReadonlyArray<{ table: CombatTable; netFactor: number }> },
	enemyIdx: number, mask: number, held: number
): number {
	const book = env.catalog.book
	const gap = distance - mp - book.maxDistance
	const speed = mp + (env.stepsOf === undefined ? target.enemy.mp : env.stepsOf(target.enemy))
	const contact = gap <= 0 ? 1 : speed > 0 ? Math.ceil(gap / speed) : Number.POSITIVE_INFINITY
	const share = idleShotShare(contact, boost.turns, boost.chip.cooldown)
	if (share === 0) return 0
	let gain = 0
	for (let d = 1; d <= book.maxDistance; d++) {
		const query = { distance: d, los: true, shape: SHAPE.LINE, tp: env.catalog.base.tp, mask, held }
		const a = plain.resolved[enemyIdx]!
		const b = boosted.resolved[enemyIdx]!
		env.budget.tick(1)
		gain = Math.max(gain, b.table.read(query).total * b.netFactor - a.table.read(query).total * a.netFactor)
	}
	return share * Math.min(gain, target.life)
}
