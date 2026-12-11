// @version:5.8
// file version: 13
import { aliveEnemies, targetEnemies } from "../Classes/Context/Targets.js"
import type { NextTurnRoute } from "../Classes/Plannification/BookRoute.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { teamChannel } from "./TeamChannel.js"
import { isOurs } from "./TeamRoles.js"

/**
 * Ordres du chef : la CIBLE DÉSIGNÉE de l'équipe (`focus`). Le chef (`TeamRoles.ts`) la fixe en fin de tour : la cible du plan
 * qu'il vient de jouer (meilleur tour du livre), ou, si elle est morte ou s'il n'avait pas de plan du livre, la règle locale.
 * Il publie l'ordre deux fois :
 *   - sur le TABLEAU du module (`board`) : ses bulbes jouent une fonction de son code et le lisent directement ;
 *   - par message (`TeamChannel.ts`) aux poireaux alliés, s'il existe un canal.
 * Le suiveur lit le message du chef (tour courant ou précédent : il peut jouer avant le chef dans le tour) et le recopie sur son
 * propre tableau pour SES bulbes. L'ordre n'impose rien (fiche 302, décision de l'éleveur du 1er décembre) : un bulbe comme un poireau
 * suiveur en tire l'objectif de son tour (`BulbObjectives.ts`, fiches 308 et 312 : soin, boost ou tir sur la cible désignée, combiné à ses
 * poids par son livre).
 * Cible de l'ordre morte : la règle locale (ennemi le plus proche du chef, à égalité le plus petit `id`, `designatedFocus`).
 * Les soins ne passent pas par l'ordre : l'objectif et le livre de chaque allié les choisissent sur les PV visibles au moment de son tour.
 * Perte annoncée (`expected`) : la perte attendue du plan que le chef vient de jouer et ses PV à la publication ; un suiveur en tire les PV que
 * le chef s'attend encore à perdre (`LeaderLoss.ts`) : sa marche vise la portée de ses soins avant le premier coup.
 */
export interface TeamOrders {
	readonly turn: number
	readonly leader: number
	/** Ennemi désigné (id), null s'il n'y en a aucun. */
	readonly focus: number | null
	/**
	 * Perte attendue du plan joué par le chef sur sa case finale (`TacticalPlan.expectedLoss`, > 0) et ses PV à la publication. Absent : aucune
	 * perte attendue, plan du livre absent ou case finale du plan non atteinte.
	 */
	readonly expected?: { readonly loss: number; readonly life: number }
}

const TAG = "kassbi-orders-1"

/** Dernier ordre publié par ce module (chef) ou reçu par lui (suiveur) : lu par les bulbes invoqués depuis ce module. */
let board: TeamOrders | null = null

/**
 * Route du prochain tour de l'invocateur (fiche 328, `BookRoute.nextTurnRoute`) : posée sur le tableau du module à la fin de son tour, avec l'ordre
 * pour le chef (`publishRoute`, `Brain/BookTurn.ts`) ; ses bulbes, qui jouent juste après lui dans ce module, la lisent à leur tour (`routeFor`,
 * `ChiefExit.ts`) avec les cases finales de ceux qui ont déjà joué dans la manche (`takeRouteCell`). Jamais envoyée par message.
 */
export interface PublishedRoute {
	readonly route: NextTurnRoute
	/** Cases finales des bulbes de l'invocateur qui ont déjà joué dans la manche, dans l'ordre. */
	readonly taken: readonly Cell[]
}
let route: { readonly turn: number; readonly owner: number; readonly route: NextTurnRoute; readonly taken: Cell[] } | null = null

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetTeamOrders(): void {
	board = null
	route = null
}

/** Pose la route du prochain tour de `owner` (null : aucune, la précédente est retirée). */
export function publishRoute(owner: Entity, next: NextTurnRoute | null): void {
	route = next === null ? null : { turn: Fight.turn, owner: owner.id, route: next, taken: [] }
}

/** Route publiée par mon invocateur `ownerId` ce tour (tour d'un bulbe : il vient de jouer) et les cases déjà prises ; null sinon. */
export function routeFor(ownerId: number): PublishedRoute | null {
	return route !== null && route.owner === ownerId && route.turn === Fight.turn ? route : null
}

/** Fin du tour d'un bulbe de `ownerId` : sa case finale `cell` est prise pour les bulbes qui jouent après lui dans la manche. */
export function takeRouteCell(ownerId: number, cell: Cell): void {
	if (routeFor(ownerId) !== null) route!.taken.push(cell)
}

export function encodeOrders(orders: TeamOrders): unknown[] {
	const out: unknown[] = [TAG, orders.turn, orders.leader, orders.focus ?? -1]
	if (orders.expected !== undefined) out.push(orders.expected.loss, orders.expected.life)
	return out
}

export function decodeOrders(params: unknown): TeamOrders | null {
	if (!Array.isArray(params) || params[0] !== TAG || params.length < 4) return null
	const [, turn, leader, focus, loss, life] = params as unknown[]
	if (!Number.isInteger(turn) || !Number.isInteger(leader) || !Number.isInteger(focus)) return null
	const orders = { turn: turn as number, leader: leader as number, focus: (focus as number) < 0 ? null : focus as number }
	// Perte annoncée : deux nombres finis, perte > 0 ; sinon l'ordre vaut sans elle.
	if (typeof loss !== "number" || typeof life !== "number" || !Number.isFinite(life) || !(loss > 0) || !Number.isFinite(loss)) return orders
	return { ...orders, expected: { loss, life } }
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

/**
 * Ordre du chef : la cible de son plan si elle vit encore, sinon la règle locale depuis sa case ; `loss` : la perte attendue de son plan joué
 * (`LeaderLoss.plannedLoss`, 0 : aucune), annoncée au dixième de PV avec ses PV de maintenant.
 */
export function issueOrders(leader: Entity, planTarget: Entity | null, loss = 0): { orders: TeamOrders; source: FocusSource } {
	const alive = planTarget === null ? undefined : aliveEnemies().find((enemy) => enemy.id === planTarget.id && enemy.life > 0)
	const focus = alive ?? nearestTo(leader.cell, ruleTargets())
	const expected = Math.round(loss * 10) / 10
	return {
		orders: { turn: Fight.turn, leader: leader.id, focus: focus?.id ?? null, ...(expected > 0 ? { expected: { loss: expected, life: leader.life } } : {}) },
		source: alive === undefined ? "local rule" : "leader plan"
	}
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
 * Tour d'un poireau suiveur : ordre du chef `leaderId` encore valable (tour courant ou précédent) dans les messages reçus, recopié sur le
 * tableau du module pour ses bulbes (`boardOrders`). Null : aucun (le tableau ne change pas).
 */
export function receiveOrders(leaderId: number | null): TeamOrders | null {
	if (leaderId === null) return null
	let best: TeamOrders | null = null
	for (const message of teamChannel()?.received() ?? []) {
		if (message.author !== leaderId) continue
		const orders = decodeOrders(message.params)
		if (orders !== null && fresh(orders, leaderId) && (best === null || orders.turn > best.turn)) best = orders
	}
	if (best === null) return null
	board = best
	return best
}

/** Cible désignée vivante : celle de l'ordre, sinon la règle locale depuis la case du chef (ou `from` sans chef). */
export function designatedFocus(orders: TeamOrders | null, leader: Entity | undefined, from: Cell): Entity | null {
	if (orders !== null && orders.focus !== null) {
		const ordered = aliveEnemies().find((enemy) => enemy.id === orders.focus && enemy.life > 0)
		if (ordered !== undefined) return ordered
	}
	return nearestTo(leader?.cell ?? from, ruleTargets())
}
