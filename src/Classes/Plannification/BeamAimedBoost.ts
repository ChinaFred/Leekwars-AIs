// @version:5.8
// file version: 1
import { type AreaOffset, areaOffsets, countsEntity, launchAllowed } from "../Context/ItemReach.js"
import { featuresOf, infoOf, isTpBoostType, ownCellTargets } from "../Context/ShotPlan.js"
import type { Catalog } from "./BookCatalog.js"
import type { PreparedVariant, SimState } from "./BeamTypes.js"

/**
 * Boost visé (fiches 200 et 202, livré le 11 décembre 2026) : puce dont chaque effet est un gain de PT ou de PM bruts multiplié par les cibles et
 * posé sur le lanceur (Convoitise, Précipitation), lancée sur une case de sa portée. Moteur (`Attack.applyOnCell`, `filterTarget`, `EffectRawBuffTP`,
 * `EffectRawBuffMP`, relus le 12 décembre) : gain = round(valeur × entités vivantes de la zone de la case visée que les cibles de l'effet retiennent,
 * camp lu par le moteur), le lanceur jamais compté, ajouté dès le lancer pour la durée de l'effet (le tour du lancer compte). La zone ne demande que
 * portée, motif et vue de la case visée (`Map.canUseAttack`). Entités lues : les ennemis vivants de l'état à leur case simulée, les poireaux alliés
 * à leur case du tour réel et mes bulbes ; un coffre, un ennemi hors du plafond de cibles et le critique (× 1,3) ne comptent pas (minorant). Le PT
 * visé est lancé de la case de tir (après l'approche, comme les autres boosts) : un gain plus grand que son coût agrandit le combo du tour, il forme
 * une variante lue aux seules cases d'où ce gain est le meilleur lancer (`aimedLists`) ; un gain au plus égal à son coût est une option du
 * raffinement des groupes gardés (`BeamRefine.aimedSteps`). Le PM visé est lancé de ma case de départ (1re action) : variante, gain fixe de l'état.
 *
 * BORNE DE COÛT, pas une règle tactique : un PT visé n'est construit que si les PT qu'il rend sur la durée de son effet dépassent son coût (gain ×
 * durée > coût, `AimedBoost.minGain`). Convoitise (1 PT par cible, 2 tours, 2 PT) : à partir de 2 cibles. À une cible elle rend 2 PT pour 2 (un PT
 * de moins au tour du lancer, un de plus au suivant) : ce lancer vaut quelque chose quand le PT du tour serait perdu et que celui du tour suivant
 * fait un tir de plus, mais il n'est pas construit (ce qu'on y perd, mesuré au rejeu : `docs/strategies.md`, « Boosts »). Le test des paires
 * (`AimedBoost.pairs`) vient d'abord : sans deux entités comptées qu'une même zone peut couvrir, aucune case visée n'est cherchée dans l'état. PM
 * visé : ses PM ne se comparent pas à son coût en PT, aucune borne.
 */

/** Puce de boost visé (`aimedBoostOf`) : ce que le livre lit d'elle, une fois par puce. */
export interface AimedBoost {
	readonly chip: Chip
	readonly stat: "tp" | "mp"
	/**
	 * Valeur moyenne par cible, cibles (`targets`, -1 : illisibles) et sortes d'entités comptées (`SORT_*`, lues de `countsEntity` une fois) de chaque
	 * effet.
	 */
	readonly lines: ReadonlyArray<{ readonly per: number; readonly mask: number; readonly sorts: number }>
	/** Sortes d'entités qu'au moins un effet compte (`SORT_*`) : une entité d'une autre sorte n'est jamais lue. */
	readonly sorts: number
	/** Plus longue durée des effets, en tours (le tour du lancer compte), au moins 1. */
	readonly turns: number
	readonly cost: number
	/** Zone (centre exclu ; vide : case seule) et son rayon (plus grand écart au centre, en cases). */
	readonly offsets: readonly AreaOffset[]
	readonly radius: number
	readonly info: { readonly minRange: number; readonly maxRange: number; readonly launchType: number | undefined; readonly needsLos: boolean }
	/** Plus petit gain construit (borne de coût) : PT, le premier dont gain × durée > coût ; PM : 1. */
	readonly minGain: number
	/**
	 * Écarts (dx × 256 + dy) entre deux cases d'une même zone, centre compris : deux entités peuvent être dans la zone d'une même case visée si et
	 * seulement si leur écart en est un. Null quand une seule entité peut donner `minGain` (aucun test des paires).
	 */
	readonly pairs: ReadonlySet<number> | null
}

const aimedCache = new WeakMap<Chip, AimedBoost | null>()

/** Sortes d'entités (bits) : poireau ennemi, invocation ennemie, poireau allié, invocation alliée (mes bulbes compris). */
const SORT_ENEMY = 1
const SORT_ENEMY_SUMMON = 2
const SORT_ALLY = 4
const SORT_ALLY_SUMMON = 8

/**
 * Boost visé de la puce, ou null : chaque effet est un gain de PT ou de PM bruts multiplié par les cibles et posé sur le lanceur (`ownCellTargets`
 * = 0), d'une seule caractéristique ; zone à masque ou case seule (laser, premier en ligne, zones « alliés » et « ennemis » : null, non lues).
 * Lu une fois par puce (les puces du jeu sont des objets fixes).
 */
export function aimedBoostOf(chip: Chip): AimedBoost | null {
	let found = aimedCache.get(chip)
	if (found === undefined) aimedCache.set(chip, found = readAimed(chip))
	return found
}

function readAimed(chip: Chip): AimedBoost | null {
	const features = featuresOf(chip)
	const info = infoOf(chip)
	const area = info.area ?? 1
	const offsets = areaOffsets(area)
	if (features.length === 0 || (area !== 1 && offsets.length === 0)) return null
	let stat: "tp" | "mp" | null = null
	let longest = 0
	const lines: Array<{ per: number; mask: number; sorts: number }> = []
	let sorts = 0
	for (const feature of features) {
		if (ownCellTargets(feature) !== 0) return null
		const kind = isTpBoostType(feature.type) ? "tp" : "mp"
		if (stat !== null && stat !== kind) return null
		stat = kind
		longest = Math.max(longest, Number.isFinite(feature.turns) ? feature.turns : 0)
		const mask = Number.isInteger(feature.targets) ? feature.targets : -1
		const counted = (countsEntity(mask, false, false) ? SORT_ENEMY : 0) | (countsEntity(mask, false, true) ? SORT_ENEMY_SUMMON : 0) |
			(countsEntity(mask, true, false) ? SORT_ALLY : 0) | (countsEntity(mask, true, true) ? SORT_ALLY_SUMMON : 0)
		lines.push({ per: (feature.minValue + feature.maxValue) / 2, mask, sorts: counted })
		sorts |= counted
	}
	if (stat === null) return null
	const turns = Math.max(1, longest)
	const cost = info.cost
	const minGain = stat === "tp" ? Math.floor(cost / turns) + 1 : 1
	// Gain d'une seule entité, de la sorte la plus comptée : s'il atteint `minGain`, toute entité comptée peut suffire (pas de test des paires).
	let one = 0
	for (const sort of [SORT_ENEMY, SORT_ENEMY_SUMMON, SORT_ALLY, SORT_ALLY_SUMMON]) {
		let value = 0
		for (const line of lines) if ((line.sorts & sort) !== 0) value += line.per
		one = Math.max(one, value)
	}
	let radius = 0
	for (const [dx, dy] of offsets) radius = Math.max(radius, Math.abs(dx) + Math.abs(dy))
	let pairs: Set<number> | null = null
	if (Math.round(one) < minGain) {
		pairs = new Set()
		const zone: readonly AreaOffset[] = [[0, 0], ...offsets]
		for (const [ax, ay] of zone) for (const [bx, by] of zone) pairs.add((ax - bx) * 256 + ay - by)
	}
	return {
		chip, stat, lines, sorts, turns, cost, offsets, radius, minGain, pairs,
		info: {
			minRange: Number.isFinite(info.minRange) ? info.minRange : 0, maxRange: Number.isFinite(info.maxRange) ? info.maxRange : 0,
			launchType: info.launchType, needsLos: info.needsLos !== false
		}
	}
}

/** Ce que la visée lit du jeu : la case de coordonnées (x, y) (null hors carte), la vue, les poireaux alliés (fiche 141). */
export interface AimedWorld {
	cellAt?(x: number, y: number): Cell | null
	lineOfSight(from: Cell, to: Cell): boolean
	readonly allies?: ReadonlyArray<{ readonly entity: Entity; readonly cell: Cell }>
}

/** Case visée utile d'un boost visé : coordonnées et gain (arrondi comme le moteur, au moins `AimedBoost.minGain`). */
export interface AimTarget { readonly x: number; readonly y: number; readonly gain: number }

/**
 * Cases visées d'un boost dans un état, gain décroissant, et coordonnées des entités comptées (x0, y0, x1…) : `reach`. `casts` : meilleur lancer
 * déjà lu depuis une case (`aimedCastFrom`, clé x × 4096 + y) ; l'étape retenue d'un groupe, son soin et son invocation partent de la même.
 */
interface AimTargets {
	readonly targets: readonly AimTarget[]; readonly xy: readonly number[]
	readonly casts: Map<number, { readonly gain: number; readonly cell: Cell } | null>
}

const NO_TARGETS: readonly AimTarget[] = []

const memo = new WeakMap<AimedWorld, WeakMap<SimState, Map<AimedBoost, AimTargets>>>()

/** Deux des entités de coordonnées `xy` (x0, y0, x1…) ont-elles un écart de `pairs` (une même zone peut les couvrir) ? */
function paired(xy: readonly number[], pairs: ReadonlySet<number>): boolean {
	for (let i = 0; i < xy.length; i += 2) {
		for (let j = i + 2; j < xy.length; j += 2) if (pairs.has((xy[i]! - xy[j]!) * 256 + xy[i + 1]! - xy[j + 1]!)) return true
	}
	return false
}

/**
 * Cases visées utiles du boost `aimed` dans l'état `state` (mémoïsées par monde et état) : toute case dont la zone contient des entités comptées
 * qui donnent au moins `minGain`, son gain Σ valeur × entités comptées, arrondi ; gain décroissant, à gain égal dans l'ordre de découverte (cases
 * des entités d'abord). Test des paires d'abord (`AimedBoost.pairs`) : sans paire, aucune case n'est cherchée.
 */
function targetsOf(world: AimedWorld, state: SimState, aimed: AimedBoost): AimTargets {
	let byState = memo.get(world)
	if (byState === undefined) memo.set(world, byState = new WeakMap())
	let byBoost = byState.get(state)
	if (byBoost === undefined) byState.set(state, byBoost = new Map())
	let found = byBoost.get(aimed)
	if (found !== undefined) return found
	// Entités qu'au moins une feature compte (`AimedBoost.sorts`) : coordonnées et sorte, lues une fois.
	const counted = aimed.sorts
	const xy: number[] = []
	const sorts: number[] = []
	for (const enemy of state.enemies) {
		const sort = enemy.enemy.summoned === true ? SORT_ENEMY_SUMMON : SORT_ENEMY
		if (enemy.life > 0 && (counted & sort) !== 0) { xy.push(enemy.cell.x, enemy.cell.y); sorts.push(sort) }
	}
	if ((counted & (SORT_ALLY | SORT_ALLY_SUMMON)) !== 0) {
		for (const ally of world.allies ?? []) {
			const sort = ally.entity.summoned === true ? SORT_ALLY_SUMMON : SORT_ALLY
			if ((counted & sort) !== 0) { xy.push(ally.cell.x, ally.cell.y); sorts.push(sort) }
		}
		if ((counted & SORT_ALLY_SUMMON) !== 0) for (const bulb of state.bulbs) { xy.push(bulb.cell.x, bulb.cell.y); sorts.push(SORT_ALLY_SUMMON) }
	}
	const targets = aimed.pairs !== null && !paired(xy, aimed.pairs) ? NO_TARGETS : targetsFrom(aimed, xy, sorts)
	byBoost.set(aimed, found = { targets, xy, casts: new Map() })
	return found
}

/**
 * Cases visées utiles du boost `aimed` pour des entités de coordonnées `xy` (x0, y0, x1…) et de sortes `sorts` (`SORT_*`) : toute case dont la zone
 * en contient une, son gain Σ valeur × entités comptées par chaque feature, arrondi, gardé à partir de `minGain` ; gain décroissant, à gain égal
 * dans l'ordre de découverte.
 */
function targetsFrom(aimed: AimedBoost, xy: readonly number[], sorts: readonly number[]): AimTarget[] {
	const offsets = aimed.offsets
	const inZone = new Set<number>([0, ...offsets.map(([dx, dy]) => dx * 256 + dy)])
	const seen = new Set<number>()
	const targets: AimTarget[] = []
	for (let i = 0; i < xy.length; i += 2) {
		for (let o = -1; o < offsets.length; o++) {
			const x = xy[i]! - (o < 0 ? 0 : offsets[o]![0])
			const y = xy[i + 1]! - (o < 0 ? 0 : offsets[o]![1])
			const key = x * 4096 + y
			if (seen.has(key)) continue
			seen.add(key)
			let value = 0
			for (const line of aimed.lines) {
				let count = 0
				for (let j = 0; j < xy.length; j += 2) {
					if ((line.sorts & sorts[j / 2]!) !== 0 && inZone.has((xy[j]! - x) * 256 + xy[j + 1]! - y)) count++
				}
				value += line.per * count
			}
			const gain = Math.round(value)
			if (gain >= aimed.minGain) targets.push({ x, y, gain })
		}
	}
	targets.sort((a, b) => b.gain - a.gain)
	return targets
}

/**
 * Plus grand gain construit du boost visé `aimed` sur les ennemis `enemies` à leur case, sans allié (borne de coût et test des paires compris) :
 * plafond de PT de mon livre (`catalogFor`) ; 0 sans.
 */
export function aimedPeak(aimed: AimedBoost, enemies: readonly Entity[]): number {
	const xy: number[] = []
	const sorts: number[] = []
	for (const enemy of enemies) {
		const sort = enemy.summoned === true ? SORT_ENEMY_SUMMON : SORT_ENEMY
		if (enemy.life > 0 && (aimed.sorts & sort) !== 0) { xy.push(enemy.cell.x, enemy.cell.y); sorts.push(sort) }
	}
	if (aimed.pairs !== null && !paired(xy, aimed.pairs)) return 0
	return targetsFrom(aimed, xy, sorts)[0]?.gain ?? 0
}

/** Gains distincts que le boost visé peut donner dans l'état (décroissants, au moins `minGain`) ; vide : aucun. */
export function aimedGains(world: AimedWorld, state: SimState, aimed: AimedBoost): number[] {
	const gains: number[] = []
	for (const target of targetsOf(world, state, aimed).targets) if (gains[gains.length - 1] !== target.gain) gains.push(target.gain)
	return gains
}

/**
 * Boosts visés de PT qui peuvent donner une option au raffinement des groupes de l'état (`BeamRefine.aimedSteps`) : prêts (recharge 0, payables),
 * aucun effet de PT actif (comme `BeamVariants.bestReadyBoost`), et un gain construit au plus égal à leur coût quelque part dans l'état
 * (`aimedGains`). Null sans : le raffinement n'en lit rien de plus.
 */
export function aimedOptionsOf(world: AimedWorld & { readonly catalog: Catalog }, state: SimState): readonly AimedBoost[] | null {
	const catalog = world.catalog
	if (catalog.aimed.length === 0 || world.cellAt === undefined ||
		state.buffs.some((buff) => buff.stat === "tp" && buff.value > 0 && buff.turns > 0 && buff.item === undefined)) return null
	let options: AimedBoost[] | null = null
	for (const aimed of catalog.aimed) {
		if (aimed.stat !== "tp" || state.cooldowns[catalog.chipIndex.get(aimed.chip)!] !== 0 || aimed.cost > state.tp) continue
		const targets = targetsOf(world, state, aimed).targets
		if (targets.length > 0 && targets[targets.length - 1]!.gain <= aimed.cost) (options ??= []).push(aimed)
	}
	return options
}

/** Cases lues (coordonnées → case visable, null : hors carte ou obstacle), par monde. */
const cells = new WeakMap<AimedWorld, Map<number, Cell | null>>()

/**
 * Meilleur lancer construit du boost visé `aimed` depuis `from` (coordonnées `fx`, `fy`) dans l'état `state` : la case visée de plus grand gain
 * que portée, motif (`launchAllowed`) et vue (`lineOfSight`, si la puce l'exige) permettent, case visable (sur la carte, non obstacle) ; null sans,
 * ou sans `cellAt`. À gain égal, la première trouvée. Aucune case n'est lue au-delà de la portée plus le rayon de la zone de toute entité comptée.
 * Lu une fois par (état, boost, case de départ).
 */
export function aimedCastFrom(
	world: AimedWorld, state: SimState, aimed: AimedBoost, from: Cell, fx: number, fy: number
): { readonly gain: number; readonly cell: Cell } | null {
	if (world.cellAt === undefined) return null
	const found = targetsOf(world, state, aimed)
	if (found.targets.length === 0) return null
	const at = fx * 4096 + fy
	let cast = found.casts.get(at)
	if (cast === undefined) found.casts.set(at, cast = castFrom(world, found, aimed, from, fx, fy))
	return cast
}

/** `aimedCastFrom` sans mémoire. */
function castFrom(
	world: AimedWorld, found: AimTargets, aimed: AimedBoost, from: Cell, fx: number, fy: number
): { readonly gain: number; readonly cell: Cell } | null {
	const { targets, xy } = found
	const reach = aimed.info.maxRange + aimed.radius
	let near = false
	for (let i = 0; i < xy.length && !near; i += 2) near = Math.abs(xy[i]! - fx) + Math.abs(xy[i + 1]! - fy) <= reach
	if (!near) return null
	let byKey = cells.get(world)
	if (byKey === undefined) cells.set(world, byKey = new Map())
	for (const target of targets) {
		const dx = target.x - fx
		const dy = target.y - fy
		if (!launchAllowed(aimed.info, dx, dy)) continue
		const key = target.x * 4096 + target.y
		let cell = byKey.get(key)
		if (cell === undefined) {
			const read = world.cellAt!(target.x, target.y)
			byKey.set(key, cell = read === null || read.obstacle ? null : read)
		}
		if (cell === null) continue
		if (aimed.info.needsLos && (dx !== 0 || dy !== 0) && !world.lineOfSight(from, cell)) continue
		return { gain: target.gain, cell }
	}
	return null
}

/**
 * Plus grand gain d'un boost visé de PM prêt (recharge 0, payable, aucun effet de PM actif, comme `BeamVariants.aimedVariants`) lancé de ma case
 * de l'état : zone du tour 0 à PM + gain (`BookPlanner`). 0 sans.
 */
export function aimedMpGainOf(catalog: Catalog, state: SimState, world: AimedWorld): number {
	let best = 0
	for (const aimed of catalog.aimed) {
		if (aimed.stat !== "mp" || state.cooldowns[catalog.chipIndex.get(aimed.chip)!] !== 0 || aimed.cost > state.tp ||
			state.buffs.some((buff) => buff.stat === "mp" && buff.value > 0 && buff.turns > 0 && buff.item === undefined)) continue
		best = Math.max(best, aimedCastFrom(world, state, aimed, state.cell, state.cell.x, state.cell.y)?.gain ?? 0)
	}
	return best
}

/**
 * Variantes d'une liste (`list`) à lire depuis une case (fiche 200) : sans boost visé de PT (`Variant.aim`) toujours ; avec, seulement celles dont
 * le gain est celui que la case donne (`gainOf`, par boost). Listes découpées une fois par liste ; null si aucune variante n'est visée.
 */
export function aimedLists(list: readonly PreparedVariant[]): ((gainOf: (aimed: AimedBoost) => number) => readonly PreparedVariant[]) | null {
	if (!list.some((pv) => pv.variant.aim !== undefined)) return null
	const base = list.filter((pv) => pv.variant.aim === undefined)
	const boosts = [...new Set(list.flatMap((pv) => pv.variant.aim === undefined ? [] : [pv.variant.aim.boost]))]
	// Un seul boost visé (le cas courant) : liste complète par gain, sans allocation par case.
	if (boosts.length === 1) {
		const byGain = new Map<number, PreparedVariant[]>()
		for (const pv of list) {
			const aim = pv.variant.aim
			if (aim === undefined || byGain.has(aim.gain)) continue
			byGain.set(aim.gain, list.filter((other) => other.variant.aim === undefined || other.variant.aim.gain === aim.gain))
		}
		const only = boosts[0]!
		return (gainOf) => byGain.get(gainOf(only)) ?? base
	}
	return (gainOf) => {
		const gains = new Map(boosts.map((boost) => [boost, gainOf(boost)]))
		return list.filter((pv) => pv.variant.aim === undefined || gains.get(pv.variant.aim.boost) === pv.variant.aim.gain)
	}
}
