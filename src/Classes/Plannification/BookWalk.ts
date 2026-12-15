// @version:5.8
// file version: 5
import { MOVE_NEIGHBOR_OFFSETS } from "../Context/ReachableCells.js"

/** Sans budget (grille hors du livre) : aucune garde. */
const NO_GUARD: { guard(): void } = { guard() {} }

/**
 * Grille de marche du faisceau (progrès, `TurnOutcome.progress`) : la case de chaque coordonnée (`Field.cellFromXY`), praticable ou non,
 * et les identifiants de ses voisines praticables (4-connexité, `MOVE_NEIGHBOR_OFFSETS`), lus au premier besoin et gardés pour
 * toute la recherche. Praticable comme pour `computeReachableCells` : ni obstacle, ni occupée par une autre entité que `selfId` (terrain du
 * tour réel, qui ne bouge pas pendant la planification), et hors de `closed` : zone d'un coffre vivant (`chestZoneOf`, fiche 127), que la
 * route du progrès ne traverse pas et où la zone de tir ou de soutien ne garde aucune case. Une case n'est lue qu'une fois ; ses
 * coordonnées sont gardées (ni `x` ni `y` relus). `budget` : garde du budget du livre (`BookBudget.guard`, sans unité de travail), avant
 * chaque lecture de case et à chaque case du parcours (`WalkField`) ; fiche 135 : un parcours de toute la carte coûtait jusqu'à 107 770
 * opérations modélisées sans contrôle.
 */
export class WalkGrid {
	/** Voisines praticables par identifiant de case (`neighbors`) ; absent : pas encore lues. */
	readonly around: Array<readonly number[] | undefined> = []
	private readonly byKey = new Map<number, Cell | null>()
	private readonly xs: number[] = []
	private readonly ys: number[] = []
	private readonly open: boolean[] = []

	constructor(
		private readonly selfId: number, private readonly closed: ((x: number, y: number) => boolean) | null = null,
		readonly budget: { guard(): void } = NO_GUARD,
		/** Entités dont la case reste praticable (marche de repli de `BeamWalk.walkOf` : alliés mobiles, qui auront bougé) ; null : aucune. */
		private readonly through: ((entity: Entity) => boolean) | null = null
	) {}

	/** Case de la carte aux coordonnées, ou null hors carte. */
	cellAt(x: number, y: number): Cell | null {
		const key = x * 4096 + y
		let cell = this.byKey.get(key)
		if (cell === undefined) {
			this.budget.guard()
			cell = Field.cellFromXY(x, y)
			this.byKey.set(key, cell)
			if (cell !== null) {
				const id = cell.id
				const entity = cell.entity
				this.xs[id] = x
				this.ys[id] = y
				this.open[id] = !cell.obstacle && (entity === null || entity.id === this.selfId || (this.through !== null && this.through(entity))) &&
					(this.closed === null || !this.closed(x, y))
			}
		}
		return cell
	}

	/** Case praticable ; `cell` doit venir de `cellAt`. */
	walkable(cell: Cell): boolean {
		return this.open[cell.id] === true
	}

	/** Identifiants des voisines praticables de la case `id` (venue de `cellAt`), gardés dans `around`. */
	neighbors(id: number): readonly number[] {
		const known = this.around[id]
		if (known !== undefined) return known
		const x = this.xs[id]!
		const y = this.ys[id]!
		const byKey = this.byKey
		const open = this.open
		const list: number[] = []
		for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
			let cell = byKey.get((x + dx) * 4096 + y + dy)
			if (cell === undefined) cell = this.cellAt(x + dx, y + dy)
			if (cell !== null && open[cell.id] === true) list.push(cell.id)
		}
		this.around[id] = list
		return list
	}
}

/**
 * Distance de marche de chaque case à l'ensemble `sources` (zone de tir, cases de `WalkGrid.cellAt`) : parcours en largeur à sources
 * multiples sur la grille, PARESSEUX : il n'avance que jusqu'à étiqueter la case demandée, et reprend là où il s'était arrêté à la demande
 * suivante. Une case étiquetée l'est à sa distance définitive (ordre du parcours en largeur).
 */
export class WalkField {
	private readonly distances: number[] = []
	private readonly queue: number[] = []
	private head = 0

	constructor(private readonly grid: WalkGrid, sources: readonly Cell[]) {
		for (const cell of sources) {
			const id = cell.id
			if (this.distances[id] !== undefined) continue
			this.distances[id] = 0
			this.queue.push(id)
		}
	}

	/** Pas de marche de `cell` à la source la plus proche ; null si aucune route (case fermée, ou aucune source). */
	distanceOf(cell: Cell): number | null {
		return this.distanceAt(cell.id)
	}

	/** `distanceOf` de la case d'identifiant `id` (venue de `WalkGrid.cellAt`), déjà lu : plusieurs champs lus pour une case (fiche 137). */
	distanceAt(id: number): number | null {
		const distances = this.distances
		let found = distances[id]
		if (found !== undefined || this.head >= this.queue.length) return found ?? null
		const queue = this.queue
		const grid = this.grid
		const around = grid.around
		const budget = grid.budget
		let head = this.head
		// Une coupure (garde, ou lecture d'une voisine) laisse la case courante en tête de file : elle sera reprise entière.
		try {
			while (found === undefined && head < queue.length) {
				budget.guard()
				const current = queue[head]!
				const next = distances[current]! + 1
				for (const neighbor of around[current] ?? grid.neighbors(current)) {
					if (distances[neighbor] !== undefined) continue
					distances[neighbor] = next
					queue.push(neighbor)
				}
				head++
				found = distances[id]
			}
		} finally { this.head = head }
		return found ?? null
	}
}
