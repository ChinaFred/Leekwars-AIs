// @version:5.8
// file version: 1
import { cutOperations, logSearchCut } from "../../Toolbox/Logger.js"
import { isLaser } from "./LaserLine.js"
import { isCellInLaunchPattern } from "./LaunchPattern.js"
import { MOVE_NEIGHBOR_OFFSETS } from "./ReachableCells.js"
import { GeometricShotCells, laserOwnCell } from "./GeometricShotCells.js"
import { ThreatMap } from "./ThreatMapView.js"
import { logPrepareCuts, prepareOptions } from "./ThreatOptions.js"
import { pairOutcome } from "./ThreatOutcome.js"
import { MAX_SIGNATURE_ITEMS, PairOutcome, PrepareCuts, PreparedEnemy } from "./ThreatPrepared.js"
import {
	cellKey, EnemyThreat, MAX_TARGET_ZONE_PAIRS, operationsCeiling, overCeiling, ShotCellsProvider, TARGET_ZONE_OPERATIONS_FRACTION,
	TargetZoneOptions, ThreatCell, ThreatEnemy
} from "./ThreatTypes.js"

/** Zone visée : cases qu'un ennemi peut toucher, atteignables par moi ou non (`buildTargetZone`) (fiche 216). */

/** Classe d'un décalage (dx, dy) entre case de tir et case visée : les trois cas de `isCellInLaunchPattern`. */
const OFFSET_LINE = 0
const OFFSET_DIAGONAL = 1
const OFFSET_OTHER = 2

/** Un ennemi préparé pour la zone visée : index de ses cases de tir et bornes de dégâts par décalage. */
interface ZoneEnemy {
	readonly prepared: PreparedEnemy
	/** Portée maximale entière de ses items : profondeur du parcours en largeur, taille des tables. */
	readonly range: number
	/** Point de la grille (clé `x * 4096 + y`) → une case de tir à distance de Manhattan minimale (≤ `range`). */
	readonly nearest: Map<number, Cell>
	/** Cases de tir par ligne (y), colonne (x) et diagonales (x − y, x + y), dans l'ordre de `shotCells`. */
	readonly rows: Map<number, Cell[]>
	readonly columns: Map<number, Cell[]>
	readonly descending: Map<number, Cell[]>
	readonly ascending: Map<number, Cell[]>
	/**
	 * `bound[classe][d]` : dégâts du meilleur plan si TOUS les items que la distance d (et, si le fournisseur
	 * l'applique, le motif de lancer de la classe) autorise touchent ; 0 si la classe n'existe pas à cette distance.
	 * Une paire réelle de cette classe et de cette distance ne fait jamais plus (voir `zoneThreat`).
	 */
	readonly bound: readonly number[][]
	/** `reach[classe][d]` : maximum de `bound[classe]` sur les distances ≥ d. */
	readonly reach: readonly number[][]
}

/** Meilleur plan pour les items marqués dans `prepared.hits`, de signature `signature` (mémo par signature). */
function signatureOutcome(prepared: PreparedEnemy, signature: number): PairOutcome | null {
	if (signature === 0) {
		return null
	}
	if (prepared.items.length > MAX_SIGNATURE_ITEMS) {
		return pairOutcome(prepared)
	}
	let outcome = prepared.outcomes.get(signature)
	if (outcome === undefined) {
		outcome = pairOutcome(prepared)
		prepared.outcomes.set(signature, outcome)
	}
	return outcome
}

function appendTo(index: Map<number, Cell[]>, key: number, cell: Cell): void {
	const list = index.get(key)
	if (list === undefined) {
		index.set(key, [cell])
	} else {
		list.push(cell)
	}
}

function prepareZone(prepared: PreparedEnemy, patterns: boolean): ZoneEnemy {
	const { infos, hits, weights } = prepared
	const range = Math.floor(prepared.maxRange)
	const bound: number[][] = []
	const reach: number[][] = []
	for (let offset = OFFSET_LINE; offset <= OFFSET_OTHER; offset++) {
		const damages: number[] = [0]
		for (let distance = 1; distance <= range; distance++) {
			// Décalage représentatif de la classe à cette distance : (d, 0), (d/2, d/2) ou (d − 1, 1).
			let dx = distance
			let dy = 0
			let exists = true
			if (offset === OFFSET_DIAGONAL) {
				dx = distance / 2
				dy = dx
				exists = distance % 2 === 0
			} else if (offset === OFFSET_OTHER) {
				dx = distance - 1
				dy = 1
				exists = distance >= 3
			}
			let signature = 0
			if (exists) {
				for (let i = 0; i < infos.length; i++) {
					const info = infos[i]!
					// Laser de portée min 0 : sa colonne vers +y est dans la classe des lignes quel que soit son motif (`laserOwnCell`).
					const hit = distance >= info.minRange && distance <= info.maxRange && (!patterns ||
						isCellInLaunchPattern(info.launchType, dx, dy) || (offset === OFFSET_LINE && isLaser(info) && laserOwnCell(info, 0, distance)))
					hits[i] = hit
					if (hit) {
						signature += weights[i]!
					}
				}
			}
			damages.push(signatureOutcome(prepared, signature)?.plan.damage ?? 0)
		}
		const best = damages.slice()
		for (let distance = range - 1; distance >= 0; distance--) {
			best[distance] = Math.max(best[distance]!, best[distance + 1]!)
		}
		bound.push(damages)
		reach.push(best)
	}
	const zone: ZoneEnemy = {
		prepared, range, nearest: new Map(), rows: new Map(), columns: new Map(), descending: new Map(), ascending: new Map(),
		bound, reach
	}
	for (const cell of prepared.shotCells) {
		appendTo(zone.rows, cell.y, cell)
		appendTo(zone.columns, cell.x, cell)
		appendTo(zone.descending, cell.x - cell.y, cell)
		appendTo(zone.ascending, cell.x + cell.y, cell)
	}
	return zone
}

/** Meilleure paire trouvée pour une case visée (réutilisé d'une liste de cases de tir à l'autre). */
interface ZoneSearch {
	damage: number
	outcome: PairOutcome | null
	cell: Cell | null
}

/**
 * Examine les cases de tir de `shots` contre `target` et garde dans `search` la première strictement meilleure.
 * `only` ≥ 0 : seules les paires de cette classe de décalage comptent. Une paire dont la borne ne dépasse pas les
 * dégâts déjà trouvés n'est pas testée (ni portée, ni motif, ni ligne de vue). S'arrête dès que `goal` est atteint.
 * Chaque case de tir lue consomme `budget.pairs` ; retourne false si le garde-fou est atteint.
 */
function scanShots(
	zone: ZoneEnemy,
	shots: readonly Cell[] | undefined,
	only: number,
	goal: number,
	target: Cell,
	provider: ShotCellsProvider,
	budget: { pairs: number, max: number },
	search: ZoneSearch
): boolean {
	if (shots === undefined) {
		return true
	}
	const { prepared, range, bound } = zone
	const { items, infos, hits, weights } = prepared
	for (const from of shots) {
		if (search.damage >= goal) {
			return true
		}
		if (budget.pairs >= budget.max) {
			return false
		}
		budget.pairs++
		const dx = Math.abs(from.x - target.x)
		const dy = Math.abs(from.y - target.y)
		const distance = dx + dy
		if (distance === 0 || distance > range) {
			continue
		}
		const offset = dx === 0 || dy === 0 ? OFFSET_LINE : dx === dy ? OFFSET_DIAGONAL : OFFSET_OTHER
		if ((only >= 0 && offset !== only) || bound[offset]![distance]! <= search.damage) {
			continue
		}
		let signature = 0
		if (provider.hitSignature !== undefined) {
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
		const outcome = signatureOutcome(prepared, signature)
		if (outcome !== null && outcome.plan.damage > search.damage) {
			search.damage = outcome.plan.damage
			search.outcome = outcome
			search.cell = from
		}
	}
	return true
}

/**
 * Cases de tir à distance de Manhattan ≤ `radius` de `target`, sans parcourir les autres : points communs au losange
 * de rayon `radius` autour de `target` et au losange de rayon PM autour du départ de l'ennemi (toute case de tir y
 * est : son coût en PM est au moins sa distance au départ), gardés s'ils sont une case de tir (`nearest` la rend
 * alors elle-même).
 */
function shotsWithin(zone: ZoneEnemy, target: Cell, radius: number): Cell[] {
	const origin = zone.prepared.zone.startCell
	const mp = zone.prepared.zone.mp
	const nearest = zone.nearest
	const shots: Cell[] = []
	const lastX = Math.min(origin.x + mp, target.x + radius)
	for (let x = Math.max(origin.x - mp, target.x - radius); x <= lastX; x++) {
		const mine = radius - Math.abs(x - target.x)
		const theirs = mp - Math.abs(x - origin.x)
		const lastY = Math.min(origin.y + theirs, target.y + mine)
		for (let y = Math.max(origin.y - theirs, target.y - mine); y <= lastY; y++) {
			const shot = nearest.get(x * 4096 + y)
			if (shot !== undefined && shot.x === x && shot.y === y) {
				shots.push(shot)
			}
		}
	}
	return shots
}

/**
 * Meilleur plan de l'ennemi contre `target` pour la zone visée : MÊMES dégâts que `bestThreat` (maximum sur toutes ses
 * cases de tir), en n'examinant que quelques paires. Le plan d'une paire est le maximum exact (`planShots`) sur les
 * items qui touchent : ajouter un item qui touche ne le diminue jamais. Les dégâts d'une paire sont donc bornés par
 * `bound[classe][distance]`, et ceux de toute case de tir par `reach[classe][d]`, d étant la distance de `target` à
 * la case de tir la plus proche. Ordre : la case de tir la plus proche, puis — seulement si leur borne dépasse ce qui
 * est déjà trouvé — les cases de tir alignées (ligne et colonne de `target`), celles de ses diagonales, enfin les
 * autres, limitées à la distance où leur borne dépasse encore ce qui est trouvé (`shotsWithin`) ; arrêt dès que la
 * borne restante est atteinte. Terrain dégagé : une paire par case.
 *
 * Seule différence avec `bestThreat` : à dégâts égaux, la case de tir (et le plan) retenue est la première trouvée
 * dans cet ordre, pas la moins coûteuse en PM. null : hors de portée de toute case de tir ou aucun plan à dégâts ;
 * "aborted" : garde-fou de paires atteint.
 */
function zoneThreat(
	zone: ZoneEnemy,
	target: Cell,
	provider: ShotCellsProvider,
	budget: { pairs: number, max: number }
): EnemyThreat | null | "aborted" {
	const near = zone.nearest.get(cellKey(target))
	if (near === undefined) {
		return null
	}
	const { rows, columns, descending, ascending, reach } = zone
	const x = target.x
	const y = target.y
	// L'ennemi ne tire pas depuis `target` : la case de tir la plus proche est au moins à 1.
	const distance = Math.max(1, Math.abs(near.x - x) + Math.abs(near.y - y))
	if (distance > zone.range) {
		return null
	}
	const row = rows.get(y)
	const column = columns.get(x)
	const down = descending.get(x - y)
	const up = ascending.get(x + y)
	const lineGoal = row === undefined && column === undefined ? 0 : reach[OFFSET_LINE]![distance]!
	const diagonalGoal = down === undefined && up === undefined ? 0 : reach[OFFSET_DIAGONAL]![distance]!
	const otherGoal = reach[OFFSET_OTHER]![distance]!
	const search: ZoneSearch = { damage: 0, outcome: null, cell: null }
	let complete = scanShots(zone, [near], -1, Math.max(lineGoal, diagonalGoal, otherGoal), target, provider, budget, search) &&
		scanShots(zone, row, OFFSET_LINE, lineGoal, target, provider, budget, search) &&
		scanShots(zone, column, OFFSET_LINE, lineGoal, target, provider, budget, search) &&
		scanShots(zone, down, OFFSET_DIAGONAL, diagonalGoal, target, provider, budget, search) &&
		scanShots(zone, up, OFFSET_DIAGONAL, diagonalGoal, target, provider, budget, search)
	if (complete && search.damage < otherGoal) {
		// Plus grande distance où une case de tir non alignée peut encore faire mieux (elle existe : otherGoal > trouvé).
		const others = zone.bound[OFFSET_OTHER]!
		let radius = zone.range
		while (others[radius]! <= search.damage) {
			radius--
		}
		complete = scanShots(zone, shotsWithin(zone, target, radius), OFFSET_OTHER, otherGoal, target, provider, budget, search)
	}
	if (!complete) {
		return "aborted"
	}
	const outcome = search.outcome
	if (outcome === null || search.cell === null) {
		return null
	}
	const { enemy, variants } = zone.prepared
	const variant = variants[outcome.variant]!
	return {
		enemyId: enemy.id,
		name: enemy.name,
		damage: outcome.plan.damage,
		shotCell: search.cell,
		weapon: outcome.plan.weapon,
		weaponShots: outcome.plan.weaponShots,
		chips: outcome.plan.chips,
		swapTp: outcome.plan.weapon === null ? 0 : outcome.swap,
		boostTp: variant.boostTp,
		strengthGain: variant.strengthGain,
		tpGain: variant.tpGain,
		...(zone.prepared.mpGain === 0 ? {} : { mpGain: zone.prepared.mpGain }),
		...(outcome.plan.later === undefined ? {} : { later: outcome.plan.later }),
		...(outcome.plan.hits === undefined ? {} : { hits: outcome.plan.hits })
	}
}

/**
 * Zone visée : toutes les cases qu'au moins un ennemi peut toucher à son prochain tour, que je puisse les atteindre
 * ou non, avec le modèle de la carte de danger (« si j'étais sur cette case ») au tir DIRECT seulement : sans l'éclaboussure
 * des items de zone (`prepareOptions(…, false)`), sauf sur les cases reprises de `known` ; voir `zoneThreat` (un ennemi à puce de PM :
 * la meilleure de ses options). Les cases à danger nul ne
 * sont pas retenues. Le planificateur ne la lit pas (affichage).
 *
 * Candidates : par ennemi, un parcours en largeur sur les coordonnées (obstacles et bords traversés : seule la
 * distance de Manhattan compte) depuis toutes ses cases de tir, jusqu'à sa portée maximale ; il donne à chaque point
 * une case de tir la plus proche. Une candidate est un point atteint qui est une case non-obstacle
 * (`Field.cellFromXY`, un appel par point, partagé entre ennemis) ; la case d'une entité (ennemi compris) le reste.
 * Elles sont évaluées de la plus proche de `me` à la plus lointaine : une troncature garde le voisinage.
 * `mpCost` vaut -1 hors des cases de `options.known`.
 *
 * Bornes propres : `MAX_TARGET_ZONE_PAIRS` (ou `maxPairs`) et `TARGET_ZONE_OPERATIONS_FRACTION` ; au-delà, `truncated`
 * (cases non évaluées absentes). `candidateCells` compte les candidates, `evaluatedCells` celles évaluées.
 */
export function buildTargetZone(
	me: Pick<Entity, "id" | "cell"> & { readonly summoned?: boolean },
	enemies: readonly ThreatEnemy[],
	turn: number,
	options: TargetZoneOptions = {}
): ThreatMap {
	const metered = typeof System !== "undefined" && Number.isFinite(System.operations)
	const startOperations = metered ? System.operations : 0
	const provider = options.provider ?? new GeometricShotCells()
	const budget = { pairs: 0, max: options.maxPairs ?? MAX_TARGET_ZONE_PAIRS }
	const ceiling = operationsCeiling(TARGET_ZONE_OPERATIONS_FRACTION)
	const known = options.known ?? null
	// Options de chaque ennemi (puces de PM, `prepareOptions`) : une zone par option, la part de l'ennemi est la meilleure.
	const byEnemy: ZoneEnemy[][] = []
	let inputsTruncated = false
	let truncated = false
	/** Plafond qui coupe (vide : pas de coupure, ou portée infinie, entrée non gérée et non plafond). */
	let cause = ""
	const cuts: PrepareCuts = { weapons: 0, boosts: 0 }
	for (const enemy of enemies) {
		const item = prepareOptions(enemy, cuts, me.summoned === true, me.id, false)
		inputsTruncated = inputsTruncated || enemy.reachable.truncated || item.some((option) => option.zone.truncated)
		if (item.length === 0) {
			continue
		}
		if (!Number.isFinite(item[0]!.maxRange)) {
			truncated = true
			continue
		}
		byEnemy.push(item.map((option) => prepareZone(option, provider.launchPatterns === true)))
	}
	const zones = byEnemy.flat()
	logPrepareCuts("zone visée", cuts)

	// Candidates rangées par distance à ma case (anneaux) : pas de tri, ordre stable.
	const rings: Cell[][] = []
	const cells = new Map<number, Cell | null>()
	let candidateCells = 0
	const visit = (x: number, y: number, key: number, found: Cell | null): void => {
		if (cells.has(key)) {
			return
		}
		const cell = found ?? Field.cellFromXY(x, y)
		if (cell === null || cell.obstacle) {
			cells.set(key, null)
			return
		}
		cells.set(key, cell)
		const distance = Math.abs(cell.x - me.cell.x) + Math.abs(cell.y - me.cell.y)
		const ring = rings[distance]
		if (ring === undefined) {
			rings[distance] = [cell]
		} else {
			ring.push(cell)
		}
		candidateCells++
	}
	spreading:
	for (const zone of zones) {
		const nearest = zone.nearest
		let xs: number[] = []
		let ys: number[] = []
		let sources: Cell[] = []
		for (const shot of zone.prepared.shotCells) {
			const key = cellKey(shot)
			nearest.set(key, shot)
			visit(shot.x, shot.y, key, shot)
			xs.push(shot.x)
			ys.push(shot.y)
			sources.push(shot)
		}
		for (let depth = 1; depth <= zone.range; depth++) {
			if (overCeiling(ceiling)) {
				truncated = true
				cause = "operations ceiling (spreading)"
				break spreading
			}
			const nextXs: number[] = []
			const nextYs: number[] = []
			const nextSources: Cell[] = []
			for (let i = 0; i < xs.length; i++) {
				const source = sources[i]!
				for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
					const x = xs[i]! + dx
					const y = ys[i]! + dy
					const key = x * 4096 + y
					if (nearest.has(key)) {
						continue
					}
					nearest.set(key, source)
					visit(x, y, key, null)
					nextXs.push(x)
					nextYs.push(y)
					nextSources.push(source)
				}
			}
			xs = nextXs
			ys = nextYs
			sources = nextSources
		}
	}

	// Un parcours interrompu laisse des `nearest` incomplets : plus aucune case n'est calculée (les connues restent).
	const byKey = new Map<number, ThreatCell>()
	let evaluatedCells = 0
	evaluation:
	for (const ring of rings) {
		if (ring === undefined) {
			continue
		}
		for (const cell of ring) {
			const reused = known === null ? null : known.entryAt(cell)
			if (reused !== null) {
				evaluatedCells++
				if (reused.danger > 0) {
					byKey.set(cellKey(cell), reused)
				}
				continue
			}
			if (truncated || overCeiling(ceiling)) {
				if (!truncated) cause = "operations ceiling"
				truncated = true
				break evaluation
			}
			let danger = 0
			const breakdown: EnemyThreat[] = []
			for (const options of byEnemy) {
				let best: EnemyThreat | null = null
				for (const zone of options) {
					const threat = zoneThreat(zone, cell, provider, budget)
					if (threat === "aborted") {
						truncated = true
						cause = "pairs cap"
						break evaluation
					}
					if (threat !== null && (best === null || threat.damage > best.damage)) best = threat
				}
				if (best !== null) {
					danger += best.damage
					breakdown.push(best)
				}
			}
			evaluatedCells++
			if (danger > 0) {
				byKey.set(cellKey(cell), { cell, mpCost: -1, danger, breakdown })
			}
		}
	}
	if (cause !== "") {
		logSearchCut("zone visée", cause, `${cutOperations()} paires=${budget.pairs}/${budget.max} cases=${evaluatedCells}/${candidateCells}`)
	}
	return new ThreatMap(me.id, turn, byKey, {
		truncated,
		inputsTruncated,
		enemyCount: enemies.length,
		pairsEvaluated: budget.pairs,
		lineOfSightCalls: provider.lineOfSightCalls ?? 0,
		candidateCells,
		evaluatedCells,
		operations: metered ? System.operations - startOperations : null
	})
}
