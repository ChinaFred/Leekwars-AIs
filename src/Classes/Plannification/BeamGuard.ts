// @version:5.8
// file version: 5
import { type GuardDanger, type GuardFacts, guardCredit, guardDangerOf } from "./AllyGuard.js"
import type { CareBase, CareStats } from "../Context/ItemCare.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import { type AllyTarget, BEAM_DEPTH, type SimEnemy } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { moveEnemy } from "./BeamNext.js"
import { shackledAfter, weakeningOf } from "./BeamShackle.js"

/**
 * Valeur d'une protection d'allié lancée par moi à un tour du faisceau (fiches 146 et 318, `AllyGuard.guardCredit`), chaque phase qu'elle couvre au
 * danger de la case de l'allié à SON tour (fiche 320) : la 1re, celle qui suit le tour `k` du lancer, sur les ennemis de l'état ; chacune des
 * suivantes, jusqu'au dernier tour simulé (`BEAM_DEPTH`, ou mon dernier tour du combat, `BeamEnv.end`), sur ces ennemis avancés d'un tour de plus vers
 * ma case finale du tour `k` (`enemiesAfter`, l'hypothèse de `nextState` ; mes tours suivants supposés sur cette case) ; au-delà, le danger de la
 * dernière lecture. Avant : toutes au danger de la 1re ; un casque posé maintenant, dont la 2e phase tombe au tour suivant où l'ennemi s'approche, y
 * valait moins que reporté (combat 55375835, bulbe #7, tours 1, 3 et 4). La valeur dépend donc de ma case finale : `BeamExpand` n'essaie une
 * protection qu'aux cases où elle vaut quelque chose, `stepOf` la lit à la case finale de l'étape. Chaque phase compte au poids de son tour relatif
 * à celui du lancer (fiche 321, `laterWeight`, l'étape du tour `k` étant pesée par `TURN_WEIGHTS[k]`) : la même phase pèse pareil, couverte par
 * une protection posée maintenant ou au tour suivant. Fiche 185 : les ennemis que l'étape tue (`removed`, cibles et leurs invocations) ne
 * comptent dans le danger d'aucune phase (leur part retirée, la fraction de perte lue sans eux) : ce que l'allié n'en subira plus est le crédit de
 * la mise à mort (`TurnOutcome.spared`), pas celui de la protection.
 */

/**
 * Dangers des phases d'une protection lus pour un allié : la 1re (`first`), les suivantes (`later`). `cells` : cases des ennemis de chaque phase
 * suivante lue (`enemiesAfter`), « - » sans phase suivante. Ces phases ne dépendent de ma case finale que par ces cases : deux cases finales qui y
 * placent les ennemis ont les mêmes dangers de phase (fiche 164).
 */
interface PhaseDangers { readonly first: GuardDanger; readonly later: readonly GuardDanger[]; readonly cells: string }

/** Valeur d'une protection avant le facteur de l'allié, et les dangers de ses phases quand ils diffèrent (journal, `TurnStep.guardPhases`). */
export interface GuardRead { readonly value: number; readonly phases?: readonly number[] }

/**
 * Lectures par recherche : danger d'une case d'allié par ennemis (un tableau par état, ou avancé de cet état) et (tour, case) ; dangers des phases
 * par (ennemis de l'état, tour, case, case finale) ; valeur par faits lus de l'allié (un objet par état, fiche 318) et (puce, statistiques, case finale),
 * et (fiche 164) par (puce, statistiques, tour, case de l'allié, cases des ennemis avancés : `PhaseDangers.cells`), partagée entre cases finales.
 */
interface GuardMemo {
	readonly dangers: WeakMap<readonly SimEnemy[], Map<number, GuardDanger>>
	readonly phases: WeakMap<readonly SimEnemy[], Map<string, PhaseDangers>>
	readonly values: WeakMap<GuardFacts, Map<string, GuardRead>>
	readonly shared: WeakMap<GuardFacts, Map<string, GuardRead>>
}

const NOTHING: GuardRead = { value: 0 }
const guards = new WeakMap<BeamEnv, GuardMemo>()

/** Ennemis avancés, par (tableau d'ennemis, case finale). */
const advanced = new WeakMap<readonly SimEnemy[], Map<number, readonly SimEnemy[]>>()

/**
 * Ennemis de `enemies` après la phase adverse qui suit mon tour fini sur `to` (hypothèse de `nextState`) : chaque vivant avancé vers `to` de ses PM
 * moins ceux de ses entraves (`moveEnemy`, même mémoire), ses entraves un tour de moins ; un mort tel quel. Ni dégâts ni morts de mon tour, ni
 * entraves qu'il pose : seules les cases et les entraves portées, que lit le danger d'une case (`BeamEnv.partsAt`).
 */
function enemiesAfter(env: BeamEnv, enemies: readonly SimEnemy[], to: Cell): readonly SimEnemy[] {
	let memo = advanced.get(enemies)
	if (memo === undefined) advanced.set(enemies, memo = new Map())
	let next = memo.get(to.id)
	if (next === undefined) {
		next = enemies.map((enemy): SimEnemy => {
			if (!(enemy.life > 0)) return enemy
			const marks = enemy.shackled
			const cell = moveEnemy(env, enemy, to, marks === undefined ? 0 : weakeningOf(marks).mp)
			const shackled = shackledAfter(marks)
			return shackled === undefined ? { enemy: enemy.enemy, life: enemy.life, cell } : { enemy: enemy.enemy, life: enemy.life, cell, shackled }
		})
		memo.set(to.id, next)
	}
	return next
}

/**
 * Danger de la case de `ally` au tour `turn` sur les ennemis `enemies` : parts (`BeamEnv.partsAt`) et fraction apprise, lus une fois ; sans les
 * ennemis `removed` (tués par l'étape), relus à chaque fois.
 */
function dangerAt(env: BeamEnv, memo: GuardMemo, enemies: readonly SimEnemy[], ally: AllyTarget, turn: number, removed: readonly number[]): GuardDanger {
	if (removed.length > 0) {
		env.budget.tick(1)
		const parts = (env.partsAt?.(ally.cell, turn, enemies) ?? []).filter((part) => !removed.includes(part.enemyId))
		return guardDangerOf(parts, env.lossRateAt?.(ally.cell, turn, enemies, removed))
	}
	let byCell = memo.dangers.get(enemies)
	if (byCell === undefined) memo.dangers.set(enemies, byCell = new Map())
	const at = turn * 4096 + ally.cell.id
	let danger = byCell.get(at)
	if (danger === undefined) {
		env.budget.tick(1)
		byCell.set(at, danger = guardDangerOf(env.partsAt?.(ally.cell, turn, enemies) ?? [], env.lossRateAt?.(ally.cell, turn, enemies, [])))
	}
	return danger
}

/** Phases lues après la 1re pour la protection `care` lancée au tour `k` : au plus sa durée moins un (vie max : `BEAM_DEPTH`), jusqu'au dernier tour simulé. */
function laterReads(env: BeamEnv, care: CareBase, k: number): number {
	const phases = Math.max(care.turns, care.vitality > 0 ? BEAM_DEPTH : 0)
	return Math.max(0, Math.min(phases - 1, (env.end?.last ?? BEAM_DEPTH - 1) - k))
}

function memoOf(env: BeamEnv): GuardMemo {
	let memo = guards.get(env)
	if (memo === undefined) guards.set(env, memo = { dangers: new WeakMap(), phases: new WeakMap(), values: new WeakMap(), shared: new WeakMap() })
	return memo
}

/**
 * Dangers des phases de la protection `care` sur `ally`, lancée au tour `k` depuis l'état d'ennemis `enemies`, ma case finale `to`, sans les
 * ennemis `removed`.
 */
function phaseDangersOf(
	env: BeamEnv, memo: GuardMemo, enemies: readonly SimEnemy[], care: CareBase, ally: AllyTarget, k: number, to: Cell, removed: readonly number[]
): PhaseDangers {
	const reads = laterReads(env, care, k)
	let byKey = memo.phases.get(enemies)
	if (byKey === undefined) memo.phases.set(enemies, byKey = new Map())
	const key = `${k}:${ally.cell.id}:${reads}:${reads > 0 ? to.id : -1}${removed.length > 0 ? `:-${removed.join(",")}` : ""}`
	let found = byKey.get(key)
	if (found === undefined) {
		const first = dangerAt(env, memo, enemies, ally, k, removed)
		const later: GuardDanger[] = []
		let list = enemies
		let cells = reads > 0 ? "" : "-"
		for (let j = 1; j <= reads; j++) {
			list = enemiesAfter(env, list, to)
			later.push(dangerAt(env, memo, list, ally, k + j, removed))
			for (const enemy of list) cells += `${enemy.cell.id},`
			cells += "|"
		}
		byKey.set(key, found = { first, later, cells })
	}
	return found
}

/**
 * Protection `care` de la puce `chip` (règles de relance `relaunch`) sur l'allié `ally`, lancée par moi au tour `k` du faisceau depuis l'état
 * d'ennemis `enemies`, ma case finale `to`, aux statistiques `stats` du tour (résistance et sagesse boostées, critique) : `guardCredit` sur les
 * dangers de ses phases (en tête du fichier), chacune au poids de son tour relatif au tour `k`, avant le facteur de l'allié ; avec ces dangers
 * s'ils diffèrent. Rien sans faits lus sur l'allié. Fiche 164 : `guardCredit` une fois par cases des ennemis avancés (`PhaseDangers.cells`), pas une
 * fois par case finale (niveau 2 du livre de GrosPoivreau, rejeu des versions 14 et 15 : 32 062 lectures, autant d'évaluations, 17,1 M d'opérations
 * modélisées sur 527 M).
 */
export function guardReadOf(
	env: BeamEnv, enemies: readonly SimEnemy[], chip: Chip, care: CareBase, relaunch: { readonly stacks: boolean; readonly locked: boolean },
	ally: AllyTarget, stats: CareStats, k: number, to: Cell, removed: readonly number[] = []
): GuardRead {
	const facts = ally.guard
	if (facts === undefined) return NOTHING
	const memo = memoOf(env)
	let values = memo.values.get(facts)
	if (values === undefined) memo.values.set(facts, values = new Map())
	const reads = laterReads(env, care, k)
	const gone = removed.length > 0 ? `:-${removed.join(",")}` : ""
	const key = `${chip.id}:${stats.resistance}:${stats.wisdom}:${stats.agility}:${reads > 0 ? to.id : -1}${gone}`
	let read = values.get(key)
	if (read === undefined) {
		const { first, later, cells } = phaseDangersOf(env, memo, enemies, care, ally, k, to, removed)
		let shared = memo.shared.get(facts)
		if (shared === undefined) memo.shared.set(facts, shared = new Map())
		const same = `${chip.id}:${stats.resistance}:${stats.wisdom}:${stats.agility}:${k}:${ally.cell.id}:${cells}${gone}`
		read = shared.get(same)
		if (read === undefined) {
			const value = guardCredit({ chip, care, ...relaunch }, facts, first, stats, env.objective, isAllySummon(env.me), later, k)
			read = later.some((next) => next.danger !== first.danger) ? { value, phases: [first.danger, ...later.map((next) => next.danger)] } : { value }
			shared.set(same, read)
		}
		values.set(key, read)
	}
	return read
}

/** Valeur de la protection (`guardReadOf`) au facteur de l'allié (`AllyTarget.guardFactor`, chef élu) ; 0 sans faits lus sur l'allié. */
export function guardValueOf(
	env: BeamEnv, enemies: readonly SimEnemy[], chip: Chip, care: CareBase, relaunch: { readonly stacks: boolean; readonly locked: boolean },
	ally: AllyTarget, stats: CareStats, k: number, to: Cell
): number {
	return guardReadOf(env, enemies, chip, care, relaunch, ally, stats, k, to).value * (ally.guardFactor ?? 1)
}
