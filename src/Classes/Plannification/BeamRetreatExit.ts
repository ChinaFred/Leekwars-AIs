// @version:5.8
// file version: 3
import { LOG_CONTEXT, log, logSearchCut } from "../../Toolbox/Logger.js"
import { type StateFacts, boundExposure, factsOf, shieldedExposure, stateDanger } from "./BeamFacts.js"
import { type BeamNode, type Plan, type SimEnemy, type SimState, TURN_WEIGHTS, type TurnStep, type Zone } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { moveEnemy } from "./BeamNext.js"
import { debuffAt, phaseEnemiesOf, shackledAfter, weakeningOf } from "./BeamShackle.js"

/**
 * Repli à deux candidats (fiche 158). Au tour joué, chaque groupe d'actions reçoit sa case de repli (`BeamRefine.bestRetreat` : moindre danger,
 * puis moindre coût). Un coin sans danger mais sans issue battait ainsi une case aussi sûre et ouverte : 55324908 T52, Kassbi recule en 0
 * (12 cases atteintes au tour suivant) plutôt qu'en 229 (50), mort au tour 55 ; les tours simulés suivants partaient tous du coin.
 * Le groupe garde sa case de repli et gagne, quand elle diffère, la case de MEILLEURE SORTIE : parmi les `RETREAT_EXITS` cases de moindre danger
 * que son repli atteint, celle de moindre perte attendue de la case + `TURN_WEIGHTS[1]` / `TURN_WEIGHTS[0]` × perte attendue de sa meilleure
 * sortie au tour suivant (`bestExitOf`). Ce calcul ne fait que désigner la case : les deux étapes de repli sont notées par le score (`stepOf`),
 * dans le même groupe d'actions ; le faisceau garde la meilleure au tour 1 et porte l'autre en plus jusqu'aux tours simulés (`carryExits`),
 * dont le danger tranche. Aucun terme ajouté au score. Niveaux 2 et 3 : la règle du danger seul.
 */

/**
 * Cases de repli d'un groupe dont la sortie est lue : les `RETREAT_EXITS` de moindre danger (puis de moindre coût), la case de repli comprise.
 * Chiffré au banc (fiche 158, joué par v2) : 2 ne corrige pas 55324908 T52 (11 tours changés sur 440, travail médian +3,9 %), 4 le corrige
 * (22, +7,1 %), 6 n'apporte rien de plus pour 24 tours changés (+7,6 %). Au-delà, la garde `COUPURE [repli]` saute le groupe.
 */
export const RETREAT_EXITS = 4

/** Une case de repli lue : sa case, son danger (cibles tuées retirées), la perte attendue de la case et celle de sa meilleure sortie (PV). */
export interface ExitCell { readonly cell: Cell; readonly danger: number; readonly own: number; readonly exit: number }

/** Case de meilleure sortie d'un groupe : son rang parmi les cases lues (0 : la case de repli) et la lecture de la case de repli et de la sienne. */
export interface ExitChoice { readonly at: number; readonly retreat: ExitCell; readonly best: ExitCell }

/**
 * Lectures d'une recherche : groupes lus, sorties lues (hors mémo), opérations, coût du groupe le plus cher, groupes sautés par la garde ; étapes
 * de meilleure sortie versées au puits du tour 1, avec leur lecture. `losses` (fiche 163) : perte attendue de chaque case déjà lue, par contexte
 * (`contextOf`) ; les sorties de cases de repli voisines, d'un groupe à l'autre, lisent les mêmes cases sous les mêmes ennemis.
 */
interface ExitReads {
	groups: number; cells: number; ops: number; dearest: number; skipped: number
	readonly steps: TurnStep[]
	readonly choices: Map<TurnStep, ExitChoice>
	readonly memo: Map<string, { readonly best: Cell; readonly loss: number }>
	readonly losses: Map<string, Map<number, number>>
}

const reads = new WeakMap<BeamEnv, ExitReads>()

function readsOf(env: BeamEnv): ExitReads {
	let found = reads.get(env)
	if (found === undefined) {
		reads.set(env, found = { groups: 0, cells: 0, ops: 0, dearest: 0, skipped: 0, steps: [], choices: new Map(), memo: new Map(), losses: new Map() })
	}
	return found
}

/**
 * Perte attendue (PV, sans plafond) sur `cell` au tour simulé `k` d'un danger `danger` de l'état de `facts` : sous mes boucliers (`facts`),
 * à la fraction apprise de la case ; `removed` : ennemis retirés (morts de l'état, cibles que le tour tue). 0 sans danger.
 */
export function lossOn(env: BeamEnv, facts: StateFacts, cell: Cell, k: number, danger: number, removed: readonly number[]): number {
	if (!(danger > 0)) return 0
	const absolute = facts.absolute
	const relative = Math.min(100, facts.relative)
	const exposed = absolute === 0 && relative === 0 ? danger
		: shieldedExposure(env, cell, k, facts.enemies, danger, removed, absolute, relative) ?? boundExposure(danger, absolute, relative)
	return exposed > 0 ? env.objective.expectedLoss(exposed, env.lossRateAt?.(cell, k, facts.enemies, removed)) : 0
}

/**
 * Meilleure sortie de `state` au tour simulé `k` : la case de ma zone à mes PM de l'état (`BeamEnv.zone`) où la perte attendue est la plus
 * basse, et cette perte (PV, sans plafond). La case de l'état est lue d'abord ; la lecture s'arrête à la première case sans perte.
 * `losses` : pertes déjà lues sous le même contexte que `state` (`contextOf`), par case ; complété ici.
 */
export function bestExitOf(env: BeamEnv, state: SimState, k: number, losses?: Map<number, number>): { readonly best: Cell; readonly loss: number } {
	const facts = factsOf(env, state)
	const lossAt = (cell: Cell): number => {
		let value = losses?.get(cell.id)
		if (value === undefined) {
			value = lossOn(env, facts, cell, k, stateDanger(env, facts, cell, k), facts.dead)
			losses?.set(cell.id, value)
		}
		return value
	}
	const here = lossAt(state.cell)
	if (!(here > 0)) return { best: state.cell, loss: 0 }
	let best = state.cell
	let loss = here
	for (const entry of env.zone(state, k, state.mp).cells) {
		const cell = entry.cell
		if (cell.id === state.cell.id) continue
		const value = lossAt(cell)
		if (value < loss) {
			loss = value
			best = cell
			if (!(value > 0)) break
		}
	}
	return { best, loss: Number.isFinite(loss) ? loss : 0 }
}

/**
 * Contexte de la perte attendue d'une case au tour `k` (fiche 163) : tour, réduction d'effets, boucliers, cases des ennemis vivants (un mort : -1),
 * tout ce que `lossOn` lit de l'état, sauf ma case et mes PM. Null quand un ennemi vivant porte une entrave ou mon poison (sa part se lit sur
 * l'état) : ni mémo ni partage.
 */
function contextOf(state: SimState, k: number): string | null {
	let key = `${k}:${state.debuff ?? 1}`
	for (const shield of state.shields) key += `:${shield.absolute}/${shield.relative}`
	key += "|"
	for (const enemy of state.enemies) {
		const alive = enemy.life > 0
		if (alive && (enemy.shackled !== undefined || enemy.poisoned !== undefined)) return null
		key += `${alive ? enemy.cell.id : -1},`
	}
	return key
}

/**
 * État du tour suivant vu de la case de repli `cell` (le tour joué depuis `state`, `plan` : l'étape sur place du groupe, null : aucune) : ennemis
 * de la phase adverse (entraves du plan comprises, `phaseEnemiesOf`) avancés vers `cell` à leurs PM moins ceux des entraves (`moveEnemy`,
 * l'hypothèse de `nextState`) ou laissés à leur case (`advanced` faux), entraves qui durent encore, cibles tuées (`spared`) mortes ; mes PM
 * du tour suivant (base et bonus de PM qui durent, ceux du plan compris) ; mes boucliers qui durent ; réduction d'effets de la phase suivante.
 */
function nextFrom(env: BeamEnv, state: SimState, plan: Plan | null, cell: Cell, spared: readonly number[], advanced: boolean): SimState {
	const during = (plan === null ? null : phaseEnemiesOf(env, plan)) ?? state.enemies
	const enemies = state.enemies.map((enemy, i): SimEnemy => {
		if (!(enemy.life > 0) || spared.includes(enemy.enemy.id)) return { enemy: enemy.enemy, life: 0, cell: enemy.cell }
		const marks = during[i]!.shackled
		const at = advanced ? moveEnemy(env, enemy, cell, marks === undefined ? 0 : weakeningOf(marks).mp) : enemy.cell
		const shackled = shackledAfter(marks)
		return shackled === undefined ? { enemy: enemy.enemy, life: enemy.life, cell: at } : { enemy: enemy.enemy, life: enemy.life, cell: at, shackled }
	})
	let mp = env.catalog.base.mp
	for (const buff of state.buffs) if (buff.stat === "mp" && buff.turns > 1) mp += buff.value
	if (plan !== null) for (const buff of plan.variant.buffs) if (buff.stat === "mp" && buff.turns > 1) mp += buff.value
	const shields = state.shields.map((shield) => ({ ...shield, turns: shield.turns - 1 })).filter((shield) => shield.turns > 0)
	const debuff = debuffAt(env.debuffers, enemies, 1)
	return {
		cell, life: state.life, tp: state.tp, mp: Math.max(0, mp), cooldowns: state.cooldowns, buffs: state.buffs, shields, enemies, held: state.held,
		bulbs: state.bulbs, ...(debuff === undefined ? {} : { debuff })
	}
}

/**
 * Perte attendue (PV) de la meilleure sortie de `cell` au tour suivant, mémoïsée pour la recherche (contexte, case et PM) : ennemis avancés vers
 * la case (`advanced`) ou laissés à leur case. Les pertes par case sont partagées entre les sorties d'un même contexte (fiche 163). Exportée pour
 * la mesure de la fiche 158 (les deux lectures).
 */
export function exitLoss(env: BeamEnv, state: SimState, plan: Plan | null, cell: Cell, spared: readonly number[], advanced = true): number {
	const read = readsOf(env)
	const next = nextFrom(env, state, plan, cell, spared, advanced)
	const context = contextOf(next, 1)
	const key = context === null ? null : `${advanced ? "a" : "p"}${cell.id}:${next.mp}:${context}`
	let exit = key === null ? undefined : read.memo.get(key)
	if (exit === undefined) {
		let losses: Map<number, number> | undefined
		if (context !== null) {
			losses = read.losses.get(context)
			if (losses === undefined) read.losses.set(context, losses = new Map())
		}
		exit = bestExitOf(env, next, 1, losses)
		if (key !== null) read.memo.set(key, exit)
		read.cells++
	}
	return exit.loss
}

/**
 * Case de meilleure sortie d'un groupe au tour joué. `candidates` : indices de zone des cases que son repli atteint, au plus `RETREAT_EXITS`, dans
 * l'ordre de la règle du danger seul (la première est la case de repli) ; `dangers` : leur danger (même ordre, cibles tuées retirées). Rend la
 * case de moindre perte attendue + `TURN_WEIGHTS[1]` / `TURN_WEIGHTS[0]` × perte de sa meilleure sortie (à égalité, la première) avec la
 * lecture de la case de repli ; null sans prix du PV perdu (bulbe : `defense` 0), avec une seule case, au dernier tour du combat (fiche 156 :
 * aucun tour suivant), ou quand le reste des opérations ne couvre pas la lecture la plus chère d'un groupe déjà lu (garde de budget : groupe
 * sauté, `COUPURE [repli]` à la première fois).
 */
export function exitChoiceOf(
	env: BeamEnv, state: SimState, plan: Plan, facts: StateFacts, zone: Zone, candidates: readonly number[], dangers: readonly number[],
	spared: readonly number[]
): ExitChoice | null {
	if (candidates.length < 2 || !(env.objective.sureLoss(1) > 0) || env.end?.last === 0) return null
	const read = readsOf(env)
	if (read.groups > 0 && env.budget.remainingOps() < read.dearest) {
		if (read.skipped++ === 0) {
			logSearchCut("repli", "remaining ops < retreat exit cost", `reste ${Math.round(env.budget.remainingOps())} < lecture ${read.dearest} ; ` +
				`2e case de repli sautée pour ce groupe et les suivants`)
		}
		return null
	}
	const before = env.budget.ops()
	const removed = spared.length === 0 ? facts.dead : [...facts.dead, ...spared]
	const later = (TURN_WEIGHTS[1] ?? 0) / (TURN_WEIGHTS[0] ?? 1)
	const own = candidates.map((index, i) => lossOn(env, facts, zone.cells[index]!.cell, 0, dangers[i]!, removed))
	const exits: number[] = new Array(candidates.length).fill(Number.NaN)
	// La case de repli d'abord ; puis les autres par perte de case croissante, sortie lue seulement si la case peut encore battre la meilleure
	// valeur (une perte de sortie est ≥ 0).
	const order = own.map((_, i) => i).sort((a, b) => a === 0 ? -1 : b === 0 ? 1 : own[a]! - own[b]! || a - b)
	let at = 0
	let value = Number.POSITIVE_INFINITY
	for (const i of order) {
		if (own[i]! > value || (own[i] === value && i > at)) continue
		exits[i] = exitLoss(env, state, plan, zone.cells[candidates[i]!]!.cell, spared)
		const total = own[i]! + later * exits[i]!
		if (total < value || (total === value && i < at)) { at = i; value = total }
	}
	const ops = env.budget.ops() - before
	read.groups++
	read.ops += ops
	read.dearest = Math.max(read.dearest, ops)
	const cellOf = (i: number): ExitCell => ({ cell: zone.cells[candidates[i]!]!.cell, danger: dangers[i]!, own: own[i]!, exit: exits[i]! })
	return { at, retreat: cellOf(0), best: cellOf(at) }
}

/**
 * Opérations des lectures de sortie de la recherche (tour joué seulement) : `runBeam` les retire du coût mesuré du nœud du niveau 1, qui
 * décide l'ouverture du niveau 2 ; un nœud du niveau 2 ne les paie pas.
 */
export function exitReadOps(env: BeamEnv): number {
	return reads.get(env)?.ops ?? 0
}

/** Note l'étape de meilleure sortie `step` d'un groupe (versée au puits du tour 1) et sa lecture. */
export function noteExitStep(env: BeamEnv, step: TurnStep, choice: ExitChoice): void {
	const read = readsOf(env)
	read.steps.push(step)
	read.choices.set(step, choice)
}

/**
 * Étapes de meilleure sortie que le tri du tour 1 a laissées hors de `kept` alors qu'une étape de leur groupe d'actions y est (même nom de
 * groupe, clé absente) : le faisceau les porte en plus (`runBeam`), après l'éclaireur, pour que les tours simulés jugent les deux replis.
 */
export function carriedExits(env: BeamEnv, kept: readonly TurnStep[]): readonly TurnStep[] {
	const steps = reads.get(env)?.steps
	if (steps === undefined || steps.length === 0) return []
	return steps.filter((step) => kept.some((other) => other.group === step.group) && !kept.some((other) => other.key === step.key))
}

/** Nœuds de `extra` (enfants des étapes portées) dont le groupe a encore un nœud dans `beam` et dont la clé n'y est pas. */
export function carryExits(beam: readonly BeamNode[], extra: readonly BeamNode[]): BeamNode[] {
	return extra.filter((node) => beam.some((other) => other.group === node.group) && !beam.some((other) => other.key === node.key))
}

/**
 * Ligne `[Book] retreat exit` (contexte PLANNING) quand le tour 1 retenu est une case de meilleure sortie : sa case, son danger, la perte de
 * sa sortie, puis celles de la case de repli du groupe ; et le coût des lectures de la recherche. Aucune ligne sinon. Lit ce qui est déjà lu.
 */
export function logRetreatExit(env: BeamEnv, best: BeamNode | null): void {
	const read = reads.get(env)
	const step = best?.steps[0]
	const choice = step === undefined ? undefined : read?.choices.get(step)
	if (read === undefined || choice === undefined) return
	const cell = (exit: ExitCell): string => `${exit.cell.id} danger ${exit.danger.toFixed(1)} exit loss ${Number.isNaN(exit.exit) ? "not read" : exit.exit.toFixed(1)}`
	log(() => `[Book] retreat exit: chosen ${cell(choice.best)}; retreat ${cell(choice.retreat)}; ${read.groups} groups, ${read.cells} exits read, ${read.ops} ops`,
		LOG_CONTEXT.PLANNING)
}
