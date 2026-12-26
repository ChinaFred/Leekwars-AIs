// @version:5.8
// file version: 3
import { isCaptureFlag } from "../Classes/Context/FightMode.js"
import { reportError } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * CAPTURE DU DRAPEAU (type de combat 8, `FightMode.isCaptureFlag`). Règles lues dans le moteur officiel (leek-wars-generator : `State.placeFlags`,
 * `State.flagMoved`, `Flag.java`, `Attack.applyOnCell`, `Map.getAttractLastAvailableCell`, `getPushLastAvailableCell`, `verifyLoS`) :
 * - chaque équipe a un drapeau invincible au centre de sa zone (13 cases, rayon 2) ; tuer ne gagne rien, un poireau tué revient 2 tours plus
 *   tard. L'équipe gagne quand le drapeau ADVERSE s'arrête dans SA zone ; sinon nul au bout de 64 tours ;
 * - le drapeau ne bouge que par une poussée (Gant de boxe), une attraction (Grappin) ou un échange de places (Inversion). Grappin et Gant visent
 *   une case en ligne ; le premier corps sur la ligne glisse vers cette case (attraction : vers moi ; poussée : en s'éloignant de moi) et
 *   s'arrête sur le premier obstacle ou corps. L'Inversion échange ma case et celle du drapeau.
 *
 * Le livre ne sait pas déplacer un corps : ce module joue AVANT lui, comme le piège du coffre. Avec un de ces objets, je cherche parmi les cases
 * que mes PM atteignent un lancer, le joue, et recommence tant qu'il en reste. Une capture (drapeau adverse posé dans notre zone) gagne le combat
 * et passe avant tout. Ensuite vient la défense : quand notre drapeau est sorti de notre zone, le lancer qui l'y ramène le plus (combat 56477619 :
 * l'adversaire a traîné notre drapeau six tours, puis l'a capturé, alors que j'étais à côté avec un Gant). Sinon, le lancer qui rapproche le plus
 * le drapeau adverse de notre zone. Sans lancer utile ce tour, je marche vers la case la plus proche d'où un lancer tirera le drapeau adverse
 * vers nous, si elle est à deux tours de marche au plus ; plus loin, le drapeau aura bougé avant mon arrivée, et la marche viderait mes PM pour
 * rien : le livre joue le tour entier. Le livre joue ensuite le reste du tour (PT et PM restants).
 * Sans aucun de ces objets : rien ici, le livre combat comme en équipe (situations `equipe` et `drapeau`, `SituationProfile.ts`).
 * Journal : lignes `[Flag] …`.
 */

/** Effets du moteur : échange de places (PERMUTATION, `Effect.TYPE_PERMUTATION` = 11), attraction (46), poussée (51). */
const SWAP_EFFECT = 11
const ATTRACT_EFFECT = 46
const PUSH_EFFECT = 51
/** Zone « premier corps sur la ligne » (`Area.TYPE_FIRST_IN_LINE` = 13) : celle du Grappin et du Gant de boxe. */
const AREA_FIRST_IN_LINE = 13
/** Cibles d'un effet (`Effect.TARGET_*`) : ennemis 1, non invoqués 8 ; le drapeau adverse est un ennemi non invoqué (Rempotage ne le vise pas). */
const TARGET_ENEMIES = 1
const TARGET_NON_SUMMONS = 8
/** Ligne `[Flag] capture the flag` déjà écrite dans ce combat (module rechargé à chaque combat ; tests : `resetFlagAnnounce`). */
let announced = false

export function resetFlagAnnounce(): void {
	announced = false
}

/** Case d'appel au plus à ce nombre de tours de marche (mes PM du tour par tour), sinon je ne marche pas vers elle. */
export const MAX_STAGING_TURNS = 2

/** Lancers d'un tour au plus (garde-fou de la boucle : le Grappin et le Gant se lancent 4 fois par tour). */
const MAX_CASTS = 8

export type FlagToolKind = "attract" | "push" | "swap"

/** Objet qui déplace le drapeau : puce, ce qu'elle fait, portée, coût, lancers encore permis ce tour. */
export interface FlagTool {
	readonly chip: Chip
	readonly kind: FlagToolKind
	readonly minRange: number
	readonly maxRange: number
	readonly cost: number
	uses: number
}

/** Un lancer : case d'où je lance (et son coût en PM), case visée, case où le drapeau s'arrête, distance de cette case à notre zone. */
export interface FlagCast {
	readonly tool: FlagTool
	readonly from: Cell
	readonly mpCost: number
	readonly target: Cell
	readonly landing: Cell
	readonly distance: number
}

/** Carte vue par ce module : case par coordonnées, et la case est-elle libre (ni obstacle ni corps, `me` compté hors de sa case de départ). */
export interface FlagBoard {
	cellAt(x: number, y: number): Cell | null
	walkable(cell: Cell): boolean
	free(cell: Cell): boolean
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]

/** Objets qui déplacent le drapeau parmi mes puces, prêts (recharge finie) ; `uses` : lancers permis par tour (-1 ou absent : 4). */
export function flagTools(me: Me): FlagTool[] {
	const tools: FlagTool[] = []
	for (const chip of me.chips ?? []) {
		if ((chip.currentCooldown ?? 0) > 0) continue
		let kind: FlagToolKind | null = null
		for (const feature of chip.features ?? []) {
			if (feature.type === ATTRACT_EFFECT && chip.area === AREA_FIRST_IN_LINE) kind = "attract"
			else if (feature.type === PUSH_EFFECT && chip.area === AREA_FIRST_IN_LINE) kind = "push"
			else if (feature.type === SWAP_EFFECT && ((feature.targets ?? 31) & TARGET_ENEMIES) !== 0 && ((feature.targets ?? 31) & TARGET_NON_SUMMONS) !== 0) kind = "swap"
		}
		if (kind === null) continue
		const maxUses = chip.maxUses ?? -1
		// Une puce à recharge (Inversion : 4 tours) ne se relance pas dans le tour.
		const uses = (chip.cooldown ?? 0) > 0 ? 1 : maxUses > 0 ? maxUses : MAX_CASTS
		tools.push({ chip, kind, minRange: chip.minRange, maxRange: chip.maxRange, cost: chip.cost, uses })
	}
	return tools
}

const manhattan = (a: Cell, b: Cell): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Distance (en cases) d'une case à la zone la plus proche de ses cases ; 0 : dans la zone. */
export function zoneDistance(cell: Cell, zone: readonly Cell[]): number {
	let best = Number.POSITIVE_INFINITY
	for (const z of zone) {
		const d = manhattan(cell, z)
		if (d < best) best = d
	}
	return best
}

/** Cases que j'atteins avec `mp` PM depuis `start` (parcours en largeur, ni obstacle ni corps) : case et coût. */
export function reachableCells(board: FlagBoard, start: Cell, mp: number): Array<{ cell: Cell; cost: number }> {
	const out = [{ cell: start, cost: 0 }]
	const seen = new Set<number>([start.id])
	let frontier = [start]
	for (let cost = 1; cost <= mp && frontier.length > 0; cost++) {
		const next: Cell[] = []
		for (const cell of frontier) {
			for (const [dx, dy] of DIRECTIONS) {
				const around = board.cellAt(cell.x + dx, cell.y + dy)
				if (around === null || seen.has(around.id) || !board.free(around)) continue
				seen.add(around.id)
				next.push(around)
				out.push({ cell: around, cost })
			}
		}
		frontier = next
	}
	return out
}

/**
 * Lancers possibles depuis `from` sur le drapeau en `flag` (moteur : lancer en ligne, premier corps sur la ligne, vue exigée jusqu'à la case
 * visée, glissade arrêtée par le premier obstacle ou corps). `from` doit être aligné avec le drapeau, et la ligne entre eux libre.
 */
export function castsFrom(board: FlagBoard, from: Cell, mpCost: number, flag: Cell, tool: FlagTool, zone: readonly Cell[]): FlagCast[] {
	const casts: FlagCast[] = []
	if (from.id === flag.id || (from.x !== flag.x && from.y !== flag.y)) return casts
	const dx = Math.sign(flag.x - from.x)
	const dy = Math.sign(flag.y - from.y)
	const gap = manhattan(from, flag)
	// Ligne entre moi et le drapeau : chaque case existe, sans obstacle ni corps (sinon le premier corps n'est pas le drapeau, ou la vue est coupée).
	for (let k = 1; k < gap; k++) {
		const cell = board.cellAt(from.x + dx * k, from.y + dy * k)
		if (cell === null || !board.free(cell)) return casts
	}
	const at = (k: number): Cell | null => board.cellAt(from.x + dx * k, from.y + dy * k)
	const add = (target: Cell, landing: Cell): void => {
		casts.push({ tool, from, mpCost, target, landing, distance: zoneDistance(landing, zone) })
	}
	if (tool.kind === "swap") {
		if (gap >= tool.minRange && gap <= tool.maxRange) add(flag, from)
		return casts
	}
	// Premier corps : le moteur ne compte qu'à partir de la portée minimale, et pas au-delà de la portée maximale.
	if (gap < Math.max(1, tool.minRange) || gap > tool.maxRange) return casts
	if (tool.kind === "attract") {
		// Case visée entre moi et le drapeau : il glisse jusqu'à elle (la ligne est libre).
		for (let k = Math.max(1, tool.minRange); k < gap; k++) {
			const target = at(k)
			if (target !== null) add(target, target)
		}
		return casts
	}
	// Poussée : case visée au-delà du drapeau, en ligne ; la vue y exige des cases sans obstacle, et sans corps sauf la case visée elle-même.
	let landing = flag
	for (let k = gap + 1; k <= tool.maxRange; k++) {
		const target = at(k)
		if (target === null || !board.walkable(target)) break
		if (k >= tool.minRange) add(target, board.free(target) ? target : landing)
		if (!board.free(target)) break
		landing = target
	}
	return casts
}

/** Meilleur lancer : capture d'abord, puis le plus grand rapprochement de notre zone, puis le moins de PM et de PT. Null : aucun ne rapproche. */
export function bestCast(casts: readonly FlagCast[], flagDistance: number): FlagCast | null {
	let best: FlagCast | null = null
	for (const cast of casts) {
		if (cast.distance >= flagDistance) continue
		if (best === null || cast.distance < best.distance || (cast.distance === best.distance &&
			(cast.mpCost < best.mpCost || (cast.mpCost === best.mpCost && cast.tool.cost < best.tool.cost)))) best = cast
	}
	return best
}

/** Tous les lancers utiles d'ici ce tour, avec mes PT et PM. */
export function flagCasts(board: FlagBoard, me: Cell, mp: number, tp: number, flag: Cell, tools: readonly FlagTool[], zone: readonly Cell[]): FlagCast[] {
	const casts: FlagCast[] = []
	const usable = tools.filter((tool) => tool.uses > 0 && tool.cost <= tp)
	if (usable.length === 0) return casts
	for (const { cell, cost } of reachableCells(board, me, mp)) {
		if (cell.x !== flag.x && cell.y !== flag.y) continue
		for (const tool of usable) casts.push(...castsFrom(board, cell, cost, flag, tool, zone))
	}
	return casts
}

/**
 * Case d'appel pour le tour suivant : alignée avec le drapeau, ligne libre jusqu'à lui, à portée d'un de mes objets, et d'où ce lancer
 * rapprocherait le drapeau de notre zone (attraction : le drapeau vient vers cette case ; poussée : il part à l'opposé ; échange : il prend
 * cette case). La plus proche de moi ; null : aucune.
 */
export function stagingCell(board: FlagBoard, me: Cell, flag: Cell, tools: readonly FlagTool[], zone: readonly Cell[]): Cell | null {
	const flagDistance = zoneDistance(flag, zone)
	let best: Cell | null = null
	let bestGap = Number.POSITIVE_INFINITY
	for (const [dx, dy] of DIRECTIONS) {
		// Un pas du drapeau vers cette ligne (attraction, échange) ou à l'opposé (poussée) : rapproche-t-il de notre zone ?
		const pulled = zoneDistance({ id: -1, x: flag.x + dx, y: flag.y + dy } as Cell, zone) < flagDistance
		const pushed = zoneDistance({ id: -1, x: flag.x - dx, y: flag.y - dy } as Cell, zone) < flagDistance
		for (let k = 1; k <= 14; k++) {
			const cell = board.cellAt(flag.x + dx * k, flag.y + dy * k)
			if (cell === null || (!board.free(cell) && cell.id !== me.id)) break
			const fits = tools.some((tool) => k >= Math.max(1, tool.minRange) && k <= tool.maxRange &&
				(tool.kind === "push" ? pushed : tool.kind === "attract" ? pulled && k >= 2 : zoneDistance(cell, zone) < flagDistance))
			if (!fits) continue
			const gap = manhattan(me, cell)
			if (gap < bestGap) {
				best = cell
				bestGap = gap
			}
		}
	}
	return best
}

/**
 * Défense : notre drapeau est sorti de notre zone ; le lancer de ce tour qui l'y ramène le plus (capture comprise), ou null. Notre drapeau est un
 * corps comme un autre pour le Grappin, le Gant et l'Inversion (cibles : tous).
 */
export function defenseCast(board: FlagBoard, me: Me, alliedFlag: Entity | null, tools: readonly FlagTool[], zone: readonly Cell[]): FlagCast | null {
	const cell = alliedFlag?.cell ?? null
	if (cell === null) return null
	const home = zoneDistance(cell, zone)
	if (home === 0) return null
	return bestCast(flagCasts(board, me.cell, me.mp, me.tp, cell, tools, zone), home)
}

/** Carte du jeu : `Field.cellFromXY`, obstacle et corps lus sur la case ; ma case de départ compte libre (je la quitte en marchant). */
function gameBoard(me: Me): FlagBoard {
	const start = me.cell.id
	return {
		cellAt: (x, y) => Field.cellFromXY(x, y),
		walkable: (cell) => !cell.obstacle,
		free: (cell) => !cell.obstacle && (cell.entity === null || cell.id === start || cell.entity?.id === me.id)
	}
}

/**
 * Tour de Capture du drapeau, avant le livre. Rend vrai si un lancer ou une marche a eu lieu. Toute erreur est journalisée et laisse le
 * livre jouer seul.
 */
export function playCaptureFlag(me: Me): boolean {
	try {
		if (!isCaptureFlag()) return false
		const enemyFlag = Fight.getEnemyFlag?.() ?? null
		const zone = Fight.getAlliedFlagZone?.() ?? []
		if (enemyFlag === null || zone.length === 0) return false
		const tools = flagTools(me)
		// Une ligne par combat, même sans objet : le rapport des combats y lit que le mode a été reconnu.
		if (!announced) {
			announced = true
			const names = flagTools(me).map((tool) => tool.chip.name)
			const owned = (me.chips ?? []).filter((chip) => names.includes(chip.name) || chip.features?.some((f) => f.type === SWAP_EFFECT || f.type === ATTRACT_EFFECT || f.type === PUSH_EFFECT))
			log(`[Flag] capture the flag: enemy flag at ${enemyFlag.cell.id}, ${zoneDistance(enemyFlag.cell, zone)} cells from our zone; ` +
				(owned.length === 0 ? "no grapple, boxing glove nor inversion: the book plays a team fight" : `tools ${owned.map((chip) => chip.name).join(", ")}`),
				LOG_CONTEXT.STRATEGY, { essential: true })
		}
		if (tools.length === 0) return false
		const alliedFlag = Fight.getAlliedFlag?.() ?? null
		let acted = false
		for (let round = 0; round < MAX_CASTS; round++) {
			const flag = enemyFlag.cell
			const flagDistance = zoneDistance(flag, zone)
			if (flagDistance === 0) return acted
			const board = gameBoard(me)
			const attack = bestCast(flagCasts(board, me.cell, me.mp, me.tp, flag, tools, zone), flagDistance)
			const defense = attack !== null && attack.distance === 0 ? null : defenseCast(board, me, alliedFlag, tools, zone)
			const cast = defense ?? attack
			if (cast === null) break
			const moved = defense !== null && alliedFlag !== null ? alliedFlag : enemyFlag
			const from = moved.cell
			const before = zoneDistance(from, zone)
			if (cast.from.id !== me.cell.id) {
				me.moveToward(cast.from, cast.mpCost)
				if (me.cell.id !== cast.from.id) {
					log(() => `[Flag] walk to ${cast.from.id} stopped at ${me.cell.id}`, LOG_CONTEXT.STRATEGY)
					acted = true
					break
				}
			}
			const used = me.useChipOnCell(cast.tool.chip, cast.target)
			acted = true
			cast.tool.uses--
			const landed = moved.cell
			const after = zoneDistance(landed, zone)
			log(`[Flag] ${cast.tool.chip.name} from ${cast.from.id} on ${cast.target.id}: ${moved === enemyFlag ? "flag" : "OUR flag"} ${from.id} -> ${landed.id}, ` +
				`${before} -> ${after} cells from our zone${moved === enemyFlag && after === 0 ? " CAPTURED" : ""} (result ${used})`,
				LOG_CONTEXT.STRATEGY, { essential: true })
			if (!(used > 0) || landed.id === from.id) break
		}
		if (!acted && me.mp > 0) {
			const flag = enemyFlag.cell
			if (zoneDistance(flag, zone) === 0) return false
			const goal = stagingCell(gameBoard(me), me.cell, flag, tools, zone)
			const gap = goal === null ? 0 : manhattan(me.cell, goal)
			if (goal === null || gap > me.mp * MAX_STAGING_TURNS) {
				log(() => `[Flag] no staging walk (flag ${flag.id}, ${zoneDistance(flag, zone)} cells from our zone): ` +
					(goal === null ? "no aligned cell" : `cell ${goal.id} is ${gap} cells away`) + ", the book plays the turn", LOG_CONTEXT.STRATEGY)
			} else if (goal.id !== me.cell.id) {
				const before = me.cell.id
				me.moveToward(goal, me.mp)
				acted = me.cell.id !== before
				log(() => `[Flag] toward ${goal.id} (flag ${flag.id}, ${zoneDistance(flag, zone)} cells from our zone): ${before} -> ${me.cell.id}`,
					LOG_CONTEXT.STRATEGY)
			}
		}
		return acted
	} catch (error) {
		reportError("src/Brain/CaptureFlag.ts", "playCaptureFlag", error)
		return false
	}
}
