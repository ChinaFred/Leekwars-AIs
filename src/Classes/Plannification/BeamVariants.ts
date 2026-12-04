// @version:5.8
// file version: 13
import { type AidReach, type BoostItem, type Buff, type Catalog, type SupportItem, reservedForSummons } from "./BookCatalog.js"
import { type CareBase, type CareStats, NO_CARE } from "../Context/ItemCare.js"
import { type Boost, type Shield, type Stats, criticalChanceOf } from "./BookDamage.js"
import { type CombatTable, SHAPE } from "./CombatBook.js"
import { allyBoostValue } from "./AllySupport.js"
import { aidServed } from "../Context/AidShare.js"
import { type GuardDanger, type GuardFacts, guardCredit, guardDangerOf } from "./AllyGuard.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import {
	type AllyAid, type AllyTarget, type BeamEnv, IDLE_BOOST_SHOT_WEIGHT, type PreparedVariant, type SimEnemy, type SimState, type Variant
} from "./BeamTypes.js"
import { wisdomOf } from "./BeamFacts.js"

/**
 * Ce que le tour peut lancer en plus du tir : variantes de boost (`boostVariants`) préparées pour la lecture de la table
 * (`prepareVariants`, crédit d'un boost sans tir `idleBoostCredit`), soins et boucliers sur moi (`supportSubsets`), soutiens d'allié
 * (`allyAidsOf`) et valeur d'une protection d'allié (`guardValueOf`, fiche 146).
 */

/** Rien pour cet allié (un bulbe et une puce non réservée aux invocations). */
const NO_AID: AidReach = { heal: 0, care: NO_CARE, boosts: [], guard: NO_CARE, relaunch: { stacks: false, locked: false } }

/**
 * Soutiens d'allié qu'un tour du faisceau sait noter (fiche 130 ; tours simulés, fiche 318 : `BeamAllyAids.ts`, cibles lues à l'état), dans l'ordre
 * des options du tour : puce de soin pur × allié blessé, puis puce de boost × allié de valeur positive (`allyBoostValue`, lanceur `caster`, à la part
 * servie de ses aides : `AidShare.aidServed`, fiche 153 ; au tour `AllyTarget.turn`, rien sur une caractéristique que mes boosts de l'enchaînement
 * lui donnent encore), puis, avec `guard` (fiche 146), puce de protection × allié (poireau ou bulbe) de valeur positive (`guard`, `guardValueOf`) ; soin, boosts et protection : ce que la puce lui
 * apporte selon sa sorte, poireau ou bulbe (`Catalog.aids`, effets qui l'atteignent seuls, fiche 141) ; mon bulbe : boosts réservés aux
 * invocations seuls ; le bulbe d'un autre (`AllyTarget.guardOnly`) : protections seules. `ready` : puce prête ; `permitted` : soutien gardé
 * (zone de soutien de la marche : soins et boosts, `guard` absent). Légalité depuis la case : `canCastFrom`, à l'appelant.
 */
export function allyAidsOf(
	catalog: Catalog, allies: readonly AllyTarget[], caster: { readonly bulb: boolean }, ready: (chip: Chip) => boolean,
	permitted: (ally: AllyTarget, kind: AllyAid["kind"]) => boolean, guard?: (chip: Chip, reach: AidReach, ally: AllyTarget) => number
): AllyAid[] {
	const aids: AllyAid[] = []
	// Un bulbe ne reçoit que les boosts réservés aux invocations (`reservedForSummons`), jamais un soin ; celui d'un autre, rien de cela.
	const reachOf = (aid: Catalog["aids"][number], ally: AllyTarget) =>
		!isAllySummon(ally.entity) ? aid.leek : ally.guardOnly !== true && reservedForSummons(aid) ? aid.summon : NO_AID
	for (const aid of catalog.aids) {
		if (!ready(aid.chip)) continue
		for (const ally of allies) {
			const { heal, care } = reachOf(aid, ally)
			if (heal > 0 && ally.missing > 0 && permitted(ally, "heal")) aids.push({ chip: aid.chip, cost: aid.cost, ally, kind: "heal", heal, care, boost: 0 })
		}
	}
	for (const aid of catalog.aids) {
		if (!ready(aid.chip)) continue
		for (const ally of allies) {
			const boosts = reachOf(aid, ally).boosts
			if (boosts.length === 0 || !permitted(ally, "boost")) continue
			const value = allyBoostValue(ally.entity, boosts, caster, aidServed(ally.entity.id), ally.turn ?? 0, ally.boosted?.map((boost) => boost.stat))
			if (value > 0) aids.push({ chip: aid.chip, cost: aid.cost, ally, kind: "boost", heal: 0, care: NO_CARE, boost: value })
		}
	}
	if (guard === undefined) return aids
	for (const aid of catalog.aids) {
		if (!ready(aid.chip)) continue
		for (const ally of allies) {
			const reach = isAllySummon(ally.entity) ? aid.summon : aid.leek
			if (reach.guard === NO_CARE || ally.guard === undefined || !permitted(ally, "protect")) continue
			const value = guard(aid.chip, reach, ally)
			if (value > 0) aids.push({ chip: aid.chip, cost: aid.cost, ally, kind: "protect", heal: 0, care: reach.guard, boost: 0, guard: { value, ...reach.relaunch } })
		}
	}
	return aids
}

/**
 * Valeurs des protections d'allié par recherche (`guardValueOf`) : danger d'une case d'allié par ennemis de l'état (un tableau par état) et
 * (tour, case), valeur par faits lus de l'allié (un objet par état, fiche 318) et (puce, statistiques).
 */
const guards = new WeakMap<BeamEnv, {
	readonly dangers: WeakMap<readonly SimEnemy[], Map<number, GuardDanger>>; readonly values: WeakMap<GuardFacts, Map<string, number>>
}>()

/**
 * Valeur d'une protection `care` de la puce `chip` (règles de relance `relaunch`) sur l'allié `ally`, lancée par moi au tour `k` du faisceau (fiche
 * 146, `AllyGuard.guardCredit` ; tours simulés : fiche 318, `ally` lu à l'état), aux statistiques `stats` du tour (résistance et sagesse boostées,
 * critique). Danger de sa case : les parts de la phase qui suit le tour `k` à sa case connue la plus proche (`BeamEnv.partsAt`, ennemis `enemies`
 * de l'état ; tour joué : la carte du tour réel) et leur fraction apprise (`BeamEnv.lossRateAt`), lus une fois par (état, tour, case) ; valeur
 * mémoïsée par (faits de l'allié, puce, statistiques). 0 sans faits lus sur l'allié.
 */
export function guardValueOf(
	env: BeamEnv, enemies: readonly SimEnemy[], chip: Chip, care: CareBase, relaunch: { readonly stacks: boolean; readonly locked: boolean },
	ally: AllyTarget, stats: CareStats, k = 0
): number {
	const facts = ally.guard
	if (facts === undefined) return 0
	let memo = guards.get(env)
	if (memo === undefined) guards.set(env, memo = { dangers: new WeakMap(), values: new WeakMap() })
	let values = memo.values.get(facts)
	if (values === undefined) memo.values.set(facts, values = new Map())
	const key = `${chip.id}:${stats.resistance}:${stats.wisdom}:${stats.agility}`
	let value = values.get(key)
	if (value === undefined) {
		let dangers = memo.dangers.get(enemies)
		if (dangers === undefined) memo.dangers.set(enemies, dangers = new Map())
		const at = k * 4096 + ally.cell.id
		let danger = dangers.get(at)
		if (danger === undefined) {
			env.budget.tick(1)
			dangers.set(at, danger = guardDangerOf(env.partsAt?.(ally.cell, k, enemies) ?? [], env.lossRateAt?.(ally.cell, k, enemies, [])))
		}
		value = guardCredit({ chip, care, ...relaunch }, facts, danger, stats, env.objective, isAllySummon(env.me))
		values.set(key, value)
	}
	return value * (ally.guardFactor ?? 1)
}

/** Variante sans boost : statistiques du tour réel d'une protection notée avant le choix des boosts (`allyAidsOf`, `careStatsOf`). */
export const NO_BOOST: Variant = { boosts: [], cost: 0, tpGain: 0, buffs: [], tp: 0, mpGain: 0 }

/**
 * Le meilleur boost PRÊT d'une statistique (puce prête, abordable, aucun effet de la même statistique actif), ou undefined.
 * Aucun seuil de PV : à PV bas, le danger exposé et le classement des tours mortels jugent la variante. Le bonus d'une arme simulé
 * (`Buff.item`) ne compte pas comme effet actif : le moteur le cumule avec celui d'une puce.
 */
export function bestReadyBoost(env: Pick<BeamEnv, "me" | "catalog">, state: SimState, stat: Buff["stat"]): BoostItem | undefined {
	if (state.buffs.some((buff) => buff.stat === stat && buff.value > 0 && buff.turns > 0 && buff.item === undefined)) return undefined
	let best: BoostItem | undefined
	for (const boost of env.catalog.boosts) {
		if (boost.stat !== stat || state.cooldowns[env.catalog.chipIndex.get(boost.chip)!] !== 0 || boost.cost > state.tp) continue
		if (best === undefined || boost.gain > best.gain || (boost.gain === best.gain && boost.cost < best.cost)) best = boost
	}
	return best
}

/**
 * Le meilleur boost de résistance (Solidification) ou de sagesse (Connaissance) PRÊT, ou undefined. Il ne sert qu'à amplifier un
 * bouclier (résistance) ou un soin (sagesse) lancé APRÈS lui : proposé seulement si une puce de ce type est prête, permise par le
 * profil et abordable avec les PT restants une fois le boost payé ; le soin exige des PV manquants. Pas de seuil de PV minimal.
 * Aucun effet du même type déjà actif.
 */
function bestSupportBoost(env: BeamEnv, state: SimState, stat: "resistance" | "wisdom"): BoostItem | undefined {
	if (state.buffs.some((buff) => buff.stat === stat && buff.value > 0 && buff.turns > 0)) return undefined
	const allowed = env.supportAllowed(state)
	const wanted = stat === "resistance" ? allowed.shield : allowed.heal && state.life < env.me.maxLife
	if (!wanted) return undefined
	let best: BoostItem | undefined
	for (const boost of env.catalog.boosts) {
		if (boost.stat !== stat || state.cooldowns[env.catalog.chipIndex.get(boost.chip)!] !== 0 || boost.cost >= state.tp) continue
		if (best === undefined || boost.gain > best.gain || (boost.gain === best.gain && boost.cost < best.cost)) best = boost
	}
	if (best === undefined) return undefined
	const paired = env.catalog.supports.some((support) =>
		state.cooldowns[env.catalog.chipIndex.get(support.chip)!] === 0 && support.cost <= state.tp - best!.cost &&
		(stat === "resistance" ? support.shields && support.absolute > 0 : support.heals))
	return paired ? best : undefined
}

/**
 * Variantes de boost du tour : aucune, ou un sous-ensemble du meilleur boost PRÊT par statistique (PT, force, agilité, PM),
 * sans empiler un effet déjà actif, à tout niveau de PV (le score juge). Le boost de PT est lancé
 * d'abord (ses PT servent aux autres), celui de PM avant tout déplacement. Au tour 0 le boost de PM exige la zone et le danger
 * à PM + gain (`env.rootMpGain`) ; aux tours simulés la zone est calculée à PM + gain. Saut prêt (fiche 144) : chaque variante sans boost de
 * PM, aussi avec lui (`Variant.leap`).
 */
export function boostVariants(env: BeamEnv, state: SimState, k: number): Variant[] {
	const none: Variant = { boosts: [], cost: 0, tpGain: 0, buffs: [], tp: state.tp, mpGain: 0 }
	const ready = (["tp", "strength", "agility", "mp"] as const).map((stat) => bestReadyBoost(env, state, stat))
		.filter((boost): boost is BoostItem => boost !== undefined && !(boost.stat === "mp" && k === 0 && boost.gain > env.rootMpGain))
	for (const stat of ["resistance", "wisdom"] as const) {
		const boost = bestSupportBoost(env, state, stat)
		if (boost !== undefined) ready.push(boost)
	}
	const variants: Variant[] = [none]
	for (let bits = 1; bits < 1 << ready.length; bits++) {
		const boosts = ready.filter((_, i) => (bits & (1 << i)) !== 0)
		if (new Set(boosts.map((boost) => boost.chip)).size !== boosts.length) continue
		const tpBoost = boosts.find((boost) => boost.stat === "tp")
		const tpGain = tpBoost?.gain ?? 0
		const cost = boosts.reduce((sum, boost) => sum + boost.cost, 0)
		if ((tpBoost?.cost ?? 0) > state.tp || cost > state.tp + tpGain) continue
		variants.push({
			boosts, cost, tpGain, tp: state.tp - cost + tpGain, mpGain: boosts.find((boost) => boost.stat === "mp")?.gain ?? 0,
			buffs: boosts.map((boost) => ({ stat: boost.stat, value: boost.gain, turns: boost.turns }))
		})
	}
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
 * Sous-ensembles non vides de puces de soin/bouclier prêtes, permis par le profil (soin rendu au lancer seulement si des PV manquent ; soin sur la
 * durée et vie max, `SupportItem.lasting`, aussi à PV pleins : `life`), abordables avec `tp` PT.
 */
export function supportSubsets(env: BeamEnv, state: SimState, tp: number): SupportItem[][] {
	const allowed = env.supportAllowed(state)
	const ready = env.catalog.supports.filter((support) =>
		state.cooldowns[env.catalog.chipIndex.get(support.chip)!] === 0 && support.cost <= tp &&
		(support.lasting ? allowed.life ?? allowed.heal : !support.heals || allowed.heal) && (!support.shields || allowed.shield))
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
			if (buff.stat === "strength") boosts.push({ stat: "strength", value: buff.value, turns: Math.max(1, buff.turns) })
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
		return idleBoostCredit(env, state.mp, startNearest.distance, startNearest.enemy, boost.turns, prepared[0]!, pv, nearestIdx, mask, state.held)
	}
	prepared.forEach((entry, index) => { entry.idle = idleOf(index) })
	return prepared
}

/**
 * Crédit d'un boost de force posé sans tir. Un boost compte pour de vrai quand le tour suivant est simulé ; sinon (niveau 2
 * non ouvert) un plan « boost seul » vaudrait le plan vide. Contact estimé : l'ennemi avance de ses pas des tours simulés (`stepsOf`, ses
 * PM sans modèle) et moi de mes PM, le premier tir est possible au tour `s` = max(1, ⌈(distance − mes PM − portée max) / (mes PM + ses
 * pas)⌉) (1 si l'écart est nul ; jamais si personne n'avance) ; le boost de durée `d`
 * (le tour du lancer compte pour 1) couvre `d − s` tours de tir. Crédit = `IDLE_BOOST_SHOT_WEIGHT` × `d − s` × gain de dégâts
 * du meilleur tour de tir avec ce boost (au meilleur éloignement, tous mes PT, plafonné aux PV de la cible). 0 si `d − s` ≤ 0.
 */
function idleBoostCredit(
	env: BeamEnv, mp: number, distance: number, target: SimEnemy, duration: number,
	plain: { resolved: ReadonlyArray<{ table: CombatTable; netFactor: number }> },
	boosted: { resolved: ReadonlyArray<{ table: CombatTable; netFactor: number }> },
	enemyIdx: number, mask: number, held: number
): number {
	const book = env.catalog.book
	const gap = distance - mp - book.maxDistance
	const speed = mp + (env.stepsOf === undefined ? target.enemy.mp : env.stepsOf(target.enemy))
	const contact = gap <= 0 ? 1 : speed > 0 ? Math.ceil(gap / speed) : Number.POSITIVE_INFINITY
	const covered = duration - contact
	if (covered <= 0) return 0
	let gain = 0
	for (let d = 1; d <= book.maxDistance; d++) {
		const query = { distance: d, los: true, shape: SHAPE.LINE, tp: env.catalog.base.tp, mask, held }
		const a = plain.resolved[enemyIdx]!
		const b = boosted.resolved[enemyIdx]!
		env.budget.tick(1)
		gain = Math.max(gain, b.table.read(query).total * b.netFactor - a.table.read(query).total * a.netFactor)
	}
	return IDLE_BOOST_SHOT_WEIGHT * covered * Math.min(gain, target.life)
}
