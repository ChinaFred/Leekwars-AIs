// @version:5.8
// file version: 9
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { MOVE_NEIGHBOR_OFFSETS } from "../Context/ReachableCells.js"
import { toCandidate } from "../Context/ShotPlan.js"
import { cutOperations, log, LOG_CONTEXT, logSearchCut } from "../../Toolbox/Logger.js"
import { STAGNATION_TURNS } from "../Context/StagnationTracker.js"
import { searchGlobalCap } from "./ExecutionBudget.js"
import { Budget, Skipped, TacticalPlan, TacticalPreparation, NATIVE_CELLS_LIMIT, key, validCost } from "./TacticalTypes.js"
import { PASSIVE_DANGER_LIFE_FRACTION } from "./TacticalScore.js"

/**
 * Sortie de stagnation : au plus 613 cases explorées (toute la carte) et un arrêt facultatif en part de
 * `System.maxOperations` depuis son entrée : `STAGNATION_ROUTE` (10 %) par tour bloqué (le premier tour où la sortie
 * agit compte 1), au plus `STAGNATION_ROUTE_MAX` (45 %), et jamais au-delà du plafond global de recherche (`searchGlobalCap()`, réserve des plans d'alliés déduite). Combat
 * 54994953 : 2 % arrêtaient la recherche à chaque tour (61 tours immobiles à distance 25). Coût réel du BFS non mesuré.
 */
const STAGNATION_ROUTE_CELLS = 613

/** Part des opérations permise à la recherche de route après `turns` tours sans progrès (voir ci-dessus). */
export function stagnationRouteFraction(turns: number): number {
	return Math.min(OPS_BUDGET.STAGNATION_ROUTE * Math.max(1, turns - STAGNATION_TURNS + 1), OPS_BUDGET.STAGNATION_ROUTE_MAX)
}

/** Case candidate de la sortie : distance (de marche, ou Manhattan pour le repli), danger et coût en PM. */
interface Pick { cell: Cell; cost: number; distance: number; danger: number }

/** `a` bat `b` : distance la plus courte, puis danger le plus bas, puis coût en PM le plus bas. */
function nearer(a: Pick, b: Pick | null): boolean {
	return b === null || a.distance < b.distance ||
		(a.distance === b.distance && (a.danger < b.danger || (a.danger === b.danger && a.cost < b.cost)))
}

interface StagnationInput {
	me: Me
	target: Entity
	turns: number
	weapons: readonly Weapon[]
	attackChips: readonly Chip[]
	chipZones: ReadonlyMap<Chip, Cell[]>
	entries: ReadonlyArray<{ cell: Cell; cost: number }>
	dangers: ReadonlyMap<number, number>
	preparation: TacticalPreparation
	skipped: Skipped
	budget: Budget
	visited: (cell: Cell) => boolean
	/** Poids du risque annulé par la passivité : deux niveaux de cases sous `PASSIVE_DANGER_LIFE_FRACTION` × mes PV (voir `stagnationEscape`). */
	riskFree: boolean
}

/**
 * Sortie de stagnation (combat 54940819) : après `STAGNATION_TURNS` tours sans tir ni progrès, aller vers la case
 * atteignable ce tour qui rapproche le plus, en distance de MARCHE (BFS, obstacles et occupants), d'une zone de
 * tir native d'une arme ou puce offensive, même si la distance Manhattan augmente (minimum local derrière un mur).
 * La sécurité reste prioritaire : seules les cases de danger ≤ celui de la case actuelle sont candidates (0 ici si
 * je suis sûr) et la marche doit diminuer strictement. Sinon : maintien, motivé dans le journal et dans la raison.
 * Si la recherche de route s'arrête sur son plafond d'opérations : repli vers la case atteignable la plus proche de la
 * cible à vol d'oiseau (mêmes règles de sécurité) ; le maintien « safety first » n'est annoncé que si le danger l'impose.
 * Exception `riskFree` (poids du risque annulé par la passivité, comme dans le plan normal), deux niveaux sous
 * `PASSIVE_DANGER_LIFE_FRACTION` × mes PV : niveau 0 = case de la zone de tir (marche 0 : je tire ce tour-ci, avant l'ennemi) ou
 * de danger ≤ celui de ma case ; niveau 1 = toute autre case. Le niveau 1 n'est choisi que s'il n'existe AUCUNE case de niveau 0
 * plus proche (la passivité franchit ainsi une bande exposée plus profonde que mes PM, sinon l'impasse serait permanente). Combat
 * 55085902 : le niveau 1 gagnait même quand une case de danger 0 existait ; la marche finissait à 1-2 pas de la zone, en danger
 * 78,75, tous les PM dépensés, aucun tir, l'ennemi tirait le premier (77, 80, 83 PV aux tours 9, 15, 20). Limite : sans case de
 * niveau 0 plus proche, la marche peut encore finir exposée sans tir. Le repli (ci-dessus) suit les mêmes deux niveaux.
 * La route peut demander plusieurs tours : un déplacement de sortie qui ne bat pas le record de proximité ne remet
 * pas le compteur à zéro (voir `StagnationTracker`) et la cible est recalculée chaque tour.
 */
export function stagnationEscape(input: StagnationInput): TacticalPlan | null {
	const { me, target, turns, weapons, attackChips, chipZones, entries, dangers, preparation, skipped, budget, visited, riskFree } = input
	const hold = (reason: string, byDanger = true): null => {
		skipped.noProgress = `stagnation: ${reason}`
		log(() => `[Tactical] stagnation: ${turns} turns without shot or progress (threshold ${STAGNATION_TURNS}); ` +
			`${reason}; holding${byDanger ? ", safety first" : ""}`, LOG_CONTEXT.PLANNING)
		return null
	}
	const ceiling = dangers.get(key(me.cell))!
	const lifeLimit = me.life * PASSIVE_DANGER_LIFE_FRACTION
	// Zone de tir : cases natives de toutes mes armes/puces offensives (remplie plus bas, avant tout appel de `level`).
	const goals = new Map<number, Cell>()
	/** Niveau d'une case (voir ci-dessus) : 0 conforme, 1 exposée tolérée (`riskFree` seulement), null écartée. */
	const level = (danger: number, cell: Cell): 0 | 1 | null => {
		if (!riskFree) return danger <= ceiling ? 0 : null
		if (danger >= lifeLimit) return null
		return danger <= ceiling || goals.has(key(cell)) ? 0 : 1
	}
	const exposedNote = `, exposed: no closer cell at danger <= ${ceiling}`
	/** Repli : la route n'a pas pu être calculée ; avancer vers la case sûre la plus proche de la cible (Manhattan). */
	const approach = (reason: string): TacticalPlan | null => {
		const manhattan = (cell: Cell): number => Math.abs(cell.x - target.cell.x) + Math.abs(cell.y - target.cell.y)
		const here = manhattan(me.cell)
		const picks: [Pick | null, Pick | null] = [null, null]
		let dangerous = false
		for (const entry of entries) {
			const distance = manhattan(entry.cell)
			if (distance >= here || visited(entry.cell)) continue
			const danger = dangers.get(key(entry.cell))!
			const rank = level(danger, entry.cell)
			if (rank === null) { dangerous = true; continue }
			const pick = { cell: entry.cell, cost: entry.cost, distance, danger }
			if (nearer(pick, picks[rank])) picks[rank] = pick
		}
		const nearest = picks[0] ?? picks[1]
		if (nearest === null) return hold(reason, dangerous)
		const chosen = nearest
		log(() => `[Tactical] stagnation: ${turns} turns without shot or progress (threshold ${STAGNATION_TURNS}); ${reason}; ` +
			`advancing to (${chosen.cell.x},${chosen.cell.y}), distance ${here} -> ${chosen.distance}, ` +
			`danger ${chosen.danger} (origin ${ceiling}), ${chosen.cost} MP${chosen === picks[1] ? exposedNote : ""}`, LOG_CONTEXT.PLANNING)
		return {
			target, shotCell: me.cell, destination: chosen.cell, beforeMp: 0, afterMp: chosen.cost, weapon: null,
			weaponShots: 0, chips: [], protection: [], tpUsed: 0, usefulDamage: 0, danger: chosen.danger,
			score: here - chosen.distance, progress: here - chosen.distance, progressModel: "stagnation approach",
			stagnation: { turns, walkBefore: here, walkAfter: chosen.distance }
		}
	}
	if (typeof Field === "undefined" || typeof Field.cellFromXY !== "function") return hold("walking route unavailable")
	// Listes de cases natives déjà obtenues, sinon un appel.
	const addZone = (raw: readonly Cell[]): void => {
		if (raw.length > NATIVE_CELLS_LIMIT) budget.bound("native cells", raw.length, NATIVE_CELLS_LIMIT, "native cells bound", "plan en cours, sinon plan B")
		for (const cell of raw) {
			budget.tick()
			if (!cell.obstacle && (cell.entity === null || cell.entity.id === me.id)) goals.set(key(cell), cell)
		}
	}
	for (const weapon of weapons) {
		if (!validCost(weapon.cost) || toCandidate(weapon, false, me.strength) === null) continue
		let raw = preparation.weaponCells.get(target)?.get(weapon)
		if (!raw) { budget.check(); raw = Fight.weaponCells(target, weapon); budget.check() }
		addZone(raw)
	}
	for (const chip of attackChips) {
		let raw = chipZones.get(chip)
		if (!raw) { budget.check(); raw = me.chipCells(chip, target); budget.check() }
		addZone(raw)
	}
	if (goals.size === 0) return hold("no firing zone known")
	// BFS inverse depuis la zone de tir jusqu'à avoir étiqueté toutes mes cases atteignables.
	const wanted = new Set(entries.map(({ cell }) => key(cell)))
	const walk = new Map<number, number>()
	const queue: Cell[] = []
	const seen = new Set<number>(goals.keys())
	let missing = wanted.size
	for (const [id, cell] of goals) { walk.set(id, 0); queue.push(cell); if (wanted.has(id)) missing-- }
	const metered = typeof System !== "undefined" && Number.isFinite(System.maxOperations) && System.maxOperations > 0
	const limit = metered ? Math.min(System.operations + System.maxOperations * stagnationRouteFraction(turns),
		System.maxOperations * searchGlobalCap()) : Number.POSITIVE_INFINITY
	for (let head = 0; head < queue.length && missing > 0 && queue.length < STAGNATION_ROUTE_CELLS; head++) {
		budget.tick()
		if (metered && System.operations >= limit) {
			logSearchCut("stagnation", "walking route allowance", `${cutOperations()} limite=${Math.floor(limit)} cases=${queue.length}`)
			return approach("walking route search stopped by its operations allowance")
		}
		const cell = queue[head]!
		const next = walk.get(key(cell))! + 1
		for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
			const x = cell.x + dx, y = cell.y + dy, id = x * 4096 + y
			if (seen.has(id)) continue
			seen.add(id)
			const neighbor = Field.cellFromXY(x, y)
			if (!neighbor || neighbor.obstacle || (neighbor.entity !== null && neighbor.entity.id !== me.id)) continue
			walk.set(id, next)
			queue.push(neighbor)
			if (wanted.has(id)) missing--
		}
	}
	// Plafond du BFS atteint avant d'avoir étiqueté toute ma zone : une seule ligne, à la sortie de la boucle.
	if (missing > 0 && queue.length >= STAGNATION_ROUTE_CELLS) {
		logSearchCut("stagnation", `walking route cells bound (${queue.length} >= ${STAGNATION_ROUTE_CELLS})`,
			`${cutOperations()} cases_sans_route=${missing}`)
	}
	const origin = walk.get(key(me.cell))
	if (origin === undefined) return hold("no walking route to a firing zone")
	const picks: [Pick | null, Pick | null] = [null, null]
	for (const entry of entries) {
		budget.tick()
		const distance = walk.get(key(entry.cell))
		const danger = dangers.get(key(entry.cell))!
		if (distance === undefined || distance >= origin || visited(entry.cell)) continue
		const rank = level(danger, entry.cell)
		if (rank === null) continue
		const pick = { cell: entry.cell, cost: entry.cost, distance, danger }
		if (nearer(pick, picks[rank])) picks[rank] = pick
	}
	const best = picks[0] ?? picks[1]
	if (best === null) {
		return hold(`no cell with danger ${riskFree ? `< ${lifeLimit} (${PASSIVE_DANGER_LIFE_FRACTION} x my life)` : `<= ${ceiling}`} closer by walking ` +
			`(walking distance ${origin})`)
	}
	const chosen = best
	log(() => `[Tactical] stagnation: ${turns} turns without shot or progress (threshold ${STAGNATION_TURNS}); ` +
		`escaping to (${chosen.cell.x},${chosen.cell.y}), walking distance ${origin} -> ${chosen.distance}, ` +
		`danger ${chosen.danger} (origin ${ceiling}), ${chosen.cost} MP${chosen === picks[1] ? exposedNote : ""}`, LOG_CONTEXT.PLANNING)
	return {
		target, shotCell: me.cell, destination: chosen.cell, beforeMp: 0, afterMp: chosen.cost, weapon: null,
		weaponShots: 0, chips: [], protection: [], tpUsed: 0, usefulDamage: 0, danger: chosen.danger,
		score: origin - chosen.distance, progress: origin - chosen.distance, progressModel: "stagnation walk route",
		stagnation: { turns, walkBefore: origin, walkAfter: chosen.distance }
	}
}
