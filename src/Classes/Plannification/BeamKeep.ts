// @version:5.8
// file version: 4
import { type Boost, type Stats, criticalChanceOf } from "./BookDamage.js"
import { keptCellOf } from "./BookEnemyModel.js"
import { selfGainOf } from "./BookItem.js"
import { type Combo, EMPTY_COMBO, shapeOf } from "./CombatBook.js"
import type { BeamNode, KeptWorld, Plan, SimEnemy, SimState, TurnStep, Variant } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { nearestAlive, targetOf, wisdomOf } from "./BeamFacts.js"
import { stepOf } from "./BeamStep.js"
import { bestReadyBoost } from "./BeamVariants.js"

/**
 * Deux mondes au tour simulé 2 quand le tour joué presse l'ennemi (fiche 217). Un ennemi est pressé par une étape si je finis plus près de lui
 * qu'au début de mon tour et sur une case où il a une part de la carte de danger du tour : à son tour, il garde sa distance avec la chance
 * `BeamEnv.keepOf` (apprise pendant le combat, `EnemyMemory.keepOf`), sinon il suit l'hypothèse des tours simulés (`BeamEnv.mover`, fiche 214).
 * Le danger du tour joué reste celui de la carte. Chaque étape gardée du tour 2 est relue dans le monde où il garde sa distance (`keptCellOf`) :
 * même case de tir, même case finale, mêmes actions ; combo relu sur sa nouvelle case, danger, progrès et invocation relus par `stepOf`. Si
 * attendre sans rien lancer (sur ma case, ou sur la case la moins dangereuse de ma zone dans ce monde) vaut plus, j'attends : un tir devenu
 * impossible ne m'impose pas une case exposée. Valeur de l'étape (`keptScore`) : (1 − p) × son score + p × son score dans ce monde, au premier
 * ordre si plusieurs ennemis sont pressés (leurs écarts s'ajoutent). Le tour 3 part de l'état où il est resté (`mover`), en un seul monde
 * (limite : il suppose qu'il est resté au tour 2). Rejoué autrement sur 55154104 (combat de la fiche 131, où ILOVEYOU ne recule pas) : le tour 3
 * pesé aussi (ce monde y valant mon tour 2), Kassbi n'avance plus au T8 qui prépare la mise à mort du T12 ; des mondes ouverts par une pression
 * du tour 2, il fuit au T10 au lieu de tirer double_gun x3. Le meilleur tour de ce monde pour toutes les étapes du nœud (au lieu de la même
 * étape) relevait ses étapes faibles et chassait du faisceau les autres tours 1 (test de la fiche 312 : le tir double de Poireautecteur).
 */

/** Monde où un ennemi pressé garde sa distance : son identifiant, sa chance de le faire et l'état simulé où il a reculé. */
export interface KeepWorld { readonly enemyId: number; readonly p: number; readonly state: SimState }

const NO_WORLDS: readonly KeepWorld[] = []

/**
 * Les étapes `kept` du tour simulé `k` de `node`, chacune avec ses mondes où un ennemi pressé garde sa distance (`TurnStep.keep`) : au tour 2
 * seulement, ceux que le tour joué ouvre (`keepWorldsOf`, `keptOf`). Les étapes telles quelles sans monde.
 */
export function keptFor(env: BeamEnv, node: BeamNode, kept: readonly TurnStep[], k: number): readonly TurnStep[] {
	return k === 1 ? keptOf(env, kept, keepWorldsOf(env, node, k), k) : kept
}

/**
 * Mondes du tour simulé 2 (`k` = 1) de `node` : un par ennemi vivant que le tour joué du nœud a pressé, de chance > 0, dont la case recule
 * (`keptCellOf` depuis sa case du tour réel, de ma case de départ à ma case finale) ailleurs que sa case de `node.state`. Vide sans `keepOf`,
 * à tout autre tour, ou sans ennemi pressé.
 */
function keepWorldsOf(env: BeamEnv, node: BeamNode, k: number): readonly KeepWorld[] {
	const keepOf = env.keepOf
	const last = node.steps[0]
	if (keepOf === undefined || k !== 1 || last === undefined || env.partAt === undefined) return NO_WORLDS
	const before = last.plan.state
	const from = before.cell
	const final = last.finalCell
	const fx = from.x, fy = from.y, mx = final.x, my = final.y
	const state = node.state
	let worlds: KeepWorld[] | null = null
	for (let i = 0; i < state.enemies.length; i++) {
		const enemy = state.enemies[i]!
		const was = before.enemies[i]
		if (!(enemy.life > 0) || was === undefined) continue
		const ex = was.cell.x, ey = was.cell.y
		if (!(Math.abs(mx - ex) + Math.abs(my - ey) < Math.abs(fx - ex) + Math.abs(fy - ey))) continue
		const id = enemy.enemy.id
		if (!(env.partAt(final, id, 0, before.enemies) > 0)) continue
		const p = keepOf(id)
		if (!(p > 0)) continue
		const cell = keptCellOf({ cell: was.cell, mp: enemy.enemy.mp }, from, final, (x, y) => Field.cellFromXY(x, y))
		if (cell === enemy.cell) continue
		const enemies = state.enemies.map((other, j) => j === i ? { ...other, cell } : other)
		;(worlds ??= []).push({ enemyId: id, p, state: { ...state, enemies } })
	}
	return worlds ?? NO_WORLDS
}

/**
 * Score de chaque étape gardée (`kept`) du tour simulé `k` dans chaque monde de `worlds` (`TurnStep.keep`) : l'étape relue dans ce monde
 * (`stepIn`), ou attendre sans rien lancer (`waitIn`) si cela vaut plus, sur ma case de l'état ou sur la case de ma zone (à mes PM) où le danger
 * de ce monde est le plus bas (la moins chère en PM à égalité). Les étapes telles quelles sans monde.
 */
function keptOf(env: BeamEnv, kept: readonly TurnStep[], worlds: readonly KeepWorld[], k: number): readonly TurnStep[] {
	if (worlds.length === 0) return kept
	const scores = worlds.map((world) => {
		const state = world.state
		// Zone du tour, celle qu'`expandTurn` a lue pour ce nœud (PM + boost de PM prêt) ; une case au-delà de mes PM demanderait ce boost.
		const zone = env.zone(state, k, state.mp + (bestReadyBoost(env, state, "mp")?.gain ?? 0))
		let safest: Cell = state.cell
		let cost = 0
		let lowest = env.dangerAt(state.cell, k, state.enemies)
		for (const entry of zone.cells) {
			if (entry.cost > state.mp) continue
			const danger = env.dangerAt(entry.cell, k, state.enemies)
			if (danger < lowest || (danger === lowest && entry.cost < cost)) { lowest = danger; safest = entry.cell; cost = entry.cost }
		}
		let wait = waitIn(env, state, k, state.cell, 0).score
		if (safest !== state.cell) wait = Math.max(wait, waitIn(env, state, k, safest, cost).score)
		return kept.map((step) => Math.max(wait, stepIn(env, step, state, k).score))
	})
	return kept.map((step, i) => ({ ...step, keep: worlds.map((world, w): KeptWorld => ({ enemyId: world.enemyId, p: world.p, score: scores[w]![i]! })) }))
}

/** Valeur de l'étape dans l'enchaînement : son score, plus, pour chaque monde où un ennemi garde sa distance, p × (son score dans ce monde − score). */
export function keptScore(step: TurnStep): number {
	let score = step.score
	if (step.keep !== undefined) for (const world of step.keep) score += world.p * (world.score - step.score)
	return score
}

/** Aller sur `cell` (`cost` PM) au tour simulé `k` depuis l'état `state` et y attendre, sans boost ni tir ni soutien (`stepOf`). Une unité de travail. */
function waitIn(env: BeamEnv, state: SimState, k: number, cell: Cell, cost: number): TurnStep {
	env.budget.tick(1)
	const variant: Variant = { boosts: [], cost: 0, tpGain: 0, buffs: [], tp: state.tp, mpGain: 0 }
	return stepOf(env, {
		state, k, target: null, enemyIdx: 0, variantIdx: 0, shotCell: cell, finalCell: cell, beforeMp: cost, afterMp: 0, combo: EMPTY_COMBO, net: 0, variant,
		supports: [], startDistance: nearestAlive(state.enemies, state.cell)?.distance ?? 0, idleCredit: 0
	})
}

/**
 * L'étape `step` relue dans l'état `state` (mêmes ennemis, l'un d'eux sur une autre case) : sa cible déplacée, son combo relu à tous les PT du
 * combo (`readAt`, la suite est abandonnée : un minorant) ; la cible de sa suite déplacée, la suite relue avec les PT laissés par le combo qui
 * achève la cible (sans éclaboussure, minorant), abandonnée si rien ne la touche plus. Une unité de travail par relecture.
 */
function stepIn(env: BeamEnv, step: TurnStep, state: SimState, k: number): TurnStep {
	env.budget.tick(1)
	const plan = step.plan
	const before = plan.state.enemies
	const moved = (enemy: SimEnemy): SimEnemy => state.enemies[before.indexOf(enemy)] ?? enemy
	const tp = plan.variant.tp - plan.supports.reduce((sum, support) => sum + support.cost, 0) - (plan.allyAid?.cost ?? 0) -
		(plan.summon === undefined ? 0 : plan.summon.option.chip.cost)
	const target = plan.target === null ? null : moved(plan.target)
	const book = env.catalog.book
	const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[env.catalog.chipIndex.get(item.ref as Chip)!] === 0
	let next: Plan
	if (target !== null && target !== plan.target) {
		const read = readAt(env, state, plan, target, k, tp, book.maskOf(ready), book.splashMaskOf(ready), state.held, 0)
		const { follow: _dropped, ...rest } = plan
		next = { ...rest, state, target, combo: read.combo, net: read.net }
	} else if (plan.follow !== undefined && moved(plan.follow.target) !== plan.follow.target) {
		const follow = plan.follow
		const other = moved(follow.target)
		const fired = book.selfBoosted ? selfGainOf(book.items, plan.combo.items) : 0
		const read = readAt(env, state, plan, other, k, tp - plan.combo.tp, follow.query.mask & book.maskOf(ready), 0, follow.query.held, fired)
		const { follow: _dropped, ...rest } = plan
		next = read.combo.items.length === 0 ? { ...rest, state, target }
			: { ...rest, state, target, follow: { ...follow, target: other, combo: read.combo, net: read.net } }
	} else next = { ...plan, state, target }
	return stepOf(env, next)
}

/**
 * Combo de `plan` relu sur `target` (case de l'état `state`) depuis sa case de tir, comme `expandTurn` : table de la variante (force, agilité
 * et critiques du tour, `CombatBook.resolveBoost`, plus la force `fired` posée par les tirs d'avant), boucliers de la cible au tour `k`
 * (`targetOf`), classe de case (ligne de vue lue seulement si elle change les items utilisables), masque `mask` et éclaboussures prêtes
 * (`splash`) que la géométrie permet (`env.aim`). Vide à 0 PT ou hors de portée du livre.
 */
function readAt(
	env: BeamEnv, state: SimState, plan: Plan, target: SimEnemy, k: number, tp: number, mask: number, splash: number, held: number, fired: number
): { combo: Combo; net: number } {
	const { catalog } = env
	const book = catalog.book
	const shot = plan.shotCell
	const cell = target.cell
	const dx = shot.x - cell.x
	const dy = shot.y - cell.y
	const distance = Math.abs(dx) + Math.abs(dy)
	if (!(tp > 0) || distance > book.maxDistance) return { combo: EMPTY_COMBO, net: 0 }
	let agility = catalog.base.agility
	const boosts: Boost[] = []
	for (const buff of [...state.buffs, ...plan.variant.buffs]) {
		if (buff.stat === "strength" || buff.stat === "magic") boosts.push({ stat: buff.stat, value: buff.value, turns: Math.max(1, buff.turns) })
		else if (buff.stat === "agility") agility += buff.value
	}
	if (fired !== 0) boosts.push({ stat: "strength", value: fired, turns: 1 })
	const own: Stats = {
		strength: catalog.base.strength, magic: catalog.base.magic, critical: criticalChanceOf(agility), life: state.life, wisdom: wisdomOf(env, state, plan.variant)
	}
	const resolved = book.resolveBoost(own, boosts, 0, targetOf(env, state, target, k))
	const shape = shapeOf(dx, dy)
	const los = book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape) && env.lineOfSight(shot, cell)
	const aimed = splash === 0 ? 0 : env.aim(shot, cell, distance, los, shape) & splash
	const combo = resolved.table.read({ distance, los, shape, tp, mask: mask | aimed, held })
	return { combo, net: combo.total * resolved.netFactor }
}
