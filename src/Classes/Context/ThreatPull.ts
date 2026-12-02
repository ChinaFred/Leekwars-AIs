// @version:5.8
// file version: 1
import { isCellInLaunchPattern } from "./LaunchPattern.js"
import { pullDirections } from "./Movement.js"
import { GeometricShotCells } from "./GeometricShotCells.js"
import { cellAt, distanceInfo, outcomeOf, pairOutcome } from "./ThreatOutcome.js"
import { MAX_SIGNATURE_ITEMS, type PairOutcome, type PreparedEnemy } from "./ThreatPrepared.js"
import type { EnemyThreat, ShotCellsProvider } from "./ThreatTypes.js"

/**
 * Carte de danger : attraction ennemie vers ma case (fiche 144, option `PreparedEnemy.pull`, Grappin). Moteur relu (`Map.getFirstEntity`,
 * `getAttractLastAvailableCell`, `State.useChip`) : depuis sa case de tir S, la puce prend la première entité de la ligne (portée de l'item,
 * cases libres avant elle) et la fait glisser vers la case visée T, entre elle et lui ; les cases entre nous sont libres, j'arrive donc sur T.
 * Sur ma case X : pour chaque direction que son motif permet, les cases C1, C2… de X vers lui ; Cn (à n pas, distance m dans la portée de
 * l'attraction) est une case de tir de sa zone si C1…Cn−1 sont libres (ni obstacle, ni entité autre que moi, lui et ses corps retirés) ; il
 * m'amène sur Cn−j (j pas de lui, distance ≥ portée min, 1 ≤ j < n) et tire de S, PT de l'attraction payés (configurations de l'option).
 */

/** Occupation des cases d'une carte (`cells` de `buildThreatMap`) : id de l'entité, −1 libre, −2 hors carte ou obstacle ; lue une fois. */
const occupancy = new WeakMap<Map<number, Cell | null>, Map<number, number>>()
function occupantAt(cells: Map<number, Cell | null>, x: number, y: number): number {
	let known = occupancy.get(cells)
	if (known === undefined) occupancy.set(cells, known = new Map())
	const key = x * 4096 + y
	let found = known.get(key)
	if (found === undefined) {
		const cell = cellAt(cells, x, y)
		found = cell === null || cell.obstacle ? -2 : cell.entity === null ? -1 : cell.entity.id
		known.set(key, found)
	}
	return found
}

/** Cases de tir d'une option (clés), bâties une fois par objet option (une option à PM réduits en a moins). */
const shotKeys = new WeakMap<PreparedEnemy, ReadonlySet<number>>()
function shotKeysOf(option: PreparedEnemy): ReadonlySet<number> {
	let keys = shotKeys.get(option)
	if (keys === undefined) {
		const set = new Set<number>()
		for (let k = 0; k < option.sx.length; k++) set.add(option.sx[k]! * 4096 + option.sy[k]!)
		shotKeys.set(option, keys = set)
	}
	return keys
}

/** Meilleur plan d'une ligne libre, par (direction, pas) : sur une ligne droite libre, la vue est acquise (moteur : seules ses cases comptent). */
const lineOutcomes = new WeakMap<PreparedEnemy, Map<number, { outcome: PairOutcome | null; signature: number | readonly boolean[] }>>()

/** Signature des items qui touchent A depuis S (tir direct, comme `bestThreat`) ; `clear` : ligne droite libre, vue acquise. */
function signatureOf(
	option: PreparedEnemy, from: Cell, fx: number, fy: number, to: Cell, ax: number, ay: number, provider: ShotCellsProvider, clear: boolean
): number | readonly boolean[] {
	const { infos, items, weights, hits, shaped, lasers } = option
	const distance = Math.abs(ax - fx) + Math.abs(ay - fy)
	const dx = ax - fx
	const dy = ay - fy
	if (weights.length <= MAX_SIGNATURE_ITEMS && provider instanceof GeometricShotCells) {
		if (option.boundByDistance[distance] === undefined) distanceInfo(option, distance)
		let signature = option.plainByDistance[distance]!
		let sight = option.sightByDistance[distance]!
		for (const i of shaped) {
			const info = infos[i]!
			if (distance >= info.minRange && distance <= info.maxRange && isCellInLaunchPattern(info.launchType, dx, dy)) {
				if (info.needsLos) sight += weights[i]!
				else signature += weights[i]!
			}
		}
		if (sight > 0 && (clear || provider.visibleAt(from, fx, fy, to, ax, ay, option.shooter))) signature += sight
		for (const i of lasers) if (provider.laser(fx, fy, dx, dy, infos[i]!)) signature += weights[i]!
		return signature
	}
	if (weights.length <= MAX_SIGNATURE_ITEMS && provider.hitSignature !== undefined) return provider.hitSignature(from, to, items, weights, hits, option.shooter)
	let signature = 0
	for (let i = 0; i < items.length; i++) {
		const info = infos[i]!
		hits[i] = distance >= info.minRange && distance <= info.maxRange && provider.canHit(from, to, items[i]!, option.shooter)
		if (hits[i]) signature += weights[i]!
	}
	for (let i = items.length; i < hits.length; i++) hits[i] = false
	return weights.length <= MAX_SIGNATURE_ITEMS ? signature : hits.slice()
}

function outcomeFor(option: PreparedEnemy, signature: number | readonly boolean[]): PairOutcome | null {
	if (typeof signature === "number") return outcomeOf(option, signature)
	for (let i = 0; i < option.hits.length; i++) option.hits[i] = signature[i] === true
	return pairOutcome(option)
}

/**
 * Part de l'option d'attraction `option` sur ma case X (tx, ty) : son meilleur plan sur ma case d'arrivée (voir l'en-tête), plus grand que
 * `floor` (null sinon) ; `ownerId` : l'entité de la carte (moi). Une case de tir examinée compte une paire (`budget`).
 */
export function pullThreat(
	option: PreparedEnemy, target: Cell, tx: number, ty: number, provider: ShotCellsProvider, budget: { pairs: number, max: number },
	cells: Map<number, Cell | null>, ownerId: number, floor = 0
): EnemyThreat | null | "aborted" {
	const pull = option.pull
	if (pull === null) return null
	const shooter = option.shooter
	if (Math.abs(shooter.x - tx) + Math.abs(shooter.y - ty) - option.zone.reach > pull.maxRange) return null
	const keys = shotKeysOf(option)
	const removed = option.removed
	const passable = (id: number): boolean => id === -1 || id === ownerId || id === shooter.id || removed.some((body) => body.id === id)
	let memo = lineOutcomes.get(option)
	if (memo === undefined) lineOutcomes.set(option, memo = new Map())
	let best: { outcome: PairOutcome; signature: number | readonly boolean[]; from: Cell; to: Cell } | null = null
	let bestDamage = floor
	const geometric = provider instanceof GeometricShotCells
	const directions = pullDirections(pull)
	for (let d = 0; d < directions.length; d++) {
		const [ux, uy] = directions[d]!
		const unit = Math.abs(ux) + Math.abs(uy)
		const straight = unit === 1
		// Cases de X vers lui, jusqu'à la portée de l'attraction ; la première case bloquée arrête la ligne.
		const line: Array<{ cell: Cell; x: number; y: number }> = []
		for (let n = 1; n * unit <= pull.maxRange; n++) {
			const x = tx + n * ux
			const y = ty + n * uy
			const occupant = occupantAt(cells, x, y)
			if (occupant === -2) break
			const cell = cellAt(cells, x, y)!
			line.push({ cell, x, y })
			if (n >= 2 && n * unit >= pull.minRange && keys.has(x * 4096 + y)) {
				if (budget.pairs >= budget.max) return "aborted"
				budget.pairs++
				const from = line[n - 1]!
				for (let j = 1; j < n; j++) {
					if (j * unit < pull.minRange) continue
					const to = j === n ? null : line[n - 1 - j]!
					if (to === null) continue
					let read = straight && geometric ? memo.get(d * 64 + j) : undefined
					if (read === undefined) {
						const signature = signatureOf(option, from.cell, from.x, from.y, to.cell, to.x, to.y, provider, straight)
						read = { outcome: outcomeFor(option, signature), signature }
						if (straight && geometric) memo.set(d * 64 + j, read)
					}
					if (read.outcome !== null && read.outcome.plan.damage > bestDamage) {
						bestDamage = read.outcome.plan.damage
						best = { outcome: read.outcome, signature: read.signature, from: from.cell, to: to.cell }
					}
				}
			}
			if (!passable(occupant)) break
		}
	}
	if (best === null) return null
	const { plan, swap, variant } = best.outcome
	const chosen = option.variants[variant]!
	return {
		enemyId: option.enemy.id, name: option.enemy.name, damage: plan.damage, shotCell: best.from, weapon: plan.weapon, weaponShots: plan.weaponShots,
		chips: plan.chips, swapTp: plan.weapon === null ? 0 : swap, boostTp: chosen.boostTp, strengthGain: chosen.strengthGain, tpGain: chosen.tpGain,
		pull: pull.chip.id, pulled: best.to, ...(plan.later === undefined ? {} : { later: plan.later }), hit: best.signature,
		...(plan.hits === undefined ? {} : { hits: plan.hits }), ...(option.countKey === "" ? {} : { countKey: option.countKey })
	}
}
