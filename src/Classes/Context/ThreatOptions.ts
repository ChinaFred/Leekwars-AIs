// @version:5.8
// file version: 11
import { cutOperations, logSearchCut } from "../../Toolbox/Logger.js"
import { isLaser } from "./LaserLine.js"
import { LAUNCH_TYPE } from "./LaunchPattern.js"
import { type MoveCast, computeLeapCells, leapOf, pullOf } from "./Movement.js"
import { computeReachableCells, MOVE_NEIGHBOR_OFFSETS, ReachableCell, ReachableCells } from "./ReachableCells.js"
import {
	areaFactor, AreaOffset, areaOffsets, countsEntity, infoOf, multipliedTargets, multipliesTargets, selfBoostOf, ShotCandidate, ShotItem,
	sortByRatio, TARGET_CASTER, threatCandidate
} from "./ShotPlan.js"
import { GeometricShotCells } from "./GeometricShotCells.js"
import {
	Caster, EnemyOptions, FreedOption, MAX_MASK_CHIPS, PrepareCuts, PreparedChip, PreparedEnemy, PreparedSplash, PreparedVariant,
	PreparedWeapon, SplashLevel
} from "./ThreatPrepared.js"
import {
	BodyRef, CountedEntity, MAX_THREAT_WEAPONS, PreparedStore, Shooter, ShotCellsProvider, ThreatBody, ThreatEnemy, threatBoostsBound, WEAPON_SWAP_TP
} from "./ThreatTypes.js"

/** Carte de danger : options d'un tireur (boosts, armes, zones, nombre de cibles) et corps qu'il peut tuer ou qui partent (fiche 216). */

/**
 * Candidat aux dégâts × `factor` (niveau d'éclaboussure) ; sa vulnérabilité et son poison aussi (moteur : `aoe` multiplie la valeur de
 * chaque effet).
 */
export function scaled(candidate: ShotCandidate, factor: number): ShotCandidate {
	const steps = candidate.steps?.map((step) => ({ ...step, value: step.value * factor }))
	const { poison, poisonOnce, later, laterOnce, amounts } = candidate
	return {
		...candidate, damage: candidate.damage * factor, ratio: candidate.ratio * factor, ...(steps === undefined ? {} : { steps }),
		...(amounts === undefined ? {} : { amounts: amounts.map((amount) => amount * factor) }),
		...(poison === undefined ? {} : { poison: poison * factor }), ...(poisonOnce === undefined ? {} : { poisonOnce: poisonOnce * factor }),
		...(later === undefined ? {} : { later: later.map((tick) => tick * factor) }),
		...(laterOnce === undefined ? {} : { laterOnce: laterOnce.map((tick) => tick * factor) })
	}
}

/** Configuration complétée des niveaux d'éclaboussure de ses armes et puces de zone (après les directs, `MAX_MASK_CHIPS` puces en tout). */
function withSplash(variant: PreparedVariant, splash: readonly PreparedSplash[]): PreparedVariant {
	const levelsOf = new Map<number, readonly SplashLevel[]>(splash.map((entry) => [entry.item, entry.levels]))
	const weapons = [...variant.weapons]
	for (const weapon of variant.weapons) {
		for (const level of levelsOf.get(weapon.index) ?? []) {
			weapons.push({ candidate: scaled(weapon.candidate, level.factor), swapTp: weapon.swapTp, index: level.index })
		}
	}
	const chips = [...variant.chips]
	for (const chip of variant.chips) {
		for (const level of levelsOf.get(chip.index) ?? []) chips.push({ candidate: scaled(chip.candidate, level.factor), index: level.index })
	}
	return { ...variant, weapons, chips: chips.slice(0, MAX_MASK_CHIPS) }
}

/** Une configuration de boosts : PT payés, force, PT et PM gagnés. */
interface BoostConfig { cost: number; gain: number; tpGain: number; mpGain: number }

/** Configurations de force, de PT et de PM : aucun boost, puis combinaisons de puces de boost (≤ `threatBoostsBound()`), non dominées. */
function boostVariants(enemy: ThreatEnemy, tp: number, cuts: PrepareCuts): BoostConfig[] {
	const bound = threatBoostsBound()
	const boosts: BoostConfig[] = []
	const candidates: BoostConfig[] = []
	for (const chip of enemy.boosts ?? []) {
		const cost = infoOf(chip).cost
		if (!Number.isInteger(cost) || cost <= 0) {
			continue
		}
		// Sur lui-même, effets qui l'atteignent et facteur du lancer qui l'atteint (`selfBoostOf`, fiche 141).
		const { strength: gain, tp: tpGain, mp } = selfBoostOf(chip, enemy.science ?? 0, enemy.summoned === true)
		// Moteur (`EffectBuffMP`, `EffectRawBuffMP`) : PM gagnés arrondis au plus proche, effet par effet.
		const mpGain = Math.round(mp)
		if (gain > 0 || tpGain > 0 || mpGain > 0) {
			candidates.push({ cost, gain, tpGain, mpGain })
		}
	}
	// Les gains nets positifs retenus peuvent financer une puce auparavant inaccessible.
	// Repartir du début conserve la priorité de l'ordre fourni dès qu'une puce devient lançable.
	let maxTp = tp
	while (boosts.length < bound) {
		const index = candidates.findIndex((boost) => boost.cost <= maxTp && boost.cost - boost.tpGain < maxTp)
		if (index < 0) break
		const boost = candidates.splice(index, 1)[0]!
		boosts.push(boost)
		maxTp += Math.max(0, boost.tpGain - boost.cost)
	}
	// Plafond atteint avec des puces encore lançables : elles sont ignorées (valeur = retenues + restantes).
	if (boosts.length >= bound) {
		const left = candidates.filter((boost) => boost.cost <= maxTp && boost.cost - boost.tpGain < maxTp).length
		if (left > 0) cuts.boosts = Math.max(cuts.boosts, boosts.length + left)
	}
	const empty: BoostConfig = { cost: 0, gain: 0, tpGain: 0, mpGain: 0 }
	const all: BoostConfig[] = [empty]
	const states: Array<BoostConfig | null> = [empty]
	for (let mask = 1; mask < (1 << boosts.length); mask++) {
		let state: BoostConfig | null = null
		for (let i = 0; i < boosts.length; i++) {
			if ((mask & (1 << i)) !== 0) {
				const previous = states[mask ^ (1 << i)]
				const boost = boosts[i]!
				if (previous && boost.cost <= tp - previous.cost + previous.tpGain) {
					state = {
						cost: previous.cost + boost.cost, gain: previous.gain + boost.gain, tpGain: previous.tpGain + boost.tpGain,
						mpGain: previous.mpGain + boost.mpGain
					}
					break
				}
			}
		}
		states.push(state)
		if (state !== null && state.cost - state.tpGain < tp) {
			all.push(state)
		}
	}
	// Une configuration qui coûte plus de PT pour moins de force, de PT et de PM qu'une autre est inutile.
	return all.filter((variant, index) => !all.some((rival, other) =>
		other !== index && rival.gain >= variant.gain && rival.tpGain >= variant.tpGain && rival.mpGain >= variant.mpGain &&
		rival.cost <= variant.cost &&
		(rival.gain > variant.gain || rival.tpGain > variant.tpGain || rival.mpGain > variant.mpGain || rival.cost < variant.cost || other < index)))
}

/**
 * `summoned` : la cible de la carte est un bulbe (cibles des features, `threatCandidate`). `counts` : nombre de cibles de chaque item
 * multiplié (`targetCount`) ; absent : 1.
 */
function prepareVariant(
	enemy: ThreatEnemy, { cost, gain, tpGain, mpGain }: BoostConfig, tp: number, indexOf: (item: ShotItem) => number, cuts: PrepareCuts,
	summoned: boolean, counts: ReadonlyMap<ShotItem, number>
): PreparedVariant | null {
	const tpLeft = Math.floor(tp - cost + tpGain)
	const strength = enemy.strength + gain
	const magic = enemy.magic ?? 0
	const power = enemy.power ?? 0
	const life = enemy.life ?? 0
	const wisdom = enemy.wisdom ?? 0
	const counted = counts.size > 0
	const candidateOf = (item: ShotItem, isChip: boolean): ShotCandidate | null =>
		threatCandidate(item, isChip, strength, summoned, magic, power, life, counted ? counts.get(item) ?? 1 : 1, wisdom)
	const found: PreparedWeapon[] = []
	if (enemy.weapon !== null) {
		const candidate = candidateOf(enemy.weapon, false)
		if (candidate !== null && candidate.cost <= tpLeft) {
			found.push({ candidate, swapTp: 0, index: 0 })
		}
	}
	let dropped = 0
	for (const other of enemy.otherWeapons ?? []) {
		if (other === enemy.weapon || (enemy.weapon !== null && other.id === enemy.weapon.id)) {
			continue
		}
		const candidate = candidateOf(other, false)
		if (candidate !== null && candidate.cost + WEAPON_SWAP_TP <= tpLeft &&
			!found.some((entry) => entry.candidate.item.id === other.id)) {
			if (found.length >= MAX_THREAT_WEAPONS) {
				dropped++
				continue
			}
			found.push({ candidate, swapTp: WEAPON_SWAP_TP, index: 0 })
		}
	}
	if (dropped > 0) cuts.weapons = Math.max(cuts.weapons, found.length + dropped)
	const weapons = found.map((entry) => ({ ...entry, index: indexOf(entry.candidate.item) }))
	const chips: ShotCandidate[] = []
	for (const chip of enemy.chips) {
		const candidate = candidateOf(chip, true)
		if (candidate !== null && candidate.cost <= tpLeft) {
			chips.push(candidate)
		}
	}
	if (weapons.length === 0 && chips.length === 0) {
		return null
	}
	return {
		boostTp: cost,
		strengthGain: gain,
		tpGain,
		mpGain,
		killTp: 0,
		tpLeft,
		weapons,
		chips: sortByRatio(chips).slice(0, MAX_MASK_CHIPS).map((candidate) => ({ candidate, index: indexOf(candidate.item) }))
	}
}

/** Une ligne rouge par borne effectivement atteinte, une fois les ennemis préparés (jamais dans la boucle de variantes). */
export function logPrepareCuts(origin: string, cuts: PrepareCuts): void {
	if (cuts.weapons > 0) logSearchCut(origin, `threat weapons bound (${cuts.weapons} > ${MAX_THREAT_WEAPONS})`, `${cutOperations()} repli=armes en trop ignorées`)
	if (cuts.boosts > 0) logSearchCut(origin, `threat boosts bound (${cuts.boosts} > ${threatBoostsBound()})`, `${cutOperations()} repli=puces en trop ignorées`)
}

/** Cases de la carte (fiche 144) : sa case de départ et la distance de Manhattan maximale d'une de ses cases (`ReachableCells.reach`). */
export interface NearArea { readonly x: number; readonly y: number; readonly reach: number }

/** Nombres de cibles d'une option (`targetCount`) : par item multiplié, leur clé, et les entités comptées (corps tués d'abord, `bodyOption`). */
interface TargetCounts {
	readonly counts: ReadonlyMap<ShotItem, number>
	readonly key: string
	readonly others: readonly CountedEntity[]
}

export const NO_COUNTS: TargetCounts = { counts: new Map(), key: "", others: [] }

/** Une entité comptée est-elle alliée du tireur : même camp lu (fiche 213 : en battle royale, d'un autre poireau, jamais), sinon deux camps. */
function alliedWith(caster: Caster, entity: CountedEntity): boolean {
	return caster.side !== undefined && entity.side !== undefined ? entity.side === caster.side : entity.enemy
}

/** Décalages de la zone d'effet, centre compris, par clé `(dx + 64) * 128 + dy + 64`, par type de zone (`areaOffsets`). */
const areaKeys = new Map<number, ReadonlySet<number>>()
export const offsetKey = (dx: number, dy: number): number => (dx + 64) * 128 + dy + 64

export function areaKeysOf(area: number, offsets: readonly AreaOffset[]): ReadonlySet<number> {
	let keys = areaKeys.get(area)
	if (keys === undefined) {
		keys = new Set([offsetKey(0, 0), ...offsets.map(([dx, dy]) => offsetKey(dx, dy))])
		areaKeys.set(area, keys)
	}
	return keys
}

/** Zones sans case autour de la case visée qui ne touchent qu'une entité : case seule (1), premier en ligne (13), absente. */
const SINGLE_TARGET_AREAS: ReadonlySet<number | undefined> = new Set([undefined, 1, 13])

/**
 * Nombre de cibles d'un lancer de `item` qui atteint l'entité de (x, y) (`MULTIPLIED_BY_TARGETS`, moteur `Attack.applyOnCell` : entités
 * vivantes de la zone que les cibles de la feature retiennent, elle comprise ; `EffectDamage` multiplie ses dégâts par ce nombre).
 * Majorant, la plus grande valeur sur les cases visées T dont la zone contient (x, y) et que le tireur peut viser d'une case de sa zone
 * (distance de T à son départ ≤ PM + portée max) : 1, plus les entités de `others` (hors `skip` et le tireur) dans la zone de T que ses
 * cibles retiennent (alliées du tireur, `alliedWith` : `TARGET_ALLIES` ; les autres : `TARGET_ENEMIES` ; invocation ou non), plus le tireur si ses
 * cibles le comptent (alliés et lanceur) et qu'une case de sa zone peut être dans celle de T (distance ≤ PM + rayon de la zone). Laser : les
 * entités de la ligne ou de la colonne de (x, y) à moins de (portée max − portée min), le tireur si la portée min est 0. Zones « ennemis »
 * et « alliés » (14, 15) ou inconnues : toutes les entités retenues. Case seule, premier en ligne : 1. Majorant aussi parce que les autres
 * entités sont lues à leur case actuelle et qu'un effet non remplaçable déjà posé (que le moteur saute) n'est pas lu. Plusieurs features
 * multipliées : la plus grande. `targets` illisible : toute entité compte. 1 sans feature multipliée qui atteint l'entité.
 */
export function targetCount(
	item: ShotItem, summoned: boolean, x: number, y: number, caster: Caster, others: readonly CountedEntity[], skip: number
): number {
	const masks = multipliedTargets(item, summoned)
	if (masks.length === 0) return 1
	const info = infoOf(item)
	const offsets = areaOffsets(info.area)
	const laser = isLaser(info)
	if (!laser && offsets.length === 0 && SINGLE_TARGET_AREAS.has(info.area)) return 1
	const keys = offsets.length > 0 ? areaKeysOf(info.area!, offsets) : null
	const radius = offsets.length > 0 ? Math.abs(offsets[offsets.length - 1]![0]) + Math.abs(offsets[offsets.length - 1]![1]) : 0
	const maxRange = Number.isFinite(info.maxRange) ? info.maxRange : 0
	const span = maxRange - Math.max(0, info.minRange)
	let best = 1
	for (const mask of masks) {
		const keeps = (enemy: boolean, kind: boolean): boolean => countsEntity(mask, enemy, kind)
		const self = keeps(true, caster.summoned) && (mask < 0 || (mask & TARGET_CASTER) !== 0)
		const kept = others.filter((entity) => entity.id !== skip && entity.id !== caster.id && keeps(alliedWith(caster, entity), entity.summoned))
		let count = 0
		if (laser) {
			let row = 0
			let column = 0
			for (const entity of kept) {
				if (entity.y === y && Math.abs(entity.x - x) <= span) row++
				if (entity.x === x && Math.abs(entity.y - y) <= span) column++
			}
			count = Math.max(row, column) + (self && info.minRange <= 0 ? 1 : 0)
		} else if (keys === null) {
			count = kept.length + (self ? 1 : 0)
		} else {
			for (const [ox, oy] of [[0, 0] as AreaOffset, ...offsets]) {
				const tx = x - ox
				const ty = y - oy
				const away = Math.abs(tx - caster.x) + Math.abs(ty - caster.y)
				if (away > caster.mp + maxRange) continue
				let inside = self && away <= caster.mp + radius ? 1 : 0
				for (const entity of kept) if (keys.has(offsetKey(entity.x - tx, entity.y - ty))) inside++
				count = Math.max(count, inside)
			}
		}
		best = Math.max(best, 1 + count)
	}
	return best
}

/** Cases de tir d'une zone et leurs coordonnées (`PreparedEnemy.shotCells`, `sx`, `sy`), dans l'ordre de ses entrées ; `keep` : filtre. */
function shotsOf(
	zone: ReachableCells, keep: ((entry: ReachableCell) => boolean) | null = null
): { shotCells: Cell[]; sx: number[]; sy: number[] } {
	const shotCells: Cell[] = []
	const sx: number[] = []
	const sy: number[] = []
	for (const entry of zone.entries()) {
		if (keep !== null && !keep(entry)) continue
		shotCells.push(entry.cell)
		sx.push(entry.x)
		sy.push(entry.y)
	}
	return { shotCells, sx, sy }
}

/**
 * Options d'un ennemi (`PreparedEnemy`), une par gain de PM de ses configurations, par gain croissant : sans puce de PM, ses cases de tir
 * sont `enemy.reachable` ; avec un gain g, sa zone à PM + g, parcourue depuis sa case en ignorant l'entité de la carte (`ownerId`) et ses
 * corps partis, comme `reachable`. Ses corps partis (`enemy.departed`, fiche 212) sont retirés de chaque option (`removed`, vue redemandée
 * sans eux). Puis, pour chacune et chaque corps de `bodies` (hors corps partis) qu'il peut tuer avant de tirer, l'option « corps tué
 * d'abord » (`bodyOption`, lignes de vue demandées à `provider`). Items, éclaboussure et portées sont communs. Vide : aucun item offensif utilisable.
 * `withSplashLevels` faux (zone visée) : tir direct seulement, sans éclaboussure ni portées élargies. `summoned` : la cible est un bulbe.
 * Fiche 144 : une option par saut prêt (`ThreatEnemy.leaps` : zone du saut hors de la zone de base, configurations sans gain de PM qui paient
 * le saut) et par attraction prête (`ThreatEnemy.pulls` : zone de base, configurations qui la paient, tir direct seul ; lue par `ThreatPull.ts`),
 * jamais avec un corps tué d'abord ni dans la zone visée.
 */
export function prepareOptions(
	enemy: ThreatEnemy, cuts: PrepareCuts, summoned: boolean, ownerId: number, withSplashLevels = true, bodies: readonly ThreatBody[] = [],
	provider: ShotCellsProvider | null = null, targets: TargetCounts = NO_COUNTS, near: NearArea | null = null
): PreparedEnemy[] {
	const tp = Number.isFinite(enemy.tp) && enemy.tp > 0 ? Math.floor(enemy.tp) : 0
	const items: ShotItem[] = []
	const indexOf = (item: ShotItem): number => {
		const known = items.indexOf(item)
		if (known >= 0) {
			return known
		}
		items.push(item)
		return items.length - 1
	}
	const variants: PreparedVariant[] = []
	const configs = boostVariants(enemy, tp, cuts)
	for (const config of configs) {
		const variant = prepareVariant(enemy, config, tp, indexOf, cuts, summoned, targets.counts)
		if (variant !== null) {
			variants.push(variant)
		}
	}
	if (variants.length === 0) {
		return []
	}
	// Saut et attraction prêts (fiche 144) : les configurations d'un même gain de PM, le coût de la puce payé en plus (lancée après les
	// boosts). Un saut se combine avec un boost de PM (Bottes puis marche, saut et tir) ; une attraction, seulement sans gain de PM.
	const castVariants = (cast: MoveCast, mpGain: number): PreparedVariant[] => {
		const found: PreparedVariant[] = []
		for (const config of configs) {
			if (config.mpGain !== mpGain) continue
			const variant = prepareVariant(enemy, { ...config, cost: config.cost + cast.cost }, tp, indexOf, cuts, summoned, targets.counts)
			if (variant !== null) found.push(variant)
		}
		return found
	}
	const configGains = [...new Set(configs.map((config) => config.mpGain))].sort((a, b) => a - b)
	const moves = (chips: readonly Chip[] | undefined, read: (chip: Chip) => MoveCast | null, gains: readonly number[]):
		Array<{ cast: MoveCast; mpGain: number; own: PreparedVariant[] }> => {
		const found: Array<{ cast: MoveCast; mpGain: number; own: PreparedVariant[] }> = []
		if (!withSplashLevels) return found
		for (const chip of chips ?? []) {
			const cast = read(chip)
			if (cast === null || cast.cost > tp) continue
			for (const mpGain of gains) {
				const own = castVariants(cast, mpGain)
				if (own.length > 0) found.push({ cast, mpGain, own })
			}
		}
		return found
	}
	const leaps = moves(enemy.leaps, leapOf, configGains)
	const pulls = moves(enemy.pulls, pullOf, [0])
	// Niveaux d'éclaboussure des items de zone, numérotés après les items directs.
	const splash: PreparedSplash[] = []
	let slots = items.length
	let minRange = Number.POSITIVE_INFINITY
	let maxRange = Number.NEGATIVE_INFINITY
	const infos = items.map(infoOf)
	infos.forEach((info, i) => {
		const levels: Array<{ distance: number; factor: number; offsets: AreaOffset[]; index: number }> = []
		for (const offset of withSplashLevels ? areaOffsets(info.area) : []) {
			const distance = Math.abs(offset[0]) + Math.abs(offset[1])
			const factor = areaFactor(distance)
			if (factor <= 0) continue
			let level = levels[levels.length - 1]
			if (level === undefined || level.distance !== distance) levels.push(level = { distance, factor, offsets: [], index: slots++ })
			level.offsets.push(offset)
		}
		const reach = levels[levels.length - 1]?.distance ?? 0
		if (levels.length > 0) splash.push({ item: i, levels })
		minRange = Math.min(minRange, info.minRange - reach)
		maxRange = Math.max(maxRange, info.maxRange + reach)
	})
	const weights: number[] = []
	for (let i = 0, weight = 1; i < slots; i++, weight *= 2) {
		weights.push(weight)
	}
	const shaped: number[] = []
	const lasers: number[] = []
	infos.forEach((info, i) => {
		if (isLaser(info)) lasers.push(i)
		else if (info.launchType !== LAUNCH_TYPE.CIRCLE) shaped.push(i)
	})
	const start = enemy.reachable.startCell
	const departed = enemy.departed ?? NO_BODIES
	const gone = departed.map((body) => body.id)
	const shooter: Shooter = departed.length === 0 ? { id: enemy.id, x: start.x, y: start.y }
		: { id: enemy.id, x: start.x, y: start.y, removed: departed, key: `${enemy.id}:${gone.join(",")}` }
	const gains = [...new Set(variants.map((variant) => variant.mpGain))].sort((a, b) => a - b)
	let base: PreparedEnemy | null = null
	const options = gains.map((mpGain) => {
		const zone = mpGain === 0 ? enemy.reachable
			: computeReachableCells({ id: enemy.id, cell: start }, enemy.reachable.mp + mpGain, enemy.reachable.turn,
				gone.length === 0 ? { ignoreEntityId: ownerId } : { ignoreEntityId: ownerId, ignoreEntityIds: gone })
		const own = variants.filter((variant) => variant.mpGain === mpGain)
		const prepared = splash.length === 0 ? own : own.map((variant) => withSplash(variant, splash))
		// Option de PM dont chaque configuration est couverte par une de l'option de base (`covers`) : depuis une case de la zone de base,
		// elle ne fait jamais plus ; seules ses cases en plus sont parcourues (même part, moins de paires).
		const known = base
		const ring = known !== null && prepared.every((variant) => known.variants.some((rival) => covers(rival, variant)))
		const option: PreparedEnemy = {
			enemy, shooter, mpGain, leap: null, pull: null, countKey: targets.key, counts: targets.counts, zone, killed: null, removed: departed, moved: false,
			top: {}, variants: prepared, items, infos, splash, minRange, maxRange,
			...shotsOf(zone, ring ? (entry) => known.zone.costAt(entry.x, entry.y) === null : null),
			plans: new Map(), hits: new Array<boolean>(slots).fill(false), weights, outcomes: new Map(), fewer: new Map(), heads: [],
			shaped, lasers, plainByDistance: [], sightByDistance: [], boundByDistance: [], buckets: [], distances: []
		}
		if (mpGain === 0) base = option
		return option
	})
	// Fiche 144 : saut (zone du saut, seules ses cases hors de la zone de base : les configurations de base, plus riches en PT, y font au moins
	// autant) et attraction (zone de base, tir direct seul).
	const fresh = (zone: ReachableCells, own: PreparedVariant[], leap: MoveCast | null, pull: MoveCast | null, keep: ((entry: ReachableCell) => boolean) | null,
		mpGain = 0): PreparedEnemy => {
		const option: PreparedEnemy = {
			enemy, shooter, mpGain, leap, pull, countKey: targets.key, counts: targets.counts, zone, killed: null, removed: departed, moved: false, top: {},
			variants: pull === null && splash.length > 0 ? own.map((variant) => withSplash(variant, splash)) : own, items, infos, splash: pull === null ? splash : [],
			minRange, maxRange, ...shotsOf(zone, keep),
			plans: new Map(), hits: new Array<boolean>(slots).fill(false), weights, outcomes: new Map(), fewer: new Map(), heads: [],
			shaped, lasers, plainByDistance: [], sightByDistance: [], boundByDistance: [], buckets: [], distances: []
		}
		return option
	}
	const known = base as PreparedEnemy | null
	for (const { cast, mpGain, own } of leaps) {
		// Avec un gain de PM : la marche à PM + gain (celle de l'option de ce gain), puis le saut ; seules les cases hors de cette marche.
		const walked = mpGain === 0 ? known : options.find((option) => option.mpGain === mpGain && option.leap === null) ?? null
		const ignore = gone.length === 0 ? { ignoreEntityId: ownerId } : { ignoreEntityId: ownerId, ignoreEntityIds: gone }
		const walk = walked?.zone ?? (mpGain === 0 ? enemy.reachable
			: computeReachableCells({ id: enemy.id, cell: start }, enemy.reachable.mp + mpGain, enemy.reachable.turn, ignore))
		const zone = computeLeapCells({ id: enemy.id, cell: start }, enemy.reachable.mp + mpGain, enemy.reachable.turn, cast, ignore, walk)
		const option = fresh(zone, own, cast, null, leapKeep(walked, near, maxRange), mpGain)
		// Gardée même sans case de tir près de la carte : la capacité des tours simulés (`reachOf`) lit sa portée.
		options.push(option)
	}
	for (const { cast, own } of pulls) options.push(fresh(enemy.reachable, own, null, cast, null))
	if (bodies.length === 0 || provider === null) return options
	const killing: PreparedEnemy[] = []
	for (const option of options) {
		if (option.leap !== null || option.pull !== null) continue
		for (const body of bodies) {
			if (gone.includes(body.id)) continue
			const found = bodyOption(option, body, provider, ownerId, targets.others)
			if (found !== null) killing.push(found)
		}
	}
	return killing.length === 0 ? options : [...options, ...killing]
}

/**
 * Cases de tir gardées d'une zone de saut (fiche 144) : hors de la zone de base (`known`), et d'où l'ennemi peut toucher une case de la carte
 * (`near`) : à au plus sa portée de l'une d'elles.
 */
function leapKeep(known: PreparedEnemy | null, near: NearArea | null, maxRange: number): (entry: ReachableCell) => boolean {
	return (entry) => (known === null || known.zone.costAt(entry.x, entry.y) === null) &&
		(near === null || Math.abs(entry.x - near.x) + Math.abs(entry.y - near.y) <= near.reach + maxRange)
}

/** Préparation gardée d'un ennemi (`PreparedStore`) : ses options, la zone de la carte qui les a bâties et ce que ses bornes ont écarté. */
interface StoredOptions { readonly options: PreparedEnemy[]; readonly near: NearArea | null; readonly cuts: PrepareCuts }

/**
 * Options de base d'un ennemi pour une carte (`prepareOptions`, items multipliés à 1 cible), gardées d'une carte à l'autre du même tour quand
 * `store` est donné : une préparation ne dépend pas des cases de la carte (zones, configurations, plans et majorants mémoïsés), sauf les cases
 * de tir d'une option de saut, relues depuis sa zone gardée quand la zone de la carte (`near`) a changé. Ce que les bornes ont écarté est
 * reporté dans `cuts` à chaque carte.
 */
export function storedOptions(
	store: PreparedStore | null, enemy: ThreatEnemy, cuts: PrepareCuts, summoned: boolean, ownerId: number, bodies: readonly ThreatBody[],
	provider: ShotCellsProvider, others: readonly CountedEntity[], near: NearArea | null
): PreparedEnemy[] {
	let kept = store === null ? undefined : store.entries.get(enemy) as StoredOptions | undefined
	let options: PreparedEnemy[]
	if (kept === undefined) {
		const own: PrepareCuts = { weapons: 0, boosts: 0 }
		options = prepareOptions(enemy, own, summoned, ownerId, true, bodies, provider, { ...NO_COUNTS, others }, near)
		kept = { options, near, cuts: own }
		if (store !== null) store.entries.set(enemy, kept)
	} else if (kept.near === near || (kept.near !== null && near !== null && kept.near.x === near.x && kept.near.y === near.y && kept.near.reach === near.reach)) {
		options = kept.options
	} else {
		// Options sans saut ni attraction d'abord, par gain de PM croissant : la première sans gain est l'option de base.
		const first = kept.options[0]
		const known = first !== undefined && first.mpGain === 0 && first.leap === null && first.pull === null ? first : null
		options = kept.options.map((option) => option.leap === null ? option
			: { ...option, ...shotsOf(option.zone, leapKeep(known, near, option.maxRange)), buckets: [], distances: [] })
	}
	cuts.weapons = Math.max(cuts.weapons, kept.cuts.weapons)
	cuts.boosts = Math.max(cuts.boosts, kept.cuts.boosts)
	return options
}

/**
 * Option « tuer d'abord le corps `body` » d'une option de l'ennemi (fiche 210) : le corps bouche peut-être un chemin ou une ligne de vue
 * vers ma case. L'ennemi le tue avec UN de ses items de la configuration (arme ou puce) : dégâts par lancer sur le corps (`threatCandidate`
 * à la force de la configuration, cibles de la sorte du corps, ses boucliers retirés de chaque coup comme le moteur `EffectDamage`) ×
 * lancers ≥ PV du corps, lancers ≤ `uses`, l'item touchant le corps depuis une case de tir de l'option, corps en place (`canHit`). Ces
 * lancers et le changement d'arme sont payés en PT avant de tirer sur moi, l'item garde ses lancers restants, une arme autre que l'équipée
 * devient l'arme en main (l'ancienne coûte alors un changement). Cases de tir : sa zone sans le corps (refaite si le corps la borde),
 * ligne de vue redemandée sans lui (`Shooter.removed`). Majorant : le déplacement pour viser le corps n'est pas retiré de ses PM. Non
 * modélisés : un corps tué par deux items, ou par l'éclaboussure d'un item de zone ; le coup qui tue le corps et me touche aussi (laser).
 * Null : corps hors d'atteinte (distance au départ de l'ennemi > PM + portée), aucun item ne le tue, ou plus aucun tir sur moi.
 * Item multiplié par le nombre de cibles : celui de la case du corps (`targetCount`, entités de `others` à leur case actuelle, moi compris).
 */
function bodyOption(
	option: PreparedEnemy, body: ThreatBody, provider: ShotCellsProvider, ownerId: number, others: readonly CountedEntity[]
): PreparedEnemy | null {
	const { enemy, zone, items } = option
	const start = zone.startCell
	const { x: ox, y: oy } = option.shooter
	if (Math.abs(ox - body.x) + Math.abs(oy - body.y) > zone.reach + option.maxRange) return null
	const magic = enemy.magic ?? 0
	const power = enemy.power ?? 0
	const life = enemy.life ?? 0
	// Nombre de cibles de chaque item sur la case du corps (1 sans feature multipliée), par position dans `items` ; null : aucune entité lue.
	const caster: Caster | null = others.length === 0 ? null : { id: enemy.id, x: ox, y: oy, mp: zone.reach, summoned: enemy.summoned === true, side: enemy.side }
	const counts = caster === null ? null
		: items.map((item) => multipliesTargets(item) ? targetCount(item, body.summoned, body.x, body.y, caster, others, body.id) : 1)
	const relative = Math.min(100, Number.isFinite(body.relativeShield) ? body.relativeShield : 0)
	const absolute = Number.isFinite(body.absoluteShield) ? body.absoluteShield : 0
	// Toutes les cases de sa zone : celles d'une option de PM réduite à ses cases en plus (`prepareOptions`) comprises.
	const all = option.shotCells.length === zone.size ? option : shotsOf(zone)
	const cells = all.shotCells
	const geometric = provider instanceof GeometricShotCells ? provider : null
	// L'item touche-t-il le corps depuis une case de sa zone, le corps en place ? Une fois par item.
	const reaches = new Map<ShotItem, boolean>()
	const canReach = (item: ShotItem): boolean => {
		let found = reaches.get(item)
		if (found === undefined) {
			found = cells.some((cell, k) => geometric !== null
				? geometric.canHitAt(cell, all.sx[k]!, all.sy[k]!, body.cell, body.x, body.y, item, option.shooter)
				: provider.canHit(cell, body.cell, item, option.shooter))
			reaches.set(item, found)
		}
		return found
	}
	const variants: PreparedVariant[] = []
	for (const variant of option.variants) {
		const strength = enemy.strength + variant.strengthGain
		// Lancers qui tuent le corps avec des PT de reste (0 : aucun dans ses `uses` et ses PT) ; la géométrie n'est lue qu'ensuite.
		const castsToKill = (item: ShotItem, index: number, isChip: boolean, uses: number, swap: number): number => {
			let perCast = 0
			for (const amount of threatCandidate(item, isChip, strength, body.summoned, magic, power, life, counts?.[index] ?? 1)?.amounts ?? []) {
				perCast += Math.max(0, amount * (1 - relative / 100) - absolute)
			}
			if (!(perCast > 0)) return 0
			const casts = Math.ceil(body.life / perCast)
			return casts <= uses && casts * infoOf(item).cost + swap < variant.tpLeft && canReach(item) ? casts : 0
		}
		for (const weapon of variant.weapons) {
			if (weapon.index >= items.length) continue // niveau d'éclaboussure : la même arme
			const item = weapon.candidate.item
			const casts = castsToKill(item, weapon.index, false, weapon.candidate.uses, weapon.swapTp)
			const killed = casts > 0 ? killVariant(variant, item, casts, weapon.swapTp, true) : null
			if (killed !== null) variants.push(killed)
		}
		for (const chip of variant.chips) {
			if (chip.index >= items.length) continue
			const item = chip.candidate.item
			const casts = castsToKill(item, chip.index, true, chip.candidate.uses, 0)
			const killed = casts > 0 ? killVariant(variant, item, casts, 0, false) : null
			if (killed !== null) variants.push(killed)
		}
	}
	if (variants.length === 0) return null
	const removed = [...option.removed, body]
	const ignored = removed.map((entry) => entry.id)
	// Le corps borde la zone (une voisine atteinte avec des PM de reste) : sans lui, la zone change.
	const borders = MOVE_NEIGHBOR_OFFSETS.some(([dx, dy]) => {
		const cost = zone.costAt(body.x + dx, body.y + dy)
		return cost !== null && cost < zone.mp
	})
	const freed = borders
		? computeReachableCells({ id: enemy.id, cell: start }, zone.mp, zone.turn, { ignoreEntityId: ownerId, ignoreEntityIds: ignored })
		: zone
	const killing: PreparedEnemy = {
		...option, killed: body, removed, zone: freed, moved: borders,
		...(freed === zone ? { shotCells: cells, sx: all.sx, sy: all.sy } : shotsOf(freed)),
		shooter: { id: enemy.id, x: ox, y: oy, removed, key: `${enemy.id}:${ignored.join(",")}` }, variants, top: {},
		plans: new Map(), hits: new Array<boolean>(option.hits.length).fill(false), outcomes: new Map(), fewer: new Map(), heads: [],
		plainByDistance: [], sightByDistance: [], boundByDistance: [], buckets: [], distances: []
	}
	return killing
}

/**
 * Un corps de `near` peut-il changer la vue de l'option sur `target` ? Il faut une case de tir S à portée (`maxRange`, éclaboussure
 * comprise) dont la boîte avec `target`, élargie du rayon de la plus grande zone d'effet (case visée T autour de `target`), contient le
 * corps, hors de S et de `target`. Faux : la relecture de la vue ne changerait rien sur cette case. (tx, ty) : coordonnées de `target`.
 */
export function sightMatters(option: PreparedEnemy, near: readonly BodyRef[], tx: number, ty: number): boolean {
	// Case hors d'atteinte de toute case de tir : `bestThreat` la rejette aussitôt, rien à parcourir ici.
	if (Math.abs(option.shooter.x - tx) + Math.abs(option.shooter.y - ty) - option.zone.reach > option.maxRange) return false
	let reach = 0
	for (const entry of option.splash) reach = Math.max(reach, entry.levels[entry.levels.length - 1]?.distance ?? 0)
	const { sx, sy } = option
	for (let k = 0; k < sx.length; k++) {
		const fx = sx[k]!
		const fy = sy[k]!
		if (Math.abs(fx - tx) + Math.abs(fy - ty) > option.maxRange) continue
		for (const body of near) {
			if ((body.x === fx && body.y === fy) || (body.x === tx && body.y === ty)) continue
			if (body.x >= Math.min(fx, tx) - reach && body.x <= Math.max(fx, tx) + reach &&
				body.y >= Math.min(fy, ty) - reach && body.y <= Math.max(fy, ty) + reach) return true
		}
	}
	return false
}

/**
 * Configuration après la mise à mort d'un corps par `casts` lancers de `item` (`bodyOption`) : ces PT et le changement d'arme `swap`
 * retirés de `tpLeft`, l'item garde ses lancers restants ; arme (`weapon`) : elle est en main, l'ancienne coûte un changement. Null :
 * plus de PT ou plus aucun item pour tirer sur moi.
 */
function killVariant(variant: PreparedVariant, item: ShotItem, casts: number, swap: number, weapon: boolean): PreparedVariant | null {
	const killTp = casts * infoOf(item).cost + swap
	const tpLeft = variant.tpLeft - killTp
	if (tpLeft <= 0) return null
	const weapons: PreparedWeapon[] = []
	for (const entry of variant.weapons) {
		let candidate = entry.candidate
		let swapTp = entry.swapTp
		if (candidate.item === item) {
			if (candidate.uses - casts <= 0) continue
			candidate = { ...candidate, uses: candidate.uses - casts }
			swapTp = 0
		} else if (weapon && swapTp === 0) swapTp = WEAPON_SWAP_TP
		if (candidate.cost + swapTp <= tpLeft) weapons.push({ candidate, swapTp, index: entry.index })
	}
	const chips: PreparedChip[] = []
	for (const entry of variant.chips) {
		let candidate = entry.candidate
		if (candidate.item === item) {
			if (candidate.uses - casts <= 0) continue
			candidate = { ...candidate, uses: candidate.uses - casts }
		}
		if (candidate.cost <= tpLeft) chips.push({ candidate, index: entry.index })
	}
	return weapons.length === 0 && chips.length === 0 ? null : { ...variant, killTp, tpLeft, weapons, chips }
}

export const NO_BODIES: readonly BodyRef[] = []

/**
 * La configuration `rival` fait-elle au moins autant que `variant` depuis toute case de tir, pour tout ensemble d'items qui touchent ?
 * Force gagnée et PT restants au moins égaux, chaque arme et puce de `variant` (même rang d'item ou de niveau d'éclaboussure) présente chez
 * `rival` avec des dégâts, des lancers au moins égaux et un changement d'arme au plus égal, aucune puce écartée chez elle (`MAX_MASK_CHIPS`).
 */
function covers(rival: PreparedVariant, variant: PreparedVariant): boolean {
	if (rival.strengthGain < variant.strengthGain || rival.tpLeft < variant.tpLeft || rival.chips.length >= MAX_MASK_CHIPS) return false
	return variant.weapons.every((weapon) => rival.weapons.some((other) => other.index === weapon.index && other.swapTp <= weapon.swapTp &&
		other.candidate.damage >= weapon.candidate.damage && other.candidate.uses >= weapon.candidate.uses)) &&
		variant.chips.every((chip) => rival.chips.some((other) => other.index === chip.index &&
			other.candidate.damage >= chip.candidate.damage && other.candidate.uses >= chip.candidate.uses))
}

export function enemyOptions(
	base: PreparedEnemy[], me: Entity, provider: ShotCellsProvider, bodies: readonly ThreatBody[], others: readonly CountedEntity[], near: NearArea | null = null
): EnemyOptions {
	const summoned = me.summoned === true
	const counted = base[0]!.items.filter((item) => multiplierOf(item, summoned))
	if (counted.length === 0) return { base, at: () => base, of: () => base }
	const enemy = base[0]!.enemy
	let mp = enemy.reachable.reach
	for (const option of base) mp = Math.max(mp, option.zone.reach)
	const start = enemy.reachable.startCell
	const caster: Caster = { id: enemy.id, x: start.x, y: start.y, mp, summoned: enemy.summoned === true, side: enemy.side }
	const byKey = new Map<string, PreparedEnemy[]>([["", base]])
	const of = (key: string): readonly PreparedEnemy[] => {
		let found = byKey.get(key)
		if (found === undefined) {
			const values = key.split(",").map(Number)
			const counts = new Map(counted.map((item, i) => [item, values[i] ?? 1]))
			found = prepareOptions(enemy, { weapons: 0, boosts: 0 }, summoned, me.id, true, bodies, provider, { counts, key, others }, near)
			byKey.set(key, found)
		}
		return found
	}
	return {
		base, of,
		at: (cell) => {
			const values = counted.map((item) => targetCount(item, summoned, cell.x, cell.y, caster, others, me.id))
			return of(values.every((value) => value === 1) ? "" : values.join(","))
		}
	}
}

const multiplierOf = (item: ShotItem, summoned: boolean): boolean => multipliesTargets(item) && multipliedTargets(item, summoned).length > 0

/**
 * Option `option` à `less` PM de moins (entrave, fiche 143 ; `ThreatMap.withFewerMp`) : les cases de sa zone à au plus max(0, PM − `less`) de son
 * départ (coût de sa zone ; à 0 PM, sa case : il tire sans bouger), toute la zone pour une option de PM réduite à ses cases en plus
 * (`prepareOptions`) ; le reste de l'option tel quel (items, plans mémoïsés : ils ne dépendent pas des cases). La même sans PM retiré ; null si
 * aucune case ne reste.
 */
export function fewerMpOption(option: PreparedEnemy, less: number): PreparedEnemy | null {
	if (!(less > 0)) return option
	const zone = option.zone
	const reach = Math.max(0, zone.mp - less)
	const kept = shotsOf(zone, (entry) => entry.cost <= reach)
	return kept.shotCells.length === 0 ? null : { ...option, ...kept, buckets: [], distances: [] }
}

/**
 * Option `option` sans les corps de `gone` qui peuvent la gêner (`ThreatMap.withoutBodies`) : ceux à sa portée (distance à son départ ≤
 * PM + portée) et pas déjà retirés (corps partis, corps tué d'abord) sont retirés de ses chemins (zone refaite si l'un la borde) et de sa
 * vue (`Shooter.removed`) ; configurations, items et plans mémoïsés sont ceux de l'option (ils ne dépendent pas des cases). Null : aucun
 * corps de `gone` ne peut la gêner.
 */
export function withoutBodiesOption(option: PreparedEnemy, gone: readonly BodyRef[], ownerId: number): FreedOption | null {
	const { enemy, zone } = option
	const start = zone.startCell
	const { x: ox, y: oy } = option.shooter
	const near = gone.filter((body) => Math.abs(ox - body.x) + Math.abs(oy - body.y) <= zone.reach + option.maxRange &&
		!option.removed.some((removed) => removed.id === body.id))
	if (near.length === 0) return null
	const removed = [...option.removed, ...near]
	const ignored = removed.map((body) => body.id)
	// Une zone de saut (fiche 144) est refaite si un corps est à portée de saut d'une de ses cases : sa case d'atterrissage se libère.
	const borders = near.some((body) => option.leap !== null ? option.zone.costAt(body.x, body.y) === null && Math.abs(ox - body.x) + Math.abs(oy - body.y) <= zone.reach
		: MOVE_NEIGHBOR_OFFSETS.some(([dx, dy]) => {
			const cost = zone.costAt(body.x + dx, body.y + dy)
			return cost !== null && cost < zone.mp
		}))
	const freed = !borders ? zone : option.leap !== null
		? computeLeapCells({ id: enemy.id, cell: start }, zone.mp, zone.turn, option.leap, { ignoreEntityId: ownerId, ignoreEntityIds: ignored })
		: computeReachableCells({ id: enemy.id, cell: start }, zone.mp, zone.turn, { ignoreEntityId: ownerId, ignoreEntityIds: ignored })
	return {
		near, moved: freed !== zone,
		option: {
			...option, removed, zone: freed, ...(freed === zone ? {} : shotsOf(freed)),
			shooter: { id: enemy.id, x: ox, y: oy, removed, key: `${enemy.id}:${ignored.join(",")}` }, buckets: [], distances: []
		}
	}
}
