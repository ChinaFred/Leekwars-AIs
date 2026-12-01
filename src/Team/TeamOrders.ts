// @version:5.8
// file version: 9
import { isCellInLaunchPattern } from "../Classes/Context/LaunchPattern.js"
import type { ReachableCells } from "../Classes/Context/ReachableCells.js"
import { aliveEnemies, targetEnemies } from "../Classes/Context/Targets.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { logBoardMessage, teamChannel } from "./TeamChannel.js"
import { isOurs } from "./TeamRoles.js"

/**
 * Ordres du chef : la CIBLE DÉSIGNÉE de l'équipe (`focus`). Le chef (`TeamRoles.ts`) la fixe en fin de tour : la cible du plan
 * qu'il vient de jouer (meilleur tour du livre), ou, si elle est morte ou s'il n'avait pas de plan du livre, la règle locale.
 * Il publie l'ordre deux fois :
 *   - sur le TABLEAU du module (`board`) : ses bulbes jouent une fonction de son code et le lisent directement ;
 *   - par message (`TeamChannel.ts`) aux poireaux alliés, s'il existe un canal.
 * Le suiveur lit le message du chef (tour courant ou précédent : il peut jouer avant le chef dans le tour) et le recopie sur son
 * propre tableau pour SES bulbes. L'ordre n'impose rien (fiche 302, décision de l'éleveur du 1er décembre) : le livre d'un poireau
 * suiveur ne le lit pas ; un bulbe en tire son objectif (`BulbObjectives.ts`, fiche 308 : tir sur la cible désignée, combiné à ses poids).
 * Cible de l'ordre morte : la règle locale (ennemi le plus proche du chef, à égalité le plus petit `id`, `designatedFocus`).
 * Les soins ne passent pas par l'ordre : le livre de chaque allié les choisit sur les PV visibles au moment de son tour.
 */
export interface TeamOrders {
	readonly turn: number
	readonly leader: number
	/** Ennemi désigné (id), null s'il n'y en a aucun. */
	readonly focus: number | null
}

export type OrdersSource = "board" | "message"

const TAG = "kassbi-orders-1"

/** Dernier ordre publié par ce module (chef) ou reçu par lui (suiveur) : lu par les bulbes invoqués depuis ce module. */
let board: TeamOrders | null = null

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetTeamOrders(): void {
	board = null
}

export function encodeOrders(orders: TeamOrders): unknown[] {
	return [TAG, orders.turn, orders.leader, orders.focus ?? -1]
}

export function decodeOrders(params: unknown): TeamOrders | null {
	if (!Array.isArray(params) || params[0] !== TAG || params.length < 4) return null
	const [, turn, leader, focus] = params
	if (!Number.isInteger(turn) || !Number.isInteger(leader) || !Number.isInteger(focus)) return null
	return { turn: turn as number, leader: leader as number, focus: (focus as number) < 0 ? null : focus as number }
}

function distance(a: Cell, b: Cell): number {
	return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/** Règle locale : l'ennemi le plus proche de `from` (le chef), à égalité le plus petit `id` ; null sans ennemi. */
export function nearestTo(from: Cell, enemies: readonly Entity[]): Entity | null {
	let best: Entity | null = null
	let bestDistance = Number.POSITIVE_INFINITY
	for (const enemy of enemies) {
		const d = distance(from, enemy.cell)
		if (d < bestDistance || (d === bestDistance && best !== null && enemy.id < best.id)) {
			best = enemy
			bestDistance = d
		}
	}
	return best
}

/** Cibles de la règle locale : ennemis vivants hors coffres, sans les invocations tant qu'un poireau ennemi vit (`targetEnemies`). */
function ruleTargets(): Entity[] {
	return targetEnemies(aliveEnemies().filter((enemy) => enemy.life > 0), () => false)
}

export type FocusSource = "leader plan" | "local rule"

/** Ordre du chef : la cible de son plan si elle vit encore, sinon la règle locale depuis sa case. */
export function issueOrders(leader: Entity, planTarget: Entity | null): { orders: TeamOrders; source: FocusSource } {
	const alive = planTarget === null ? undefined : aliveEnemies().find((enemy) => enemy.id === planTarget.id && enemy.life > 0)
	const focus = alive ?? nearestTo(leader.cell, ruleTargets())
	return { orders: { turn: Fight.turn, leader: leader.id, focus: focus?.id ?? null }, source: alive === undefined ? "local rule" : "leader plan" }
}

/**
 * Publie l'ordre : tableau du module (bulbes), puis, s'il reste un autre allié vivant de notre éleveur (poireau ou bulbe, `isOurs`),
 * message à l'équipe si le canal existe et ligne `[Team] orders`. Seul des nôtres, rien n'est envoyé ni journalisé.
 */
export function publishOrders(orders: TeamOrders, from: FocusSource): void {
	board = orders
	if (!Fight.getAllies().some((ally) => ally.id !== orders.leader && ally.life > 0 && isOurs(ally))) return
	const channel = teamChannel()
	channel?.sendAll(encodeOrders(orders))
	log(() => `[Team] orders: focus #${orders.focus ?? "none"} (${from}), ${channel === null ? "no message channel" : `sent (${channel.where})`}`,
		LOG_CONTEXT.STRATEGY)
}

function fresh(orders: TeamOrders, leaderId: number): boolean {
	return orders.leader === leaderId && orders.turn >= Fight.turn - 1
}

/**
 * Ordre du chef `leaderId` encore valable sur le tableau du module (bulbe : module de son invocateur), sans journal ni message ; null :
 * aucun (chef mort, tableau jamais écrit ou périmé). L'objectif d'un bulbe (`BulbObjectives.ts`, fiche 308) n'existe qu'avec lui.
 */
export function boardOrders(leaderId: number): TeamOrders | null {
	return board !== null && fresh(board, leaderId) ? board : null
}

/**
 * Ordre du chef `leaderId` encore valable (tour courant ou précédent) : sur le tableau si `useBoard` (bulbe, module de son
 * invocateur), sinon dans les messages reçus ; un ordre reçu par message est recopié sur le tableau. Null : aucun. Ordre lu sur le
 * tableau : ligne `[Team] message from #… (board)` (`TEAM_MESSAGE`).
 */
export function receiveOrders(leaderId: number | null, useBoard: boolean): { orders: TeamOrders; source: OrdersSource } | null {
	if (leaderId === null) return null
	if (useBoard && board !== null && fresh(board, leaderId)) {
		const orders = board
		logBoardMessage(orders.leader, () => encodeOrders(orders))
		return { orders, source: "board" }
	}
	let best: TeamOrders | null = null
	for (const message of teamChannel()?.received() ?? []) {
		if (message.author !== leaderId) continue
		const orders = decodeOrders(message.params)
		if (orders !== null && fresh(orders, leaderId) && (best === null || orders.turn > best.turn)) best = orders
	}
	if (best === null) return null
	board = best
	return { orders: best, source: "message" }
}

/** Cible désignée vivante : celle de l'ordre, sinon la règle locale depuis la case du chef (ou `from` sans chef). */
export function designatedFocus(orders: TeamOrders | null, leader: Entity | undefined, from: Cell): Entity | null {
	if (orders !== null && orders.focus !== null) {
		const ordered = aliveEnemies().find((enemy) => enemy.id === orders.focus && enemy.life > 0)
		if (ordered !== undefined) return ordered
	}
	return nearestTo(leader?.cell ?? from, ruleTargets())
}

function damages(item: Weapon | Chip): boolean {
	return item.features.some((feature) => feature.type === Effect.DAMAGE)
}

/**
 * Le suiveur peut toucher `focus` ce tour : une case de tir native d'une arme (PT : coût, +1 si elle n'est pas en main) ou d'une
 * puce de dégâts prête est dans sa zone atteignable. Approximation sans le faisceau (cases natives, pas les enchaînements ni le
 * danger) : le livre, restreint à `focus`, reste juge du tir, du repli et de l'approche.
 */
export function focusInReach(me: Me, focus: Entity, reachable: ReachableCells | null): boolean {
	if (reachable === null) return false
	const reached = (cells: readonly Cell[]): boolean => cells.some((cell) => reachable.canReach(cell))
	for (const weapon of me.weapons) {
		const cost = weapon.cost + (me.weapon !== null && me.weapon.id === weapon.id ? 0 : 1)
		if (cost <= me.tp && damages(weapon) && reached(Fight.weaponCells(focus, weapon))) return true
	}
	// Entité sans `chipCells` (vue construite à la main, tests) : portée et forme de lancer, sans ligne de vue.
	const chipCells = (chip: Chip): readonly Cell[] => typeof me.chipCells === "function" ? me.chipCells(chip, focus)
		: [...reachable.entries()].map((entry) => entry.cell).filter((cell) => {
			const dx = focus.cell.x - cell.x, dy = focus.cell.y - cell.y, range = Math.abs(dx) + Math.abs(dy)
			return range >= chip.minRange && range <= chip.maxRange && isCellInLaunchPattern(chip.launchType, dx, dy)
		})
	for (const chip of me.chips) {
		if (chip.currentCooldown === 0 && chip.cost <= me.tp && damages(chip) && reached(chipCells(chip))) return true
	}
	return false
}

/**
 * Tour du suiveur ou du bulbe : cible désignée (ordre reçu du chef, sinon règle locale) et son id si elle est touchable ce tour
 * (le livre ne vise alors qu'elle) ; `undefined` sinon (le livre choisit librement). `useBoard` : bulbe, ordre lu sur le tableau
 * du module de son invocateur. Une ligne `[Team] follow`.
 */
export function followerFocus(me: Me, leaderId: number, reachable: ReachableCells | null, useBoard = false): number | undefined {
	const received = receiveOrders(leaderId, useBoard)
	const leader = Fight.getAllies().find((ally) => ally.id === leaderId)
	const focus = designatedFocus(received?.orders ?? null, leader, me.cell)
	if (focus === null) return undefined
	const reach = focusInReach(me, focus, reachable)
	log(() => `[Team] follow leader #${leaderId}: focus #${focus.id} (${received?.source ?? "local rule"}), ` +
		`${reach ? "in reach: book targets it only" : "out of reach: free targeting"}`, LOG_CONTEXT.STRATEGY)
	return reach ? focus.id : undefined
}
