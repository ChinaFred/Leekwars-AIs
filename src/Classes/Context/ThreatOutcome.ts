// @version:5.8
// file version: 12
import { isLaser } from "./LaserLine.js"
import { isCellInLaunchPattern, LAUNCH_TYPE } from "./LaunchPattern.js"
import { EMPTY_PLAN, ItemInfo, planShots, ShotCandidate, ShotPlan } from "./ShotPlan.js"
import { GeometricShotCells } from "./GeometricShotCells.js"
import {
	MASK_RADIX, MAX_SIGNATURE_ITEMS, PairOutcome, PreparedEnemy, PreparedSplash, PreparedVariant, SplashHead, SplashLevel, WEAPON_SLOTS
} from "./ThreatPrepared.js"
import { EnemyPart, EnemyReach, EnemyThreat, ShotCellsProvider } from "./ThreatTypes.js"

/** Carte de danger : plan d'une paire (case de tir, cible), capacité par distance (`reachOf`) et meilleur tir sur une case (fiche 216). */

/**
 * Dégâts du meilleur plan de l'option si tous ses items directs touchaient (un niveau d'éclaboussure ne bat jamais le tir direct), calculés à
 * la première lecture (`PreparedEnemy.top`). Écrase `prepared.hits` : à ne lire qu'entre deux paires.
 */
export function topOf(prepared: PreparedEnemy): number {
	let top = prepared.top.value
	if (top === undefined) {
		const { hits, items } = prepared
		for (let i = 0; i < hits.length; i++) hits[i] = i < items.length
		prepared.top.value = top = pairOutcome(prepared)?.plan.damage ?? 0
	}
	return top
}

/**
 * Plan de l'ennemi pour une configuration, une arme (`slot` 0 = aucune) et un masque de puces qui touchent ; `less` PT de moins que ceux de
 * la configuration (entrave de PT, `withFewerTp`) : plan non gardé (`fewerTpPlan` garde le meilleur de la paire). `floor` > 0 : meilleur plan
 * déjà trouvé pour la paire ; un plan que son majorant ne laisse pas le dépasser (`exceeds`) n'est pas calculé, null (rien n'est gardé).
 */
function planFor(
	prepared: PreparedEnemy, variantIndex: number, weaponIndex: number, mask: number, less: number, floor: number
): ShotPlan | null {
	const variant = prepared.variants[variantIndex]!
	const key = (variantIndex * WEAPON_SLOTS + weaponIndex + 1) * MASK_RADIX + mask
	const cached = less === 0 ? prepared.plans.get(key) : undefined
	if (cached !== undefined) {
		return cached
	}
	if (floor > 0 && !exceeds(variant, weaponIndex, mask, less, floor)) {
		return null
	}
	const usable: ShotCandidate[] = []
	for (let i = 0; i < variant.chips.length; i++) {
		if ((mask & (1 << i)) !== 0) {
			usable.push(variant.chips[i]!.candidate)
		}
	}
	const weapon = weaponIndex < 0 ? null : variant.weapons[weaponIndex]!
	const plan = weapon === null
		? planShots(variant.tpLeft - less, null, usable)
		: planShots(variant.tpLeft - less - weapon.swapTp, weapon.candidate, usable)
	if (less === 0) prepared.plans.set(key, plan)
	return plan
}

/** Item d'une configuration pour `exceeds` : arme (`weapon` ≥ 0) ou puce (`chip` ≥ 0), coût, lancers permis, valeur d'un lancer par PT. */
interface BoundItem { readonly weapon: number; readonly chip: number; readonly cost: number; readonly uses: number; readonly density: number }
const boundOrders = new WeakMap<PreparedVariant, readonly BoundItem[] | null>()

/**
 * Armes et puces de la configuration par valeur d'un lancer par PT décroissante (dégâts plus ce qu'il compte une fois, `poisonOnce` et `heal` :
 * un majorant par lancer), lues une fois par configuration. Null (aucun majorant) si un item pose une vulnérabilité (`vulnerablePlan` : l'ordre
 * compte), a des dégâts ou une part unique négatifs, ou un coût non positif. Un coût non entier est ignoré, comme par `plainPlan`.
 */
function boundOrderOf(variant: PreparedVariant): readonly BoundItem[] | null {
	let order = boundOrders.get(variant)
	if (order === undefined) {
		const list: BoundItem[] = []
		let usable = true
		const add = (candidate: ShotCandidate, weapon: number, chip: number): void => {
			const once = (candidate.poisonOnce ?? 0) + (candidate.heal ?? 0)
			if (candidate.steps !== undefined || !(candidate.damage >= 0) || !(once >= 0) || !(candidate.cost > 0)) usable = false
			else if (Number.isInteger(candidate.cost)) {
				list.push({ weapon, chip, cost: candidate.cost, uses: candidate.uses, density: (candidate.damage + once) / candidate.cost })
			}
		}
		for (let w = 0; w < variant.weapons.length; w++) add(variant.weapons[w]!.candidate, w, -1)
		for (let c = 0; c < variant.chips.length; c++) add(variant.chips[c]!.candidate, -1, c)
		order = usable ? list.sort((a, b) => b.density - a.density) : null
		boundOrders.set(variant, order)
	}
	return order
}

/**
 * Le plan de (configuration, arme, masque de puces, `less` PT retirés) peut-il faire strictement plus que `floor` ? Majorant de `planShots`
 * sans le sac à dos : relaxation continue (PT du plan partagés au mieux par valeur par PT, lancers de chaque item bornés comme `plainPlan`),
 * comparée à `floor` diminué d'un millionième de millionième (arrondis). Vrai dès que le majorant le dépasse, ou sans majorant (`boundOrderOf`).
 */
function exceeds(variant: PreparedVariant, weaponIndex: number, mask: number, less: number, floor: number): boolean {
	const order = boundOrderOf(variant)
	if (order === null) return true
	const tp = variant.tpLeft - less - (weaponIndex < 0 ? 0 : variant.weapons[weaponIndex]!.swapTp)
	const budget = Number.isFinite(tp) && tp > 0 ? Math.floor(tp) : 0
	const limit = (floor - 1e-12) / (1 + 1e-12)
	let left = budget
	let bound = 0
	for (const item of order) {
		if (item.chip < 0 ? item.weapon !== weaponIndex : (mask & (1 << item.chip)) === 0) continue
		if (item.cost > budget) continue
		const spent = Math.min(Math.min(Math.floor(budget / item.cost), item.uses) * item.cost, left)
		bound += spent * item.density
		if (bound > limit) return true
		left -= spent
		if (left <= 0) break
	}
	return false
}

/**
 * Meilleur plan d'une paire (S, X) d'après `prepared.hits` (items qui touchent depuis S) : le premier maximum
 * strictement positif dans l'ordre configurations, armes, puces seules (toujours essayées) ; null si aucun plan
 * ne fait de dégâts. `less` : PT retirés à chaque configuration (`withFewerTp`). Un plan que son majorant (`exceeds`) empêche de dépasser le
 * meilleur déjà trouvé n'est pas calculé (fiche 199) : même résultat.
 */
export function pairOutcome(prepared: PreparedEnemy, less = 0): PairOutcome | null {
	const { variants, hits } = prepared
	let best: ShotPlan = EMPTY_PLAN
	let bestSwap = 0
	let bestVariant = 0
	let found = false
	for (let v = 0; v < variants.length; v++) {
		const variant = variants[v]!
		let mask = 0
		for (let c = 0; c < variant.chips.length; c++) {
			if (hits[variant.chips[c]!.index]) {
				mask |= 1 << c
			}
		}
		for (let w = 0; w < variant.weapons.length; w++) {
			if (!hits[variant.weapons[w]!.index]) {
				continue
			}
			const plan = planFor(prepared, v, w, mask, less, best.damage)
			if (plan !== null && plan.damage > best.damage) {
				best = plan
				bestSwap = variant.weapons[w]!.swapTp
				bestVariant = v
				found = true
			}
		}
		// Puces seules, même si une arme touche : un plan qui ne tire pas à l'arme ne paie pas son changement
		// (`WEAPON_SWAP_TP`, déduit du budget de `planShots` dès que l'arme est proposée).
		if (mask !== 0) {
			const plan = planFor(prepared, v, -1, mask, less, best.damage)
			if (plan !== null && plan.damage > best.damage) {
				best = plan
				bestSwap = 0
				bestVariant = v
				found = true
			}
		}
	}
	return found ? { plan: best, swap: bestSwap, variant: bestVariant } : null
}

/** Remplit `prepared.hits` d'après une signature (somme des 2^i) : exact tant que les items ne dépassent pas `MAX_SIGNATURE_ITEMS`. */
function hitsFromSignature(prepared: PreparedEnemy, signature: number): void {
	const { hits, weights } = prepared
	for (let i = 0; i < hits.length; i++) {
		hits[i] = Math.floor(signature / weights[i]!) % 2 === 1
	}
}

/**
 * Données par distance de Manhattan, calculées une fois par ennemi : signature des items CIRCLE à portée (sans et avec
 * ligne de vue ; jamais un laser, qui ne touche que les cases alignées, quel que soit son motif) et majorant de dégâts de la distance
 * (tous les items à portée touchent, lasers compris). Écrase `prepared.hits` : à
 * n'appeler qu'entre deux paires, jamais entre le remplissage de `hits` et `pairOutcome`.
 */
export function distanceInfo(prepared: PreparedEnemy, distance: number): number {
	return distanceOutcome(prepared, distance)?.plan.damage ?? 0
}

/** `distanceInfo` avec son plan majorant ; `prepared.hits` reste celui de la distance (items à portée, meilleur niveau d'éclaboussure). */
function distanceOutcome(prepared: PreparedEnemy, distance: number): PairOutcome | null {
	const { infos, hits, weights } = prepared
	let plain = 0
	let sight = 0
	for (let i = 0; i < infos.length; i++) {
		const info = infos[i]!
		const inRange = distance >= info.minRange && distance <= info.maxRange
		hits[i] = inRange
		if (inRange && info.launchType === LAUNCH_TYPE.CIRCLE && !isLaser(info)) {
			if (info.needsLos) sight += weights[i]!
			else plain += weights[i]!
		}
	}
	// Item de zone hors de portée directe : son meilleur niveau d'éclaboussure possible à cette distance.
	for (const entry of prepared.splash) {
		for (const level of entry.levels) hits[level.index] = false
		const level = hits[entry.item] ? null : reachableLevel(entry, infos[entry.item]!, distance)
		if (level !== null) hits[level.index] = true
	}
	prepared.plainByDistance[distance] = plain
	prepared.sightByDistance[distance] = sight
	const outcome = pairOutcome(prepared)
	prepared.boundByDistance[distance] = outcome?.plan.damage ?? 0
	return outcome
}

/**
 * Part majorante de l'option contre une case à `distance` de sa case de tir (`distanceOutcome` : tous ses items à portée touchent, sans
 * ligne de vue ni motif exigés) : dégâts, poison à venir et coups du plan, items qui touchent (`hit`, relu par `withFewerTp`) ; null : aucun
 * dégât. À n'appeler qu'une fois la carte bâtie (`hits` réécrits).
 */
function reachPart(prepared: PreparedEnemy, distance: number): EnemyPart | null {
	const outcome = distanceOutcome(prepared, distance)
	if (outcome === null || !(outcome.plan.damage > 0)) return null
	const { hits, weights, enemy } = prepared
	let signature = 0
	const memoizable = weights.length <= MAX_SIGNATURE_ITEMS
	if (memoizable) for (let i = 0; i < hits.length; i++) if (hits[i]) signature += weights[i]!
	const plan = outcome.plan
	return {
		enemyId: enemy.id, name: enemy.name, damage: plan.damage, ...(prepared.mpGain === 0 ? {} : { mpGain: prepared.mpGain }),
		...(prepared.leap === null ? {} : { leap: prepared.leap.chip.id }), ...(prepared.pull === null ? {} : { pull: prepared.pull.chip.id }),
		...(plan.later === undefined ? {} : { later: plan.later }), hit: memoizable ? signature : hits.slice(),
		...(plan.hits === undefined ? {} : { hits: plan.hits }), weapon: plan.weapon, weaponShots: plan.weaponShots, chips: plan.chips
	}
}

/**
 * Capacité d'un ennemi (fiche 114) contre une case à `distance` de la case d'où il part : sa meilleure part (`reachPart`, la première à
 * égalité) sur ses options sans corps tué (`bodyOption` : mêmes items, moins de PT et de lancers, jamais plus) et sur les distances de tir
 * r de max(1, distance − PM de l'option) à distance + PM (inégalité triangulaire : une case de tir est à ses PM de son départ, jamais sur
 * la case visée), dans la portée de l'option. `less` PM de moins (entrave, fiche 143) : PM de l'option moins `less`, au moins 0. Mémoïsée par
 * option et distance de tir, puis par (distance, PM retirés). Fiche 144 : une option de saut ajoute la portée du saut à ses PM ; une option
 * d'attraction tire de 1 à r − 1, r la plus grande distance d'une case de tir dans la portée de l'attraction.
 */
export function reachOfOptions(options: readonly PreparedEnemy[]): EnemyReach {
	const parts = options.map(() => new Map<number, EnemyPart | null>())
	const byDistance = new Map<number, EnemyPart | null>()
	return (distance, less = 0) => {
		const key = distance * 64 + Math.min(63, Math.max(0, Math.floor(less)))
		let best = byDistance.get(key)
		if (best === undefined) {
			let found: EnemyPart | null = null
			options.forEach((option, i) => {
				const memo = parts[i]!
				// Saut (fiche 144) : ses cases de tir sont à ses PM plus la portée du saut de son départ (`ReachableCells.reach`).
				const mp = Math.max(0, option.zone.mp - Math.max(0, less)) + option.zone.reach - option.zone.mp
				let first = Math.max(1, distance - mp, option.minRange)
				let last = Math.min(distance + mp, option.maxRange)
				// Attraction (fiche 144) : d'une case de tir à r ≤ sa portée de moi, il m'amène à toute distance de 1 à r − 1, puis tire.
				if (option.pull !== null) {
					if (Math.max(1, distance - mp) > option.pull.maxRange) return
					first = Math.max(option.pull.minRange, option.minRange)
					last = Math.min(distance + mp, option.pull.maxRange) - 1
				}
				for (let r = first; r <= last; r++) {
					let part = memo.get(r)
					if (part === undefined) memo.set(r, part = reachPart(option, r))
					if (part !== null && part.damage > (found?.damage ?? 0)) found = part
				}
			})
			byDistance.set(key, best = found)
		}
		return best
	}
}

/**
 * Premier niveau d'éclaboussure possible pour une case de tir S à `distance` de ma case X : une case visée T à k de X est à
 * d(S, T) ∈ [d − k, d + k] (inégalité triangulaire), qui doit couper la portée de l'item. Null : aucun niveau possible.
 */
function reachableLevel(entry: PreparedSplash, info: ItemInfo, distance: number): SplashLevel | null {
	const gap = distance < info.minRange ? info.minRange - distance : distance > info.maxRange ? distance - info.maxRange : 0
	for (const level of entry.levels) {
		if (level.distance >= gap) return level
	}
	return null
}

/**
 * Meilleur plan des items `hit` (part de la carte, `EnemyThreat.hit`) avec `less` PT de moins (`withFewerTp`) : `pairOutcome` à PT réduits,
 * mémoïsé par (PT retirés, signature) ; un tableau (signature inexacte) est relu à chaque appel. À n'appeler qu'une fois la carte bâtie
 * (`hits` réécrits).
 */
export function fewerTpPlan(prepared: PreparedEnemy, hit: number | readonly boolean[], less: number): ShotPlan {
	if (typeof hit !== "number") {
		for (let i = 0; i < prepared.hits.length; i++) prepared.hits[i] = hit[i] === true
		return pairOutcome(prepared, less)?.plan ?? EMPTY_PLAN
	}
	let memo = prepared.fewer.get(less)
	if (memo === undefined) prepared.fewer.set(less, memo = new Map())
	let outcome = memo.get(hit)
	if (outcome === undefined) {
		hitsFromSignature(prepared, hit)
		memo.set(hit, outcome = pairOutcome(prepared, less))
	}
	return outcome?.plan ?? EMPTY_PLAN
}

/** Positions (`hits`, `weights`) des armes d'une option et de leurs niveaux d'éclaboussure, par option (lues à la première amputation). */
const weaponSlots = new WeakMap<PreparedEnemy, readonly number[]>()

/**
 * Items qui touchent `hit` (signature ou tableau, `EnemyThreat.hit`) sans les armes de l'option (`PreparedVariant.weapons`) ni leurs niveaux
 * d'éclaboussure : l'ennemi amputé (Sabre luisant, moteur `State.useWeapon` : `USE_INVALID_STATE`) ne tire que ses puces (`withFewerTp`).
 */
export function unarmedHitOf(prepared: PreparedEnemy, hit: number | readonly boolean[]): number | readonly boolean[] {
	let slots = weaponSlots.get(prepared)
	if (slots === undefined) {
		const weapons = new Set<number>()
		for (const variant of prepared.variants) for (const weapon of variant.weapons) weapons.add(weapon.index)
		const found = [...weapons]
		for (const entry of prepared.splash) if (weapons.has(entry.item)) for (const level of entry.levels) found.push(level.index)
		weaponSlots.set(prepared, slots = found)
	}
	if (typeof hit !== "number") {
		const kept = hit.slice()
		for (const slot of slots) kept[slot] = false
		return kept
	}
	let signature = hit
	for (const slot of slots) {
		const weight = prepared.weights[slot]!
		if (Math.floor(signature / weight) % 2 === 1) signature -= weight
	}
	return signature
}

/** Meilleur plan d'une signature, mémoïsé (`hits` réécrits d'après elle) ; seulement si la signature est exacte (`MAX_SIGNATURE_ITEMS`). */
export function outcomeOf(prepared: PreparedEnemy, signature: number): PairOutcome | null {
	if (signature === 0) return null
	let outcome = prepared.outcomes.get(signature)
	if (outcome === undefined) {
		hitsFromSignature(prepared, signature)
		outcome = pairOutcome(prepared)
		prepared.outcomes.set(signature, outcome)
	}
	return outcome
}

/** Case de la grille, mémoïsée pour la carte (`Field.cellFromXY` : null hors carte). */
export function cellAt(cells: Map<number, Cell | null>, x: number, y: number): Cell | null {
	const key = x * 4096 + y
	let cell = cells.get(key)
	if (cell === undefined) cells.set(key, cell = Field.cellFromXY(x, y))
	return cell
}

/** Case visée T d'un niveau d'éclaboussure (sur la carte, non obstacle) et ses coordonnées. */
interface AimedCell { readonly cell: Cell; readonly x: number; readonly y: number }

/**
 * Cases visées d'une carte (fiche 219), rangées avec sa mémoire des cases (`cells`) : par (zone d'effet, niveau, case X de la carte), les
 * cases T = X + décalage du niveau sur la carte et non obstacle, dans l'ordre des décalages ; praticabilité lue une fois par case (`free`).
 * Elles ne dépendent ni de la case de tir ni du tireur : une liste sert à toutes les paires (S, X) de tous les ennemis.
 */
interface AimMemo {
	readonly cells: Map<number, Cell | null>
	readonly free: Map<number, Cell | null>
	readonly aimed: Map<number, readonly AimedCell[]>
}
const aimMemos = new WeakMap<Map<number, Cell | null>, AimMemo>()

function aimMemoOf(cells: Map<number, Cell | null>): AimMemo {
	let memo = aimMemos.get(cells)
	if (memo === undefined) aimMemos.set(cells, memo = { cells, free: new Map(), aimed: new Map() })
	return memo
}

/** Case (x, y) si elle est sur la carte et praticable (`cell.obstacle`, accesseur facturé, lu une fois par carte) ; null sinon. */
function freeCellAt(memo: AimMemo, x: number, y: number): Cell | null {
	const key = x * 4096 + y
	let cell = memo.free.get(key)
	if (cell === undefined) {
		cell = cellAt(memo.cells, x, y)
		if (cell !== null && cell.obstacle) cell = null
		memo.free.set(key, cell)
	}
	return cell
}

/** Cases visées du niveau `level` d'un item de zone `area` autour de la case (tx, ty) : voir `AimMemo`. */
function aimedCells(memo: AimMemo, area: number, level: SplashLevel, tx: number, ty: number): readonly AimedCell[] {
	const key = (area * 16 + level.distance) * 16777216 + tx * 4096 + ty
	let found = memo.aimed.get(key)
	if (found === undefined) {
		const list: AimedCell[] = []
		for (const [dx, dy] of level.offsets) {
			const x = tx + dx
			const y = ty + dy
			const cell = freeCellAt(memo, x, y)
			if (cell !== null) list.push({ cell, x, y })
		}
		memo.aimed.set(key, found = list)
	}
	return found
}

/**
 * Majorant d'éclaboussure (`SplashHead`) des paires à `distance` dont les items directs qui touchent font la signature `direct` (exacte) :
 * chaque item de zone qui ne touche pas en direct à son meilleur niveau possible (`reachableLevel`), plan mémoïsé par signature
 * (`outcomeOf`) ; null si aucun niveau n'est possible. Mémoïsé par option (`PreparedEnemy.heads`, fiche 219) : les paires d'une même
 * distance et d'une même signature directe partagent leur majorant.
 */
function splashHead(prepared: PreparedEnemy, direct: number, distance: number): SplashHead | null {
	let memo = prepared.heads[distance]
	if (memo === undefined) prepared.heads[distance] = memo = new Map()
	let head = memo.get(direct)
	if (head === undefined) {
		const { infos, splash, weights } = prepared
		let optimistic = direct
		for (const entry of splash) {
			const level = Math.floor(direct / weights[entry.item]!) % 2 === 1 ? null : reachableLevel(entry, infos[entry.item]!, distance)
			if (level !== null) optimistic += weights[level.index]!
		}
		const top = optimistic === direct ? undefined : outcomeOf(prepared, optimistic)
		head = top === undefined ? null : { top: top === null ? Number.NEGATIVE_INFINITY : top.plan.damage }
		memo.set(direct, head)
	}
	return head
}

/**
 * Éclaboussure de la paire (S, X) : poids des niveaux qui touchent X, à ajouter à la signature directe `direct`. Pour chaque item
 * de zone qui ne touche pas X en direct, le premier niveau (distance croissante de T à X, facteur décroissant) où une case visée
 * T = X + décalage convient : sur la carte, non obstacle, et `provider.canHit(S, T)` (portée, motif, ligne de vue S → T si l'item
 * l'exige). Avant toute géométrie (signature exacte seulement) : la paire est d'abord majorée en mettant chaque item de zone à son
 * meilleur niveau possible (`reachableLevel`) ; −1 si ce majorant ne bat pas le meilleur plan connu (`floor`, et `tieWins` : à
 * dégâts égaux la paire gagne-t-elle ?), 0 sans aucune case visée examinée si le tir direct atteint déjà ce majorant (à dégâts
 * égaux, le plan direct est gardé). Sans signature exacte, `hits` des niveaux est réécrit. (fx, fy), (tx, ty) : coordonnées de S et X ;
 * `geometric` : le fournisseur s'il est géométrique (`canHitAt`, coordonnées de T connues), null sinon (`provider.canHit`). Cases T de
 * chaque niveau : celles de la carte (`aimedCells`, fiche 219), lues une fois pour toutes les paires ; mêmes T dans le même ordre, donc
 * mêmes appels à `canHit` et à `Field.lineOfSight`.
 */
function splashSignature(
	prepared: PreparedEnemy, direct: number, distance: number, from: Cell, fx: number, fy: number, tx: number, ty: number,
	provider: ShotCellsProvider, geometric: GeometricShotCells | null, aims: AimMemo, memoizable: boolean, floor: number,
	tieWins: boolean
): number {
	if (memoizable) {
		const head = splashHead(prepared, direct, distance)
		if (head === null) return 0
		if (head.top < floor || (head.top === floor && !tieWins)) return -1
		head.directWins ??= (outcomeOf(prepared, direct)?.plan.damage ?? 0) >= head.top
		if (head.directWins) return 0
	}
	const { items, infos, splash, weights, hits } = prepared
	const touches = (i: number): boolean => memoizable ? Math.floor(direct / weights[i]!) % 2 === 1 : hits[i]!
	let extra = 0
	for (const entry of splash) {
		for (const level of entry.levels) hits[level.index] = false
		if (touches(entry.item)) continue
		const item = items[entry.item]!
		const info = infos[entry.item]!
		const first = reachableLevel(entry, info, distance)
		if (first === null) continue
		// Fournisseur géométrique, item autre qu'un laser : `canHitAt` déroulé (portée, motif, ligne de vue), caractéristiques lues une fois.
		const plain = geometric !== null && !isLaser(info)
		const { minRange, maxRange, launchType, needsLos } = info
		const shaped = launchType !== LAUNCH_TYPE.CIRCLE
		search:
		for (const level of entry.levels) {
			if (level.distance < first.distance) continue
			for (const { cell, x, y } of aimedCells(aims, info.area!, level, tx, ty)) {
				let hit: boolean
				if (plain) {
					const dx = x - fx
					const dy = y - fy
					const away = Math.abs(dx) + Math.abs(dy)
					hit = away >= minRange && away <= maxRange && (!shaped || isCellInLaunchPattern(launchType, dx, dy)) &&
						(!needsLos || geometric!.visibleAt(from, fx, fy, cell, x, y, prepared.shooter))
				} else {
					hit = geometric !== null ? geometric.canHitAt(from, fx, fy, cell, x, y, item, prepared.shooter) : provider.canHit(from, cell, item, prepared.shooter)
				}
				if (hit) {
					extra += weights[level.index]!
					hits[level.index] = true
					break search
				}
			}
		}
	}
	return extra
}

/**
 * Meilleur plan de l'ennemi contre la case `target` : MAX sur ses cases de tir S (pas de somme entre cases),
 * sur ses configurations de force (boosts payés en PT) et sur ses armes (une seule par plan ; hors équipée,
 * elle coûte `WEAPON_SWAP_TP` PT). Hypothèse « se déplace puis tire tout » : un plan = une case S, pas de
 * tir-déplacement-tir. L'ennemi ne peut pas se tenir sur la case X (je l'occupe si j'y vais). Consomme
 * `budget.pairs` (une unité par paire réellement examinée) ; retourne "aborted" si le garde-fou est atteint
 * (calcul de la case abandonné).
 *
 * Économies sans changer le résultat : une case X hors de portée de toute case de tir est écartée sans
 * parcours (distance au départ de l'ennemi − PM > portée maximale) ; les cases de tir hors de toutes les portées
 * ne sont pas examinées ; le meilleur plan d'une paire ne dépend que de l'ensemble des items qui touchent
 * (signature) : calculé une fois par signature et par carte, une paire dont aucun item ne touche est écartée.
 * Avec `GeometricShotCells`, sans ligne de vue la signature ne dépend que de la distance (table par distance) et
 * des items à motif de lancer ≠ CIRCLE et des lasers (testés par paire) ; la ligne de vue n'est demandée que si un item `needsLos`
 * autre qu'un laser figure dans la signature (une fois par paire, comme avant).
 *
 * Arrêt anticipé : à chaque distance d, le plan de tous les items à portée est un majorant des dégâts de toute paire
 * à cette distance, et le plus grand plan de l'option (`topOf`, tous ses items directs touchent) majore chacun d'eux (ajouter un item ne
 * diminue jamais le plan exact). Les cases de tir sont lues une fois, dans l'ordre de `shotCells`. Premier rang, les cases dont le majorant
 * atteint ce plus grand plan : leur paire est examinée tout de suite, et dès que l'une l'atteint, le parcours s'arrête (aucune case ne fait
 * plus, aucune case d'indice plus petit n'en fait autant) sans lire ni ranger les cases suivantes. Sinon les autres cases, rangées par
 * distance, sont parcourues par majorant décroissant (ordre de `shotCells` à l'intérieur d'une distance) et le parcours s'arrête quand le
 * majorant restant est strictement inférieur au meilleur plan, ou, à majorant égal, une fois dépassé l'indice de la case retenue (une case
 * d'indice plus grand ne peut que l'égaler). Le gagnant est le premier maximum dans l'ordre de `shotCells` (à dégâts égaux, l'indice
 * d'origine le plus petit).
 *
 * Zone d'effet (`splashSignature`) : un item de zone qui ne touche pas X en direct menace X depuis S s'il peut être lancé sur une
 * case visée T dont la zone contient X (T non obstacle, portée et motif depuis S, ligne de vue S → T, pas S → X), aux dégâts ×
 * `areaFactor(d(T, X))` (moteur : `1 − 0,2 × distance`, Éclair sur une case voisine : × 0,8). Chaque niveau de distance est un item
 * de la signature ; le majorant par distance compte chaque item de zone à son meilleur niveau possible (portées élargies du plus
 * grand niveau) : l'arrêt anticipé reste exact. Les cases T ne sont examinées (lignes de vue comprises) que si ce majorant de la
 * paire bat le meilleur plan connu et dépasse le tir direct ; les cases T ne comptent pas dans `budget.pairs`.
 *
 * `floor` > 0 (autre option du même ennemi, `prepareOptions`) : dégâts déjà atteints par une option précédente, qui garde l'égalité ; seule
 * une paire qui fait STRICTEMENT plus est retenue (null sinon), et le parcours s'arrête dès que le majorant restant ne dépasse plus `floor`.
 */
export function bestThreat(
	prepared: PreparedEnemy,
	target: Cell,
	tx: number,
	ty: number,
	provider: ShotCellsProvider,
	budget: { pairs: number, max: number },
	cells: Map<number, Cell | null>,
	floor = 0
): EnemyThreat | null | "aborted" {
	const { enemy, variants, items, infos, hits, weights, outcomes, shotCells, sx, sy, buckets, distances, boundByDistance, shaped, lasers, splash } = prepared
	// Coordonnées : (tx, ty) celles de la case X, lues une fois par l'appelant ; celles des cases de tir et de la case de départ de l'ennemi
	// sont rangées (`sx`, `sy`, `shooter`).
	if (Math.abs(prepared.shooter.x - tx) + Math.abs(prepared.shooter.y - ty) - prepared.zone.reach > prepared.maxRange) {
		return null
	}
	const memoizable = weights.length <= MAX_SIGNATURE_ITEMS
	const fast = provider instanceof GeometricShotCells ? provider : null
	const geometric = memoizable ? fast : null
	const aims = splash.length > 0 ? aimMemoOf(cells) : null

	// Plancher d'une option précédente : un meilleur fictif d'indice -1, que l'égalité ne déloge pas.
	let best: ShotPlan = floor > 0 ? { ...EMPTY_PLAN, damage: floor } : EMPTY_PLAN
	let bestSwap = 0
	let bestVariant = 0
	let bestIndex = floor > 0 ? -1 : Number.POSITIVE_INFINITY
	let bestHit: number | readonly boolean[] = 0
	let aborted = false
	// Lit la paire (case de tir d'indice k, à `distance` de X) et la retient si elle fait mieux, ou autant d'un indice plus petit. Faux :
	// garde-fou de paires atteint.
	const read = (k: number, distance: number): boolean => {
		if (budget.pairs >= budget.max) {
			aborted = true
			return false
		}
		budget.pairs++
		const from = shotCells[k]!
		const fx = sx[k]!
		const fy = sy[k]!
		let signature = 0
		if (geometric !== null) {
			const dx = tx - fx
			const dy = ty - fy
			signature = prepared.plainByDistance[distance]!
			let sight = prepared.sightByDistance[distance]!
			for (const i of shaped) {
				const info = infos[i]!
				if (distance >= info.minRange && distance <= info.maxRange && isCellInLaunchPattern(info.launchType, dx, dy)) {
					if (info.needsLos) sight += weights[i]!
					else signature += weights[i]!
				}
			}
			if (sight > 0 && geometric.visibleAt(from, fx, fy, target, tx, ty, prepared.shooter)) {
				signature += sight
			}
			for (const i of lasers) {
				if (geometric.laser(fx, fy, dx, dy, infos[i]!)) signature += weights[i]!
			}
		} else if (provider.hitSignature !== undefined) {
			signature = provider.hitSignature(from, target, items, weights, hits, prepared.shooter)
		} else {
			for (let i = 0; i < items.length; i++) {
				const info = infos[i]!
				const hit = distance >= info.minRange && distance <= info.maxRange && provider.canHit(from, target, items[i]!, prepared.shooter)
				hits[i] = hit
				if (hit) {
					signature += weights[i]!
				}
			}
		}
		if (splash.length > 0) {
			const extra = splashSignature(prepared, signature, distance, from, fx, fy, tx, ty, provider, fast, aims!, memoizable, best.damage, k < bestIndex)
			if (extra < 0) {
				return true
			}
			signature += extra
		}
		if (signature === 0) {
			return true
		}
		let outcome: PairOutcome | null | undefined = memoizable ? outcomes.get(signature) : undefined
		if (outcome === undefined) {
			if (memoizable) {
				hitsFromSignature(prepared, signature)
			}
			outcome = pairOutcome(prepared)
			if (memoizable) {
				outcomes.set(signature, outcome)
			}
		}
		if (outcome !== null && (outcome.plan.damage > best.damage || (outcome.plan.damage === best.damage && k < bestIndex))) {
			best = outcome.plan
			bestSwap = outcome.swap
			bestVariant = outcome.variant
			bestIndex = k
			bestHit = memoizable ? signature : hits.slice()
		}
		return true
	}

	// Un seul parcours des cases de tir, dans l'ordre de `shotCells`. Premier rang (majorant de la distance au moins égal au plus grand plan
	// de l'option, `topOf`) : la paire est lue tout de suite, et le parcours s'arrête dès qu'une paire atteint ce plus grand plan. Les autres
	// cases sont rangées par distance (ordre de `shotCells` conservé), sans celles dont le majorant ne dépasse pas le plancher.
	const top = topOf(prepared)
	const minRange = prepared.minRange
	const maxRange = prepared.maxRange
	const count = sx.length
	let reached = false
	distances.length = 0
	for (let k = 0; k < count; k++) {
		const distance = Math.abs(sx[k]! - tx) + Math.abs(sy[k]! - ty)
		if (distance === 0 || distance < minRange || distance > maxRange) {
			continue
		}
		const bound = boundByDistance[distance] ?? distanceInfo(prepared, distance)
		if (bound <= floor) {
			continue
		}
		if (bound >= top) {
			// Au majorant déjà atteint, une case d'indice plus grand que la retenue ne peut que l'égaler : sans effet.
			if (best.damage >= bound && k > bestIndex) {
				continue
			}
			if (!read(k, distance)) {
				break
			}
			if (bestIndex === k && best.damage >= top) {
				reached = true
				break
			}
			continue
		}
		let bucket = buckets[distance]
		if (bucket === undefined) {
			bucket = []
			buckets[distance] = bucket
		}
		if (bucket.length === 0) {
			let at = distances.length
			distances.push(distance)
			while (at > 0 && boundByDistance[distances[at - 1]!]! < bound) {
				distances[at] = distances[at - 1]!
				at--
			}
			distances[at] = distance
		}
		bucket.push(k)
	}

	// Cases rangées : par majorant décroissant, tant qu'une paire peut encore faire mieux.
	if (!reached && !aborted) {
		scan:
		for (const distance of distances) {
			const bound = boundByDistance[distance]!
			if (bound < best.damage) {
				break
			}
			for (const k of buckets[distance]!) {
				// Au majorant déjà atteint, une case d'indice plus grand que la retenue ne peut que l'égaler : sans effet.
				if (best.damage >= bound && k > bestIndex) {
					break
				}
				if (!read(k, distance)) {
					break scan
				}
			}
		}
	}
	for (const distance of distances) {
		buckets[distance]!.length = 0
	}
	if (aborted) {
		return "aborted"
	}
	if (bestIndex === Number.POSITIVE_INFINITY || bestIndex < 0) {
		return null
	}
	return {
		enemyId: enemy.id,
		name: enemy.name,
		damage: best.damage,
		shotCell: shotCells[bestIndex]!,
		weapon: best.weapon,
		weaponShots: best.weaponShots,
		chips: best.chips,
		swapTp: best.weapon === null ? 0 : bestSwap,
		boostTp: variants[bestVariant]!.boostTp,
		strengthGain: variants[bestVariant]!.strengthGain,
		tpGain: variants[bestVariant]!.tpGain,
		...(prepared.mpGain === 0 ? {} : { mpGain: prepared.mpGain }), ...(prepared.leap === null ? {} : { leap: prepared.leap.chip.id }),
		...(prepared.killed === null ? {} : { killed: prepared.killed.id, killTp: variants[bestVariant]!.killTp }),
		...(best.later === undefined ? {} : { later: best.later }),
		hit: bestHit,
		...(best.hits === undefined ? {} : { hits: best.hits }),
		...(prepared.countKey === "" ? {} : { countKey: prepared.countKey })
	}
}
