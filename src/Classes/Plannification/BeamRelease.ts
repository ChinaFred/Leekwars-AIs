// @version:5.8
// file version: 3
import { reachesTarget } from "../Context/ItemReach.js"
import { featuresOf, infoOf } from "../Context/ShotPlan.js"
import { DEBUFF_ID, MODIFIER_IRREDUCTIBLE, TOTAL_DEBUFF_ID, type EffectStat, statEffectOf } from "../Context/StatEffects.js"
import { CRITICAL_FACTOR, type Shield } from "./BookDamage.js"
import type { Catalog } from "./BookCatalog.js"
import type { ShieldReading } from "./BookEnemyModel.js"
import type { TurnOutcome } from "./BookObjective.js"
import type { PreparedVariant, ShackleMark, SimEnemy, SimState, TurnStep } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"

/**
 * Réduction d'effets lancée sur un ennemi (fiche 152 : libération) : un candidat du faisceau au tour joué, noté par le score. Moteur
 * (`EffectDebuff`, `Entity.reduceEffects`) : valeur entière (v1 + jet × v2) × critique 1,3 ; chaque effet de la cible qui n'est pas
 * irréductible (modificateur 16 ; `TOTAL_DEBUFF` : tous) garde round(valeur × (1 − valeur posée / 100)) pour le reste de sa durée.
 * Le candidat lit ses tirs du tour sur les boucliers réduits (`BookEnemyModel.shieldAt`), les tours simulés aussi tant que les effets lus
 * durent (`SimEnemy.released`) ; ses boosts réduits baissent sa part du danger (entraves, `BeamShackle.phaseEnemiesOf`) ; le poison qu'elle
 * lui retire est payé au prix de mes dégâts (`stepOf`). Tout est lu sur l'item : aucun nom de puce.
 */

/** Une de mes puces dont une feature `DEBUFF` ou `TOTAL_DEBUFF` atteint un ennemi, zone d'une case (une zone plus large toucherait mon camp). */
export interface ReleaseItem {
	readonly chip: Chip
	readonly cost: number
	/** Valeur posée sans critique et en critique, en fraction (moteur : entière, au plus 1). */
	readonly plain: number
	readonly critical: number
	/** `TOTAL_DEBUFF` : réduit aussi les effets irréductibles. */
	readonly total: boolean
	/** Elle atteint aussi une invocation ennemie. */
	readonly summons: boolean
}

/** Réduction posée sur un ennemi : fraction espérée (critique de mon agilité comprise) ; `total` : effets irréductibles compris. */
export interface Released { readonly reduction: number; readonly total: boolean }

/** Ce qu'une réduction trouve sur un ennemi au tour réel : ses boucliers positifs, ses boosts de force, magie, PT et PM, les poisons sur lui. */
export interface Releasable {
	/** Boucliers positifs réductibles (`open`) ou irréductibles (`locked`). */
	readonly shields: { readonly open: boolean; readonly locked: boolean }
	/** Boosts : valeur, phases adverses qu'ils couvrent encore (les siens perdent un tour au début de son tour), irréductible. */
	readonly boosts: ReadonlyArray<{ readonly stat: EffectStat; readonly value: number; readonly turns: number; readonly locked: boolean }>
	readonly poisons: ReadonlyArray<{ readonly value: number; readonly turns: number; readonly locked: boolean }>
}

/** Mes réductions d'effets et ce qu'elles trouvent sur chaque ennemi (`BeamEnv.release`) ; absent sans une telle puce. */
export interface ReleaseFacts { readonly items: readonly ReleaseItem[]; readonly enemies: ReadonlyMap<number, Releasable> }

/**
 * Réduction lancée par une variante (`Variant.release`) : l'item, sa cible, la réduction posée, ses boucliers avant et après au tour joué,
 * mon poison retiré (dégâts à venir perdus, `lost`), ses ticks à venir après elle (`poisoned`) et ses boosts réduits, en entraves (`marks`).
 */
export interface ReleaseCast {
	readonly item: ReleaseItem; readonly enemyId: number; readonly released: Released; readonly before: Shield; readonly after: Shield
	readonly lost: number; readonly poisoned?: readonly number[]; readonly marks?: readonly ShackleMark[]
}

const items = new WeakMap<Catalog, readonly ReleaseItem[]>()

/** Réductions d'effets de mes puces (`ReleaseItem`), mémoïsées par catalogue. */
export function releaseItemsOf(catalog: Catalog): readonly ReleaseItem[] {
	let found = items.get(catalog)
	if (found !== undefined) return found
	const list: ReleaseItem[] = []
	for (const chip of catalog.chips) {
		const info = infoOf(chip)
		if ((info.area ?? 1) !== 1 || !(info.cost > 0) || catalog.book.items.some((item) => item.ref === chip)) continue
		for (const feature of featuresOf(chip)) {
			if ((feature.type !== DEBUFF_ID && feature.type !== TOTAL_DEBUFF_ID) || !reachesTarget(feature, false)) continue
			const mean = (feature.minValue + feature.maxValue) / 2
			if (!(mean > 0)) continue
			list.push({
				chip, cost: info.cost, plain: Math.min(1, Math.floor(mean) / 100), critical: Math.min(1, Math.floor(mean * CRITICAL_FACTOR) / 100),
				total: feature.type === TOTAL_DEBUFF_ID, summons: reachesTarget(feature, true)
			})
			break
		}
	}
	items.set(catalog, list)
	return list
}

/** Stats d'un ennemi que son danger relit sous entrave (`BookEnemyModel.weakenedDangerOf`). */
const DANGER_STATS = new Set<EffectStat>(["strength", "magic", "tp", "mp"])

/** Ce qu'une réduction trouve sur `enemy` : ses effets lus au tour réel (`effects`) et ses boucliers lus (`reading`). */
export function releasableOf(enemy: Entity, effects: readonly Effect[], reading: ShieldReading): Releasable {
	const boosts: Array<Releasable["boosts"][number]> = []
	const poisons: Array<Releasable["poisons"][number]> = []
	for (const effect of effects) {
		if (!(effect.value > 0) || !(effect.turns > 0 || effect.turns === -1)) continue
		const locked = ((Number.isInteger(effect.modifiers) ? effect.modifiers : 0) & MODIFIER_IRREDUCTIBLE) !== 0
		if (effect.type === Effect.POISON) { if (effect.turns > 0) poisons.push({ value: effect.value, turns: effect.turns, locked }); continue }
		const line = statEffectOf(effect.type)
		if (line === null || line.sign < 0 || !DANGER_STATS.has(line.stat)) continue
		const caster = typeof effect.caster === "object" && effect.caster !== null ? effect.caster.id : effect.caster
		const turns = effect.turns < 0 ? Number.POSITIVE_INFINITY : caster === enemy.id ? effect.turns - 1 : effect.turns
		if (turns > 0) boosts.push({ stat: line.stat, value: effect.value, turns, locked })
	}
	let open = false
	let locked = false
	for (const effect of reading.effects) {
		if (!(effect.relative > 0 || effect.absolute > 0)) continue
		if (effect.irreducible === true) locked = true
		else open = true
	}
	return { shields: { open, locked }, boosts, poisons }
}

/** Faits de la réduction pour le faisceau ; undefined sans réduction d'effets ou sans ennemi qui porte de quoi réduire. */
export function releaseFactsOf(list: readonly ReleaseItem[], enemies: ReadonlyMap<number, Releasable>): ReleaseFacts | undefined {
	if (list.length === 0) return undefined
	for (const releasable of enemies.values()) if (list.some((item) => reduces(releasable, item.total))) return { items: list, enemies }
	return undefined
}

/** La réduction (`total` ou non) retire-t-elle à l'ennemi un bouclier ou un boost ? Sans eux, elle ne ferait que retirer mon poison. */
function reduces(releasable: Releasable, total: boolean): boolean {
	return releasable.shields.open || (total && releasable.shields.locked) || releasable.boosts.some((boost) => total || !boost.locked)
}

const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/** Prix dans mon score du poison qu'une réduction retire (`ReleaseCast.lost`) : celui de mes dégâts. */
export function releaseCost(env: BeamEnv, lost: number): number {
	return lost > 0 ? env.objective.score({ ...NOTHING, damage: lost }) - env.objective.score(NOTHING) : 0
}

/**
 * Variantes « réduction d'effets sur E » du tour joué (fiche 152), à la suite des variantes de boost (`start` : indice de la première) : garde
 * de budget, une par ennemi vivant à portée (sa portée plus mes PM) qui porte un bouclier ou un boost réductible, sans boost, avec la meilleure
 * réduction prête et payable (la plus forte, puis la moins chère). Sa table est celle de la variante sans boost (`base`), relue sur les
 * boucliers réduits de E ; les autres cibles gardent la leur. Rien aux tours simulés.
 */
export function releaseVariants(
	env: BeamEnv, state: SimState, k: number, alive: readonly SimEnemy[], base: PreparedVariant, shieldOf: (enemy: SimEnemy) => Shield, start: number
): PreparedVariant[] {
	const facts = env.release
	if (facts === undefined || k !== 0) return []
	const { catalog } = env
	const chance = base.stats.critical ?? 0
	const variants: PreparedVariant[] = []
	alive.forEach((enemy, e) => {
		const releasable = facts.enemies.get(enemy.enemy.id)
		if (releasable === undefined) return
		const distance = Math.abs(enemy.cell.x - state.cell.x) + Math.abs(enemy.cell.y - state.cell.y)
		let best: ReleaseItem | null = null
		let reduction = 0
		for (const item of facts.items) {
			if (item.cost > state.tp || state.cooldowns[catalog.chipIndex.get(item.chip)!] !== 0 || !reduces(releasable, item.total) ||
				distance > infoOf(item.chip).maxRange + state.mp || (enemy.enemy.summoned === true && !item.summons)) continue
			const value = Math.min(1, (1 - chance) * item.plain + chance * item.critical)
			if (best === null || value > reduction || (value === reduction && item.cost < best.cost)) { best = item; reduction = value }
		}
		if (best === null) return
		env.budget.tick(1)
		const released: Released = { reduction, total: best.total }
		const before = shieldOf(enemy)
		const after = shieldOf({ ...enemy, released })
		// Poison sur lui : chaque tick à venir perd la part réductible de la réduction ; perdu : ce qu'il ne lui retire plus de ses PV.
		let poisoned = enemy.poisoned
		let lost = 0
		if (poisoned !== undefined && releasable.poisons.length > 0) {
			const ticks = poisoned.map((tick, i) => {
				let open = 0
				for (const poison of releasable.poisons) if ((best!.total || !poison.locked) && poison.turns > i) open += poison.value
				return Math.max(0, tick - reduction * open)
			})
			const sum = (list: readonly number[]): number => list.reduce((total, tick) => total + tick, 0)
			lost = Math.min(enemy.life, sum(poisoned)) - Math.min(enemy.life, sum(ticks))
			poisoned = ticks
		}
		const marks: ShackleMark[] = []
		for (const boost of releasable.boosts) {
			if (best.total || !boost.locked) marks.push({ item: -1, stat: boost.stat, value: boost.value * reduction, turns: boost.turns, stacks: true })
		}
		const release: ReleaseCast = {
			item: best, enemyId: enemy.enemy.id, released, before, after, lost, ...(poisoned === undefined ? {} : { poisoned }),
			...(marks.length === 0 ? {} : { marks })
		}
		variants.push({
			variant: { boosts: [], cost: best.cost, tpGain: 0, buffs: [], tp: state.tp - best.cost, mpGain: 0, release },
			variantIdx: start + variants.length, boosts: base.boosts, stats: base.stats, wisdom: base.wisdom, idle: 0,
			resolved: base.resolved.map((entry, i) => i === e ? catalog.book.resolveBoost(base.stats, base.boosts, 0, after) : entry)
		})
	})
	return variants
}

/**
 * Groupe de diversité d'une étape du tour joué (`selectTop`, `leadersOf`) : toutes les réductions d'effets n'en forment qu'un, une seule de
 * leurs variantes prend une place par le meilleur de groupe (les autres, par leur score) ; sans cela, chacune (ennemi, combo) en prenait une et
 * chassait un meilleur enchaînement (combat 55265605 tour 9). Les autres étapes gardent leur groupe.
 */
export function releaseGroupOf(step: TurnStep): string {
	return step.plan.variant.release === undefined ? step.group : RELEASE_GROUP
}

/** Nom du groupe de diversité commun aux réductions d'effets (`releaseGroupOf`) : aucun groupe d'actions ne commence par `~`. */
export const RELEASE_GROUP = "~release"

/** Boucliers lus réduits par `released` quand la lecture n'est pas modélisée (`BeamEnv.shieldAt` absent) : tout l'effet est réductible. */
export function releasedShield(shield: Shield, released: Released | undefined): Shield {
	if (released === undefined) return shield
	const keep = 1 - released.reduction
	return { ...shield, relative: shield.relative * keep, absolute: shield.absolute * keep }
}
