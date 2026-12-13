// @version:5.8
// file version: 17
import { aliveEnemies, isTurret, targetEnemies } from "../Classes/Context/Targets.js"
import type { ThreatMap } from "../Classes/Context/ThreatMapView.js"
import type { NextTurnRoute } from "../Classes/Plannification/BookRoute.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { teamChannel } from "./TeamChannel.js"
import { isKin } from "./TeamRoles.js"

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
 * Base à garder (`guard`, 13 décembre 2026) : la tourelle alliée vivante, sinon le chef. Seul un suiveur dont le livre est sauté faute d'opérations
 * la lit (`BaseGuard.ts`, seul ordre imposé) ; les autres n'en font rien. Cases sûres (`safe`, idée de l'éleveur) : au plus `SAFE_CELLS` cases
 * libres à danger 0 de la carte de danger que le chef a calculée à son tour (ses cases atteignables), les plus proches de la base ; le même
 * suiveur, qui n'a pas de carte, marche vers l'une d'elles. La carte date du début du tour du chef : indication, pas garantie.
 * Posture (`assault`, `TeamStance.ts`) : en net surnombre, le chef ordonne l'assaut ; chaque poireau des nôtres joue alors son profil avec la
 * défense un cran plus bas, tant que l'ordre tient.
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
	/** Base à garder (id d'un allié) pour un suiveur à court d'opérations ; absent : aucune. */
	readonly guard?: number
	/** Cases sûres de la carte du chef (coordonnées) ; absent : aucune connue. */
	readonly safe?: readonly { readonly x: number; readonly y: number }[]
	/** Posture d'assaut ordonnée à l'équipe (`TeamStance.ts`) ; absent : posture normale. */
	readonly assault?: true
	/** Défense de la base (`BaseDefense.ts`) : la cible de l'ordre est l'agresseur de notre tourelle ; absent : cible ordinaire. */
	readonly defend?: true
}

/** Cases sûres jointes à un ordre, au plus. */
export const SAFE_CELLS = 4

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
	const tail = orders.guard !== undefined || orders.assault === true || orders.defend === true
	if (orders.expected !== undefined || tail) out.push(orders.expected?.loss ?? 0, orders.expected?.life ?? 0)
	// Base (−1 : aucune), drapeaux (1 : assaut, 2 : défense de la base), puis les cases sûres à plat.
	if (tail) out.push(orders.guard ?? -1, (orders.assault === true ? 1 : 0) + (orders.defend === true ? 2 : 0))
	if (orders.guard !== undefined && orders.safe !== undefined) for (const cell of orders.safe) out.push(cell.x, cell.y)
	return out
}

export function decodeOrders(params: unknown): TeamOrders | null {
	if (!Array.isArray(params) || params[0] !== TAG || params.length < 4) return null
	const [, turn, leader, focus, loss, life, guard, stance] = params as unknown[]
	if (!Number.isInteger(turn) || !Number.isInteger(leader) || !Number.isInteger(focus)) return null
	const orders = {
		turn: turn as number, leader: leader as number, focus: (focus as number) < 0 ? null : focus as number,
		...(Number.isInteger(guard) && (guard as number) >= 0 ? { guard: guard as number } : {}),
		...(Number.isInteger(stance) && ((stance as number) & 1) === 1 ? { assault: true as const } : {}),
		...(Number.isInteger(stance) && ((stance as number) & 2) === 2 ? { defend: true as const } : {}),
		...safeFrom(params.slice(8))
	}
	// Perte annoncée : deux nombres finis, perte > 0 ; sinon l'ordre vaut sans elle.
	if (typeof loss !== "number" || typeof life !== "number" || !Number.isFinite(life) || !(loss > 0) || !Number.isFinite(loss)) return orders
	return { ...orders, expected: { loss, life } }
}

/** Cases sûres d'un ordre reçu : paires d'entiers à plat, `SAFE_CELLS` au plus ; mal formées : aucune. */
function safeFrom(flat: readonly unknown[]): { safe?: { x: number; y: number }[] } {
	if (flat.length === 0 || flat.length % 2 !== 0 || flat.length > SAFE_CELLS * 2 || !flat.every((value) => Number.isInteger(value))) return {}
	const safe: { x: number; y: number }[] = []
	for (let i = 0; i < flat.length; i += 2) safe.push({ x: flat[i] as number, y: flat[i + 1] as number })
	return { safe }
}

/** Cases sûres de la carte `threat` du chef : libres, danger 0, les plus proches de `near` (puis plus petit `id`), `SAFE_CELLS` au plus. */
export function safeCells(threat: ThreatMap | null, near: Cell): { x: number; y: number }[] {
	if (threat === null) return []
	const cells: Cell[] = []
	for (const entry of threat.entries()) if (entry.danger === 0 && entry.cell.entity === null) cells.push(entry.cell)
	cells.sort((a, b) => distance(a, near) - distance(b, near) || a.id - b.id)
	return cells.slice(0, SAFE_CELLS).map((cell) => ({ x: cell.x, y: cell.y }))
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

export type FocusSource = "leader plan" | "local rule" | "base defense"

/**
 * Ordre du chef : la cible de son plan si elle vit encore, sinon la règle locale depuis sa case ; `loss` : la perte attendue de son plan joué
 * (`LeaderLoss.plannedLoss`, 0 : aucune), annoncée au dixième de PV avec ses PV de maintenant.
 */
export function issueOrders(
	leader: Entity, planTarget: Entity | null, loss = 0, threat: ThreatMap | null = null, assault = false, aggressor: Entity | null = null
): { orders: TeamOrders; source: FocusSource } {
	const alive = planTarget === null ? undefined : aliveEnemies().find((enemy) => enemy.id === planTarget.id && enemy.life > 0)
	// Défense de la base (`BaseDefense.ts`) : l'agresseur de notre tourelle passe devant la cible de mon plan.
	const defend = aggressor !== null && aggressor.life > 0
	const focus = defend ? aggressor : alive ?? nearestTo(leader.cell, ruleTargets())
	const expected = Math.round(loss * 10) / 10
	// Base à garder : la tourelle alliée vivante, sinon moi (le chef).
	const base = Fight.getAllies().find((ally) => ally.life > 0 && isTurret(ally)) ?? leader
	const guard = base.id
	const safe = safeCells(threat, base.cell)
	return {
		orders: { turn: Fight.turn, leader: leader.id, focus: focus?.id ?? null, ...(expected > 0 ? { expected: { loss: expected, life: leader.life } } : {}), guard, ...(safe.length > 0 ? { safe } : {}), ...(assault ? { assault: true as const } : {}), ...(defend ? { defend: true as const } : {}) },
		source: defend ? "base defense" : alive === undefined ? "local rule" : "leader plan"
	}
}

/**
 * Publie l'ordre : tableau du module (bulbes), puis, s'il reste un autre allié vivant des nôtres (poireau ou bulbe, `isKin`),
 * message à l'équipe si le canal existe et ligne `[Team] orders`. Seul des nôtres, rien n'est envoyé ni journalisé.
 */
export function publishOrders(orders: TeamOrders, from: FocusSource): void {
	board = orders
	if (!Fight.getAllies().some((ally) => ally.id !== orders.leader && ally.life > 0 && isKin(ally))) return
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
