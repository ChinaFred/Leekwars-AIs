// @version:5.8
// file version: 2
import { areaFactor, areaOffsets, launchAllowed } from "../Context/ItemReach.js"
import { MOVE_NEIGHBOR_OFFSETS } from "../Context/ReachableCells.js"
import { type ItemInfo, infoOf } from "../Context/ShotPlan.js"
import type { BeamEnv } from "./BeamEnv.js"
import type { SimEnemy } from "./BeamTypes.js"
import type { BulbModel } from "./BookSummon.js"
import { WalkGrid } from "./BookWalk.js"

/**
 * Contact d'un bulbe (fiches 309 et 183) : premier de ses tours (0 : le prochain ; pour un bulbe invoqué, celui de l'invocation, juste après
 * moi) où il peut tirer sur un ennemi vivant. Son caillou ne compte qu'à partir de lui (`SummonFacts.bulbContact`), à l'invocation
 * (`BeamSummon.summonOf`) comme pour un bulbe vivant (`BookEntities.bulbLifeOf` : sa mort, le prix de ses PV, sa protection). Forme MESURÉE
 * (fiche 183, moindres carrés sur le poids du caillou Σ S(k) que la valeur lit, validation croisée par version ; 4 052 tours de bulbe glacé et
 * rocheux, v15, v20, v29 à v35, dont 409 invocations ; mort ou fin du combat : censure) :
 * - 0 s'il tire ce tour : une case qu'il atteint avec ses PM (marche : ni obstacle ni autre entité, `WalkGrid`) d'où une de ses puces à dégâts
 *   touche l'ennemi, portée, motif, ligne de vue, et zone de la puce comprise (case visée à côté de l'ennemi) ; laser : tir direct seulement ;
 * - sinon `BULB_CONTACT_DELAY` + max(1, ⌈écart / (ses PM + PM de l'ennemi)⌉), écart = distance de Manhattan − portée max de ses puces à
 *   dégâts − ses PM, le plus tôt sur les ennemis vivants ; case inconnue (invocation future, `closer` = portée de la puce d'invocation) :
 *   `BULB_CONTACT_DELAY` + ⌈écart / vitesse⌉, 0 à portée.
 * Erreur rapportée à celle de la règle d'avant (Manhattan seule, sans retard) : 0,24 sur tous les tours (meilleure dans 9 versions sur 9), 0,36
 * sur les invocations (8 sur 9) ; la vitesse λ × PM ennemis avec λ appris seul : 0,87 et 0,89 (λ 0,1 à 0,3) ; avec le test du tir et le retard,
 * λ appris 0,85 à 1 : gardé à 1. Versions hors de l'ajustement (v1 à v14, v21 à v28, v36) : 0,26 et 0,30. Distance de marche jusqu'à la zone de
 * tir au lieu de Manhattan : 0,19 et 0,30, non retenue (un parcours de la carte par case d'invocation). Avant : 0 dès que la distance de
 * Manhattan était sous sa portée et ses PM, même derrière un obstacle ou sans vue (30 % des invocations, dont 38 % sans tir possible à ce tour),
 * et le bulbe vivant comptait son caillou dès ce tour, où qu'il soit. Au tour joué, l'ordre du chef pose la même question (fiche 327,
 * `BulbObjectives.contactDamage`) : le tir de l'objectif d'un bulbe vaut ce qu'il touche depuis sa zone, 0 si aucune case ne tire.
 */

/**
 * Retard du contact d'un bulbe qui ne tire pas ce tour, en tours de bulbe : MESURÉ (fiche 183, moindres carrés sur le poids du caillou, validation
 * croisée par version) : 1 dans les 9 versions sur les invocations (0 : erreur 0,73 de la règle d'avant ; 2 : 0,48 ; 1 : 0,36) ; sur tous les tours,
 * 2 ferait un peu mieux (0,21 contre 0,24), pas sur les invocations (hypothèse : le bulbe vivant restait loin aussi parce que sa vie valait trop,
 * ce que cette fiche corrige).
 */
export const BULB_CONTACT_DELAY = 1

/** Un ennemi tel que le contact le lit : sa case et ses PM (totaux courants). */
export interface ContactFoe { readonly cell: Cell; readonly mp: number }

/**
 * Terrain du test « il tire ce tour » : cases praticables (`WalkGrid` : obstacles, entités du tour réel), ligne de vue, une unité de travail par
 * case parcourue, et réponses déjà lues (par modèle, case et cases des ennemis).
 */
export interface ContactGround {
	readonly grid: WalkGrid
	lineOfSight(from: Cell, to: Cell): boolean
	tick(units: number): void
	readonly shots: WeakMap<BulbModel, Map<string, boolean>>
}

/** Un bulbe vivant tel que son contact le lit : son id (il ne bloque ni sa marche ni sa vue), sa case, son modèle. */
export interface BulbBody { readonly id: number; readonly cell: Cell; readonly model: BulbModel }

/** Puce à dégâts du bulbe : lancer, cases de sa zone qui prennent des dégâts (`areaFactor` > 0), portée zone comprise. */
interface Strike { readonly info: ItemInfo; readonly offsets: readonly (readonly [number, number])[]; readonly reach: number }

const strikesMemo = new WeakMap<BulbModel, readonly Strike[]>()

function strikesOf(model: BulbModel): readonly Strike[] {
	let strikes = strikesMemo.get(model)
	if (strikes === undefined) {
		strikes = model.chips.map((chip) => {
			const info = infoOf(chip)
			const offsets = areaOffsets(info.area).filter(([dx, dy]) => areaFactor(Math.abs(dx) + Math.abs(dy)) > 0)
			let reach = info.maxRange
			for (const [dx, dy] of offsets) reach = Math.max(reach, info.maxRange + Math.abs(dx) + Math.abs(dy))
			return { info, offsets, reach }
		})
		strikesMemo.set(model, strikes)
	}
	return strikes
}

/**
 * Contact du bulbe `model` depuis `from` sur les ennemis vivants `foes` (forme de la fiche 183, en tête du fichier). `ground` null : case du bulbe
 * inconnue (invocation future, `closer` : portée de la puce d'invocation en plus). Infini sans ennemi qui puisse être rejoint.
 */
export function contactTurn(model: BulbModel, from: Cell, foes: readonly ContactFoe[], closer: number, ground: ContactGround | null): number {
	const mp = Math.max(0, model.mp)
	const reach = model.book.maxDistance + mp + Math.max(0, closer)
	// Portée de ses puces à dégâts zone comprise, plus ses PM : au-delà, aucun tir ce tour (la marche est au moins la distance de Manhattan).
	let strike = mp
	for (const item of strikesOf(model)) strike = Math.max(strike, item.reach + mp)
	const fx = from.x, fy = from.y
	const ex: number[] = [], ey: number[] = []
	let walk = Number.POSITIVE_INFINITY
	let near = false
	for (const foe of foes) {
		const x = foe.cell.x, y = foe.cell.y
		ex.push(x); ey.push(y)
		const distance = Math.abs(x - fx) + Math.abs(y - fy)
		const gap = distance - reach
		const speed = mp + (Number.isFinite(foe.mp) ? Math.max(0, foe.mp) : 0)
		walk = Math.min(walk, gap <= 0 ? 0 : speed > 0 ? Math.ceil(gap / speed) : Number.POSITIVE_INFINITY)
		if (distance <= strike) near = true
	}
	if (ground === null) return walk + BULB_CONTACT_DELAY
	if (near && shootsNow(model, from, fx, fy, foes, ex, ey, ground)) return 0
	return Math.max(1, walk) + BULB_CONTACT_DELAY
}

/**
 * Le bulbe tire-t-il ce tour : parcours en largeur depuis `from` jusqu'à ses PM sur les cases praticables (`ground.grid`), et, de chaque case
 * atteinte, une puce à dégâts sur un ennemi : sur sa case (portée, motif, vue), ou sur une case de sa zone (sur la carte, non obstacle, portée,
 * motif, vue). Réponse gardée par modèle, case de départ et cases des ennemis.
 */
function shootsNow(
	model: BulbModel, from: Cell, fx: number, fy: number, foes: readonly ContactFoe[], ex: readonly number[], ey: readonly number[], ground: ContactGround
): boolean {
	let byModel = ground.shots.get(model)
	if (byModel === undefined) ground.shots.set(model, byModel = new Map())
	let key = `${from.id}`
	for (const foe of foes) key += `:${foe.cell.id}`
	const known = byModel.get(key)
	if (known !== undefined) return known
	const grid = ground.grid
	const strikes = strikesOf(model)
	const mp = Math.max(0, model.mp)
	const fires = (shot: Cell, sx: number, sy: number): boolean => {
		for (let i = 0; i < foes.length; i++) {
			const dx = ex[i]! - sx, dy = ey[i]! - sy
			const distance = Math.abs(dx) + Math.abs(dy)
			for (const item of strikes) {
				if (distance > item.reach) continue
				const info = item.info
				if (launchAllowed(info, dx, dy) && (!info.needsLos || ground.lineOfSight(shot, foes[i]!.cell))) return true
				for (const [ox, oy] of item.offsets) {
					if (!launchAllowed(info, dx + ox, dy + oy)) continue
					const target = grid.cellAt(ex[i]! + ox, ey[i]! + oy)
					if (target === null || target.obstacle || (info.needsLos && !ground.lineOfSight(shot, target))) continue
					return true
				}
			}
		}
		return false
	}
	const cells: Cell[] = [from], xs = [fx], ys = [fy], steps = [0]
	const seen = new Set<number>([from.id])
	let found = false
	for (let head = 0; head < cells.length && !found; head++) {
		ground.tick(1)
		const x = xs[head]!, y = ys[head]!
		if (fires(cells[head]!, x, y)) { found = true; break }
		if (steps[head]! >= mp) continue
		for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
			const next = grid.cellAt(x + dx, y + dy)
			if (next === null || seen.has(next.id) || !grid.walkable(next)) continue
			seen.add(next.id)
			cells.push(next); xs.push(x + dx); ys.push(y + dy); steps.push(steps[head]! + 1)
		}
	}
	byModel.set(key, found)
	return found
}

/** Terrain du contact par recherche : grille du tour réel (moi compris : ma case réelle est libre dans l'état simulé), vue et budget du faisceau. */
const grounds = new WeakMap<BeamEnv, ContactGround>()

function groundOf(env: BeamEnv): ContactGround {
	let ground = grounds.get(env)
	if (ground === undefined) {
		grounds.set(env, ground = {
			grid: new WalkGrid(env.me.id, null, env.budget), lineOfSight: (from, to) => env.lineOfSight(from, to), tick: (units) => env.budget.tick(units),
			shots: new WeakMap()
		})
	}
	return ground
}

/**
 * Contact du bulbe `model` posé en `from` dans un état du faisceau, sur ses ennemis vivants (`lives` > 0) : à l'invocation (`closer` 0, terrain
 * de la recherche) ; invocation future depuis ma case (`closer` : portée de la puce, case inconnue, `env` absent).
 */
export function bulbContactOf(
	model: BulbModel, from: Cell, enemies: readonly SimEnemy[], lives: readonly number[], closer: number, env: BeamEnv | null
): number {
	const foes: ContactFoe[] = []
	enemies.forEach((enemy, i) => { if (lives[i]! > 0) foes.push({ cell: enemy.cell, mp: enemy.enemy.mp }) })
	return contactTurn(model, from, foes, closer, env === null ? null : groundOf(env))
}

/**
 * Contact d'un bulbe vivant au tour réel (fiche 183), depuis sa case, sur les ennemis vivants `enemies` : terrain du tour (`Field`), sa vue sans
 * son propre corps (`Field.lineOfSight` avec son id : ni l'appelant ni lui ne bloquent). Aucun ennemi vivant placé : 0, la lecture d'avant (sans
 * ennemi vivant, le plafond par leurs PV retire déjà le caillou).
 */
export function livingContactOf(body: BulbBody, enemies: readonly Entity[]): number {
	const foes: ContactFoe[] = []
	for (const enemy of enemies) if (enemy.life > 0 && enemy.cell != null) foes.push({ cell: enemy.cell, mp: enemy.mp })
	if (foes.length === 0) return 0
	const id = body.id
	return contactTurn(body.model, body.cell, foes, 0, {
		grid: new WalkGrid(id), lineOfSight: (from, to) => Field.lineOfSight(from, to, [id]), tick() {}, shots: new WeakMap()
	})
}
