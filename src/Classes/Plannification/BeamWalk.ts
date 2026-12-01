// @version:5.8
// file version: 2
import { shapeOf } from "./CombatBook.js"
import { WalkField, WalkGrid } from "./BookWalk.js"
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { infoOf } from "../Context/ShotPlan.js"
import type { AllyTarget, BeamEnv, SimState } from "./BeamTypes.js"

/** Marche du faisceau : progrès d'une case vers la zone de tir ou de soutien de l'état (`walkOf`, `progressOf`), lancers d'une case. */

/**
 * Grille de marche du faisceau et distances à la zone de tir et de soutien (`walkOf`), par environnement. Leur coût est dans les opérations
 * du livre (`[Book] ops`), pas dans ses unités de travail : la grille contrôle le budget (`BookBudget.guard`) avant chaque lecture de case et à
 * chaque case du parcours (fiche 135).
 */
interface WalkMemo {
	readonly grid: WalkGrid
	/** Par cases des ennemis visés : les états qui les partagent partagent le parcours. */
	readonly fields: Map<string, WalkField | null>
	readonly states: WeakMap<SimState, WalkField | null>
	/** Zone de soutien (`supportCells`) et identifiants de ses cases, la même à tous les états : calculée au premier besoin ; null avant. */
	support: { readonly cells: readonly Cell[]; readonly ids: readonly number[] } | null
}
const walkMemos = new WeakMap<BeamEnv, WalkMemo>()

/**
 * Zone de tir : cases praticables (`WalkGrid`, hors des cases des ennemis visés) d'où un item du livre touche un ennemi visé, comme la
 * lecture de la table (`expandTurn`, `geometry` puis `readClass`) : distance au plus `book.maxDistance`, classe de case (distance, ligne
 * de vue, forme) et items d'éclaboussure que la géométrie permet (`env.aim`). Ligne de vue lue seulement si elle change les items
 * utilisables. Ni PT ni recharges : c'est la géométrie de l'équipement, la même à chaque tour simulé (une puce en recharge au tour 2 sera
 * prête plus tard ; le tir de chaque tour, lui, lit les items prêts).
 */
function firingCells(env: BeamEnv, grid: WalkGrid, targets: readonly Cell[]): Cell[] {
	const book = env.catalog.book
	const mask = book.maskOf(() => true)
	const splash = book.splashMaskOf(() => true)
	const reach = book.maxDistance
	const sources: Cell[] = []
	const taken = new Set<number>()
	for (const target of targets) taken.add(target.id)
	for (const target of targets) {
		const tx = target.x
		const ty = target.y
		for (let dx = -reach; dx <= reach; dx++) {
			const span = reach - Math.abs(dx)
			for (let dy = -span; dy <= span; dy++) {
				const cell = grid.cellAt(tx + dx, ty + dy)
				if (cell === null || taken.has(cell.id) || !grid.walkable(cell)) continue
				const distance = Math.abs(dx) + Math.abs(dy)
				const shape = shapeOf(dx, dy)
				const blind = book.usableAt(distance, false, shape)
				let fires = (blind & mask) !== 0
				if (!fires) {
					const seen = book.usableAt(distance, true, shape)
					if ((seen & (mask | splash)) === 0) continue
					const los = seen !== blind && env.lineOfSight(cell, target)
					const aimed = splash === 0 ? 0 : env.aim(cell, target, distance, los, shape) & splash
					fires = (book.usableAt(distance, los, shape) & (mask | aimed)) !== 0
				}
				if (!fires) continue
				taken.add(cell.id)
				sources.push(cell)
			}
		}
	}
	return sources
}

/**
 * Zone de soutien (fiches 126 et 130) : cases praticables (`WalkGrid`) d'où la puce d'un soutien que le tour 1 note (`BeamEnv.needy`) se
 * lance sur son allié : portée, motif de lancer et ligne de vue sur sa case (`castsAt`, la règle du soutien d'allié du tour 1). Ni PT ni
 * recharges, comme la zone de tir. L'allié reste à sa case du tour réel à tous les tours simulés (son déplacement n'est pas modélisé).
 * Objectif de soin ou de boost d'un bulbe (fiche 308) : la seule paire puce-allié de l'ordre.
 */
function supportCells(
	env: BeamEnv, grid: WalkGrid, needy: readonly { readonly chip: Chip; readonly ally: AllyTarget }[]
): { cells: Cell[]; ids: number[] } {
	const sources: Cell[] = []
	const ids: number[] = []
	const taken = new Set<number>()
	for (const aid of needy) {
		const chip = aid.chip
		const reach = infoOf(chip).maxRange
		const target = aid.ally.cell
		const tx = target.x
		const ty = target.y
		for (let dx = -reach; dx <= reach; dx++) {
			const span = reach - Math.abs(dx)
			for (let dy = -span; dy <= span; dy++) {
				const cell = grid.cellAt(tx + dx, ty + dy)
				if (cell === null) continue
				const id = cell.id
				if (taken.has(id) || !grid.walkable(cell) || !castsAt(env, chip, -dx, -dy, cell, target)) continue
				taken.add(id)
				sources.push(cell)
				ids.push(id)
			}
		}
	}
	return { cells: sources, ids }
}

/**
 * Distance de marche à la zone la plus proche de l'état : zone de tir (`firingCells`) des ennemis vivants de l'état, à leur case simulée
 * aux tours simulés, et zone de soutien des alliés à soutenir (`supportCells`,
 * fiche 126 ; ni sur la case d'un ennemi visé). Terrain du tour réel (`WalkGrid`) : obstacles, entités à leur case réelle (la case réelle
 * d'un ennemi déplacé reste bloquée, sa case simulée ne l'est pas), zone des coffres vivants fermée (`BeamEnv.chestZone`, fiche 127 : ni
 * route ni source dans le danger forfaitaire). Mémoïsée par état, et par cases des cibles pour le faisceau ; null sans aucune case de tir
 * ni de soutien. Tour joué (`k` = 0) avec un objectif de soin ou de boost du bulbe (fiche 308, `BeamEnv.order`) : la seule zone d'où sa puce
 * atteint l'allié nommé (ni zone de tir, ni autre allié à soutenir) ; les tours simulés gardent la zone sans objectif.
 */
export function walkOf(env: BeamEnv, state: SimState, k: number): WalkField | null {
	let memo = walkMemos.get(env)
	if (memo === undefined) {
		walkMemos.set(env, memo = { grid: new WalkGrid(env.me.id, env.chestZone ?? null, env.budget), fields: new Map(), states: new WeakMap(), support: null })
	}
	const known = memo.states.get(state)
	if (known !== undefined) return known
	const zone = k === 0 ? env.order?.zone : undefined
	const targets = state.enemies.filter((enemy) => enemy.life > 0).map((enemy) => enemy.cell)
	const ids = targets.map((cell) => cell.id)
	const key = zone !== undefined ? "order" : ids.join(",")
	let field = memo.fields.get(key)
	if (field === undefined) {
		const sources = zone !== undefined ? [] : firingCells(env, memo.grid, targets)
		const support = zone !== undefined ? supportCells(env, memo.grid, [zone])
			: env.needy !== undefined && env.needy.length > 0 ? memo.support ??= supportCells(env, memo.grid, env.needy) : null
		if (support !== null) {
			support.cells.forEach((cell, i) => { if (!ids.includes(support.ids[i]!)) sources.push(cell) })
		}
		field = sources.length === 0 ? null : new WalkField(memo.grid, sources)
		memo.fields.set(key, field)
	}
	memo.states.set(state, field)
	return field
}

/**
 * Progrès vers la zone de tir ou de soutien (`TurnOutcome.progress`) : pas de marche de la case de l'état à la zone la plus proche
 * (`walkOf`) moins ceux de `cell` ; négatif si `cell` s'en éloigne. 0 sans zone ni route (case de l'état ou `cell` dans la zone d'un
 * coffre, ou zone hors d'atteinte sans la traverser).
 */
export function progressOf(walk: WalkField | null, state: SimState, cell: Cell): number {
	if (walk === null) return 0
	const start = walk.distanceOf(state.cell)
	if (start === null) return 0
	const here = walk.distanceOf(cell)
	return here === null ? 0 : start - here
}

/**
 * Puce lançable de `from` sur la case `to` : portée (Manhattan), forme de lancer, ligne de vue si la puce l'exige. La permission
 * native (`canUseChip`) est revérifiée à l'exécution.
 */
export function canCastFrom(env: BeamEnv, chip: Chip, from: Cell, to: Cell): boolean {
	return castsAt(env, chip, to.x - from.x, to.y - from.y, from, to)
}

/** `canCastFrom` pour l'écart (`dx`, `dy`) de `from` à `to`, déjà connu ; portées, motif et vue lus une fois par puce (`infoOf`). */
function castsAt(env: BeamEnv, chip: Chip, dx: number, dy: number, from: Cell, to: Cell): boolean {
	const info = infoOf(chip)
	const range = Math.abs(dx) + Math.abs(dy)
	return range >= info.minRange && range <= info.maxRange && isCellInLaunchPattern(info.launchType, dx, dy) &&
		(!info.needsLos || env.lineOfSight(from, to))
}
