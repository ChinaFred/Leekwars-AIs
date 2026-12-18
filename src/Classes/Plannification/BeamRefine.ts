// @version:5.8
// file version: 21
import type { SummonOption } from "./BookSummon.js"
import type { AimedBoost, BoostItem, SupportItem } from "./BookCatalog.js"
import type { Combo } from "./CombatBook.js"
import {
	type AllyAid, type FollowUp, type Group, type Pending, type Plan, type PreparedVariant, REFINE_KEEP, type Reread, type SimState,
	type TurnStep, type Variant, type Zone, type ZoneCell
} from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { type StateFacts, factsOf, nearestAlive, openingShareOf, stateDanger, withFreed, withoutPart } from "./BeamFacts.js"
import { phaseEnemiesOf } from "./BeamShackle.js"
import { finishedOf } from "./BeamKill.js"
import { paidBefore, supportSubsets } from "./BeamVariants.js"
import { type CellView, stepOf, stepReaderOf } from "./BeamStep.js"
import { betterStep, ceilingOf, insertTop, rankOrder } from "./BeamRank.js"
import { type ExitChoice, RETREAT_EXITS, exitChoiceOf, noteExitStep } from "./BeamRetreatExit.js"
import { aimedCastFrom, aimedOptionsOf } from "./BeamAimedBoost.js"
import { boundSteps } from "./BeamBind.js"

/** Raffinement des meilleurs groupes d'actions d'un tour : case de repli, soin ou bouclier, invocation, boost visé de PT (`refineGroups`). */

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]

const NO_STEPS: readonly TurnStep[] = []

/**
 * Meilleure case finale d'un groupe d'actions, sur TOUTES les cases de tir du groupe (`cells` : indices dans la zone, `costs` : PM
 * d'approche, dans l'ordre d'arrivée des candidats) : parcours à sources multiples dans la zone (départ = case de tir au coût
 * d'approche, un PM par pas, au plus `mp` en tout, boost de PM du groupe compris). La case de moindre danger (puis de moindre coût)
 * est retenue ; le score la compare à la case de tir elle-même, déjà candidate : à actions égales, le repli gagne le danger exposé qu'il
 * évite et paie le progrès qu'il perd depuis la case de tir (`TurnOutcome.shotProgress`, fiche 138). Une case entre les deux (moins de danger
 * que la case de tir, moins de progrès perdu que le repli) n'est pas candidate. Danger de l'état (`dangers`, même indice que la
 * zone : le `stateDanger` que la boucle des candidats d'`expandTurn` vient de calculer) et, pour un groupe qui tue sans gagner (`spared`,
 * `finishedOf` : la cible, et celle de la suite s'il y en a une), sans la part de ces cibles, plus ce que leurs corps libèrent pour les
 * survivants (`withFreed`, morts de l'état `facts`).
 * Les voisines d'une case sont cherchées à sa première visite et gardées sur la zone (`Zone.neighbors`) pour les groupes et les nœuds suivants.
 * `spared` est uniforme dans le groupe : même cible, même combo, même variante et, avec une suite, même cible et même combo de
 * suite (le nom du groupe les contient), donc mêmes dégâts. Rend, pour la case retenue, la source d'origine (rang dans `cells`), la case finale
 * et les PM après le tir (`retreat`), ou null si c'est une case de tir à son coût d'approche (déjà candidate).
 * Au tour joué (`played` : l'état et l'étape sur place du groupe ; fiche 158), les `RETREAT_EXITS` cases de moindre danger (puis de moindre coût)
 * sont lues sur leur sortie au tour suivant (`exitChoiceOf`) : si la case de meilleure sortie diffère de la case retenue, elle est rendue en plus
 * (`exit`, une case de tir à son coût d'approche comprise), avec sa lecture ; la case retenue ne change pas.
 */
function bestRetreat(
	env: BeamEnv, zone: Zone, cells: readonly number[], costs: readonly number[], k: number, mp: number, dangers: readonly number[],
	spared: readonly number[], facts: StateFacts, trace?: { reachedMp: number }, played?: { readonly state: SimState; readonly plan: Plan }
): { retreat: RetreatCell | null; exit: (RetreatCell & { readonly choice: ExitChoice }) | null } {
	const count = zone.cells.length
	const neighbors = zone.neighbors ??= new Array(count)
	const distance: number[] = new Array(count).fill(Infinity)
	const origin: number[] = new Array(count)
	const buckets: number[][] = []
	for (let cost = 0; cost <= mp; cost++) buckets.push([])
	for (let source = 0; source < cells.length; source++) {
		const index = cells[source]!
		const beforeMp = costs[source]!
		if (beforeMp > mp || beforeMp >= distance[index]!) continue
		distance[index] = beforeMp
		origin[index] = source
		buckets[beforeMp]!.push(index)
	}
	let visited = 0
	for (let cost = 0; cost <= mp; cost++) {
		for (const index of buckets[cost]!) {
			if (distance[index] !== cost || cost >= mp) continue
			visited++
			let around = neighbors[index]
			if (around === undefined) {
				const cell = zone.cells[index]!.cell
				const x = cell.x
				const y = cell.y
				const found: number[] = []
				for (const [dx, dy] of NEIGHBORS) {
					const next = zone.byKey.get((x + dx) * 4096 + y + dy)
					if (next !== undefined) found.push(next)
				}
				neighbors[index] = around = found
			}
			for (const next of around) {
				if (distance[next]! <= cost + 1) continue
				distance[next] = cost + 1
				origin[next] = origin[index]
				buckets[cost + 1]!.push(next)
			}
		}
	}
	env.budget.tick(visited + count)
	let best = -1
	let bestDanger = Infinity
	const adjusted = spared.length > 0
	// Fiche 158 : les cases de moindre danger, dans l'ordre de la règle du danger seul (la première est la retenue).
	const top: number[] | null = played === undefined ? null : []
	const topDangers: number[] = []
	for (let index = 0; index < count; index++) {
		if (distance[index] === Infinity) continue
		let danger = dangers[index]!
		if (adjusted) {
			const cell = zone.cells[index]!.cell
			for (const id of spared) danger = withoutPart(env, danger, cell, id, k, facts.enemies)
			danger = withFreed(env, facts, danger, cell, k, spared)
		}
		if (danger < bestDanger || (danger === bestDanger && best >= 0 && distance[index]! < distance[best]!)) { best = index; bestDanger = danger }
		if (top !== null) {
			let at = top.length
			while (at > 0 && (topDangers[at - 1]! > danger || (topDangers[at - 1] === danger && distance[top[at - 1]!]! > distance[index]!))) at--
			if (at < RETREAT_EXITS) {
				top.splice(at, 0, index)
				topDangers.splice(at, 0, danger)
				if (top.length > RETREAT_EXITS) { top.pop(); topDangers.pop() }
			}
		}
		if (trace !== undefined) trace.reachedMp = Math.max(trace.reachedMp, distance[index]!)
	}
	if (best < 0) return { retreat: null, exit: null }
	const cellAt = (index: number): RetreatCell => {
		const source = origin[index]!
		return { origin: source, finalCell: zone.cells[index]!.cell, afterMp: distance[index]! - costs[source]! }
	}
	const choice = top === null ? null : exitChoiceOf(env, played!.state, played!.plan, facts, zone, top, topDangers, spared)
	return {
		// La case de tir elle-même : déjà candidate.
		retreat: distance[best] === costs[origin[best]!] ? null : cellAt(best),
		exit: choice === null || choice.at === 0 ? null : { ...cellAt(top![choice.at]!), choice }
	}
}

/** Case de repli d'un groupe : source d'origine (rang dans `Group.cells`), case finale, PM après le tir. */
interface RetreatCell { readonly origin: number; readonly finalCell: Cell; readonly afterMp: number }

/** PT des combos d'un plan : celui de la cible, plus celui de la suite. */
/**
 * Danger de la case finale de `base` pour l'état (vue partagée par ses variantes relues) : le sien, sauf si son combo entrave sa cible
 * (fiche 143, `phaseEnemiesOf`) : celui de l'état, sans ses entraves (une variante relue à PT réduits peut ne plus les poser ; `stepOf` relit).
 */
function viewDanger(env: BeamEnv, facts: StateFacts, base: TurnStep): number {
	return phaseEnemiesOf(env, base.plan) === null ? base.cellDanger : stateDanger(env, facts, base.plan.finalCell, base.plan.k)
}

function comboTp(plan: Plan): number {
	return plan.follow === undefined ? plan.combo.tp : plan.combo.tp + plan.follow.combo.tp
}

/** Lectures sans aides (`stepReaderOf`) d'un raffinement, par combo relu. */
type SharedReaders = Array<{ readonly read: Reread; readonly reader: (q: Plan) => TurnStep }>

/**
 * Lecture sans soins, boucliers ni invocation (`stepReaderOf`) du plan `p` d'un ensemble d'aides, partagée avec les ensembles qui relisent le
 * même combo (fiche 165) : même combo, mêmes dégâts nets, même suite (même cible). Le reste de leurs plans (état, variante, cases, aide d'allié)
 * est celui du groupe, le même pour tous ses ensembles : ils ne diffèrent que par leurs soins et boucliers et leur invocation.
 */
function sharedReader(env: BeamEnv, readers: SharedReaders, p: Plan, view: CellView): (q: Plan) => TurnStep {
	for (const known of readers) {
		const read = known.read
		if (read.combo === p.combo && read.net === p.net && read.follow?.combo === p.follow?.combo && read.follow?.net === p.follow?.net) return known.reader
	}
	const reader = stepReaderOf(env, p, view)
	readers.push({ read: p, reader })
	return reader
}

/**
 * Une réduction d'effets sur moi (`SupportItem.purges`) tient dans le plan : pas avec un boost du tour, ni avec un soin sur la durée ou un bouclier
 * du même tour (elle les réduirait aussitôt, coût non compté), ni avec la même puce lancée sur un ennemi (`Variant.release`).
 */
function purgeFits(plan: Plan, subset: readonly SupportItem[]): boolean {
	const variant = plan.variant
	if (!subset.some((support) => support.purges !== undefined)) return true
	return variant.boosts.length === 0 && variant.buffs.length === 0 &&
		!subset.some((support) => support.ticks.length > 0 || support.shields || variant.release?.item.chip === support.chip)
}

/**
 * Meilleur sous-ensemble de soin/bouclier ajouté à `base` (les PT servent d'abord au combo : il est relu à PT réduits, la suite d'abord,
 * `reread`). Un soin d'allié déjà porté par le plan (candidat du tour 1, `expandTurn`) est gardé, sans réemployer sa puce.
 */
function bestSupport(
	env: BeamEnv, state: SimState, base: TurnStep,
	reread: (plan: Plan, tp: number) => Reread
): TurnStep | null {
	let best: TurnStep | null = null
	const plan = base.plan
	const aid = plan.allyAid
	// Même case finale pour tous les sous-ensembles : danger, progrès et début de clé lus une fois. Danger d'AVANT la mise à mort : le
	// combo relu à PT réduits peut ne plus tuer (`stepOf` retire la part de la cible s'il la tue encore).
	const facts = factsOf(env, state)
	const view: CellView = {
		facts, danger: viewDanger(env, facts, base), distance: nearestAlive(state.enemies, plan.finalCell)?.distance ?? null, progress: base.outcome.progress,
		prefix: `${plan.finalCell.id}:${plan.shotCell.id}:`
	}
	const tp = plan.variant.tp - (aid?.cost ?? 0)
	const readers: SharedReaders = []
	for (const subset of supportSubsets(env, state, tp, plan.shotCell)) {
		if (aid !== undefined && subset.some((support) => support.chip === aid.chip)) continue
		if (!purgeFits(plan, subset)) continue
		env.budget.tick(2)
		const spent = subset.reduce((sum, support) => sum + support.cost, 0) + (aid?.cost ?? 0)
		let next: Reread = plan
		if (plan.target !== null && comboTp(plan) > plan.variant.tp - spent) next = reread(plan, plan.variant.tp - spent)
		const { combo, net, follow } = next
		const p: Plan = { ...plan, combo, net, follow, supports: subset, target: combo.items.length > 0 ? plan.target : null }
		const candidate = sharedReader(env, readers, p, view)(p)
		if (best === null || betterStep(candidate, best) < 0) best = candidate
	}
	return best
}

/**
 * Invocation ajoutée à `base` en DERNIÈRE action du tour, depuis sa case finale (le bulbe joue après tout mon tour, quel que soit le
 * moment de l'invocation : la lancer en dernier ne bouche ni ma ligne de vue ni mon chemin). Les PT vont d'abord au combo, relu à PT
 * réduits (la suite d'abord, `reread`) ; chaque sous-ensemble de soin/bouclier (aucun compris) payable avec l'invocation est essayé. La meilleure étape est rendue
 * (`betterStep`), null si la puce n'est pas prête, pas payable, sans place libre pour l'équipe ou sans case d'invocation valide.
 */
function bestSummon(
	env: BeamEnv, state: SimState, base: TurnStep, option: SummonOption, k: number,
	reread: (plan: Plan, tp: number) => Reread
): TurnStep | null {
	const summon = env.summon!
	const plan = base.plan
	// Soutien d'allié porté par le groupe (tour 1) : ses PT sont pris d'abord, sa puce n'est pas réemployée.
	const aid = plan.allyAid
	const tp = plan.variant.tp - (aid?.cost ?? 0)
	const cost = option.chip.cost
	if (state.cooldowns[option.chipIdx] !== 0 || cost > tp || state.bulbs.length - summon.rootBulbs >= summon.slots) return null
	// Danger d'AVANT la mise à mort et progrès de la case finale, comme `bestSupport` : le combo relu peut ne plus tuer.
	const facts = factsOf(env, state)
	const view: CellView = {
		facts, danger: viewDanger(env, facts, base), distance: nearestAlive(state.enemies, plan.finalCell)?.distance ?? null, progress: base.outcome.progress,
		prefix: `${plan.finalCell.id}:${plan.shotCell.id}:`
	}
	let best: TurnStep | null = null
	const readers: SharedReaders = []
	for (const subset of [[], ...supportSubsets(env, state, tp - cost, plan.shotCell)]) {
		if (aid !== undefined && subset.some((support) => support.chip === aid.chip)) continue
		if (!purgeFits(plan, subset)) continue
		env.budget.tick(2)
		const spent = cost + subset.reduce((sum, support) => sum + support.cost, 0) + (aid?.cost ?? 0)
		let next: Reread = plan
		if (plan.target !== null && comboTp(plan) > plan.variant.tp - spent) next = reread(plan, plan.variant.tp - spent)
		const { combo, net, follow } = next
		const target = combo.items.length > 0 ? plan.target : null
		const p: Plan = { ...plan, combo, net, follow, supports: subset, target, summon: { option } }
		const candidate = sharedReader(env, readers, p, view)(p)
		if (candidate.summon === null) continue
		if (best === null || betterStep(candidate, best) < 0) best = candidate
	}
	return best
}

/**
 * Lancers visés de PT ajoutés à l'étape `step` d'un groupe raffiné (fiche 202) : chaque boost visé de PT `aiming` (prêt, sans effet de PT actif,
 * un gain construit au plus égal à son coût dans l'état : `BeamAimedBoost.aimedOptionsOf`, lu une fois par état), lancé de la case de tir avant les
 * autres boosts (`TacticalExecution`), au meilleur gain que cette case permet (`aimedCastFrom` : portée, motif, vue, cibles comptées par le moteur,
 * borne de coût). Gain plus grand que le coût : il agrandit le combo du tour, c'est une variante (`BeamVariants.aimedVariants`), rien ici. Sinon
 * (gain ≤ coût, comparaison exacte) cette option : mêmes actions avec coût − gain PT de moins pour le combo (relu s'il ne tient plus, `reread`), gain
 * PT de plus aux tours que l'effet couvre (`BeamNext.nextState`). Comme un boost de PT : aucun autre boost de PT dans la variante, payable au lancer
 * (`paidBefore`). Combo qui tient : l'étape est celle de `step` (son score ne lit ni les PT dépensés ni les boosts lancés, et rien de ce qu'elle lit
 * ne dépend des PT), sans autre lecture ; sinon relue (`stepOf`). Une étape par puce, dans son propre groupe d'actions (`:B` + rang de la puce) : le
 * faisceau la garde comme un autre plan, les tours suivants jugent ce que valent ses PT.
 */
function aimedSteps(
	env: BeamEnv, state: SimState, step: TurnStep, reread: (plan: Plan, tp: number) => Reread, aiming: readonly AimedBoost[]
): readonly TurnStep[] {
	const catalog = env.catalog
	const plan = step.plan
	const variant = plan.variant
	if (variant.tpGain !== 0 || variant.boosts.some((boost) => boost.stat === "tp")) return NO_STEPS
	// PT des actions du plan hors combo : soins et boucliers, soutien d'allié, invocation.
	const other = plan.supports.reduce((sum, support) => sum + support.cost, 0) + (plan.allyAid?.cost ?? 0) + (plan.summon?.option.chip.cost ?? 0)
	const paid = paidBefore(variant)
	const shot = plan.shotCell
	let steps: TurnStep[] | null = null
	for (const aimed of aiming) {
		const chipIdx = catalog.chipIndex.get(aimed.chip)!
		if (paid + aimed.cost > state.tp) continue
		const cast = aimedCastFrom(env, state, aimed, shot, shot.x, shot.y)
		if (cast === null || cast.gain > aimed.cost) continue
		const tp = variant.tp - aimed.cost + cast.gain
		if (tp < other) continue
		env.budget.tick(1)
		const boost: BoostItem = { chip: aimed.chip, stat: "tp", gain: cast.gain, turns: aimed.turns, cost: aimed.cost, aimed }
		const boosted: Variant = {
			...variant, boosts: [boost, ...variant.boosts], cost: variant.cost + aimed.cost, tpGain: cast.gain, tp,
			buffs: [{ stat: "tp", value: cast.gain, turns: aimed.turns }, ...variant.buffs]
		}
		let built: TurnStep
		if (plan.target === null || comboTp(plan) <= tp - other) {
			const tpUsed = step.tpUsed + aimed.cost
			built = {
				...step, boosts: boosted.boosts, tpGain: cast.gain, tpUsed, outcome: { ...step.outcome, tpSpent: tpUsed, boostsCast: boosted.boosts.length },
				plan: { ...plan, variant: boosted }
			}
		} else {
			const { combo, net, follow } = reread(plan, tp - other)
			built = stepOf(env, { ...plan, variant: boosted, combo, net, follow, target: combo.items.length > 0 ? plan.target : null })
		}
		const group = `${step.group}:B${chipIdx}`
		;(steps ??= []).push({
			...built, group, key: `${built.finalCell.id}:${built.shotCell.id}:${group}${built.summon === null ? "" : `@${built.summon.cell.id}`}`
		})
	}
	return steps ?? NO_STEPS
}

/**
 * Meilleurs membres (`Group.best`) des `keep` meilleurs groupes (`rankOrder`) : la 1re passe de `selectTop` ne prend qu'un meilleur de groupe.
 * Un groupe dont le meilleur est versé au puits de toute façon (`Pending.direct`, tour joué) n'y prend pas de place, ni un groupe sans membre
 * (`best` nul : lecture sans candidat noté, ou coupure entre la lecture qui crée le groupe et son premier candidat). `freeing` : le tour lit une
 * réduction d'effets (fiche 152) ; ses groupes n'en forment qu'un (`releaseGroupOf`), dont seul le meilleur membre compte.
 */
export function leadersOf(groups: readonly Group[], keep: number, freeing = false): Pending[] {
	const leaders: Pending[] = []
	let freed: Pending | null = null
	for (const group of groups) {
		const best = group.best
		if (best === null || best.direct === true) continue
		if (!freeing || group.pv.variant.release === undefined) insertTop(leaders, best, keep)
		else if (freed === null || rankOrder(best, freed) < 0) freed = best
	}
	if (freed !== null) insertTop(leaders, freed, keep)
	return leaders
}

/**
 * Construit (`stepOf`, ou l'étape déjà construite pour la notation) et verse au puits, dans leur ordre d'arrivée (`Pending.seq` : celui du
 * puits complet, qui départage le tri stable de `selectTop`), les candidats retenus pas encore versés ; un candidat présent deux fois l'est une.
 */
export function retain(
	env: BeamEnv, sink: TurnStep[], retained: Pending[],
	planOf: (entry: ZoneCell, enemyIdx: number, pv: PreparedVariant, combo: Combo, net: number, allyAid?: AllyAid, follow?: FollowUp) => Plan,
	viewOf: (cell: Cell, danger: number, nearest: number, progress: number) => CellView
): void {
	retained.sort((a, b) => a.seq - b.seq)
	for (const pending of retained) {
		if (pending.step !== null) continue
		const { entry, read, group } = pending
		pending.step = pending.built ?? stepOf(env, planOf(entry, pending.enemyIdx, group.pv, read.combo, read.net, undefined, read.follow),
			viewOf(entry.cell, pending.cellDanger, pending.nearest, pending.progress), group.name)
		sink.push(pending.step)
	}
}

/**
 * Raffinement des groupes d'actions d'un tour (`expandTurn`, après la lecture des candidats) : les `REFINE_KEEP` meilleurs groupes,
 * classés sur leur potentiel, reçoivent une case finale de repli (`bestRetreat`), un soin/bouclier (`bestSupport`) et une invocation
 * (`bestSummon`). Candidats notés sans étape (`prune`) : ceux que `selectTop` ou le raffinement peuvent lire sont d'abord construits, à leur
 * rang d'arrivée ; `top` porte aussi, au tour joué, les candidats versés d'office et le plus riche en dégâts (journal). `mark` : opérations
 * à la fin de la lecture des candidats ; les sous-phases sont comptées dans `env.meter`. `freeing` : le tour lit une réduction d'effets (`leadersOf`).
 * Au tour joué, chaque groupe raffiné reçoit aussi ses entraves seules prêtes (`mask`, `harms` : `BeamBind.boundSteps`).
 */
export function refineGroups(
	env: BeamEnv, state: SimState, k: number, sink: TurnStep[], keep: number | undefined, prune: boolean, groups: readonly Group[],
	top: readonly Pending[], zone: Zone, dangers: readonly number[], facts: StateFacts,
	planOf: (entry: ZoneCell, enemyIdx: number, pv: PreparedVariant, combo: Combo, net: number, allyAid?: AllyAid, follow?: FollowUp) => Plan,
	viewOf: (cell: Cell, danger: number, nearest: number, progress: number) => CellView, reread: (plan: Plan, tp: number) => Reread, mark: number,
	freeing = false, mask = 0, harms?: (combo: Combo, enemyIdx: number) => boolean
): void {
	const { budget, meter } = env
	let supportOps = 0
	let summonOps = 0
	// Raffinement par GROUPE d'actions, classé sur le potentiel (danger final nul) et non sur le score « sur place » : une
	// attaque dont la case de tir est létale vaut tout autant si on la quitte après le tir (combat 55005067, tour 5).
	// Un groupe sans membre n'a rien à raffiner : la lecture de rechange de la somme de zone (`expandTurn`, fiche 145) crée le groupe de
	// son combo avant de savoir s'il lance l'éclaboussure, et n'en note aucun candidat sinon (fiche 154).
	const rated: Array<{ group: Group; tpUsed: number; ceiling: number }> = []
	// Part tenue de mes dégâts à ce tour (fiche 174) : le plafond d'un candidat noté sans étape la lit comme son étape (`stepOf`).
	const share = openingShareOf(env, state, k)
	for (const group of groups) {
		if (!prune) {
			const stay = group.stay
			if (stay !== null) rated.push({ group, tpUsed: stay.tpUsed, ceiling: stay.target === null ? stay.score : ceilingOf(env, stay) })
			continue
		}
		const best = group.best
		if (best === null) continue
		// Étape déjà construite : même plafond que la construction complète (sans tir : son score).
		const built = best.built
		if (built !== undefined) {
			rated.push({ group, tpUsed: best.tpUsed, ceiling: built.target === null ? built.score : ceilingOf(env, built) })
			continue
		}
		const { damage, kills, won, killed, regained, heal, win, spared } = best.read
		const missed = best.read.group === null ? best.score : env.objective.score({
			damage, heal, shield: 0, exposed: 0, kills, won, progress: best.progress, tpSpent: best.tpUsed,
			boostsCast: group.pv.variant.boosts.length, ...(killed === undefined ? {} : { killed }), ...(regained > 0 ? { regained } : {}),
			...(best.read.ordered === undefined ? {} : { ordered: best.read.ordered }), ...(share !== 1 ? { share } : {}), ...(spared === undefined ? {} : { spared })
		})
		// Mise à mort au jet incertain (fiches 119 et 185, `ceilingOf`) : P × plafond du monde tué (gagné si la cible est le dernier ennemi). Perte
		// sûre du poison posé (fiche 204, `Pending.poisonLoss`, mondes pesés) retirée comme `ceilingOf` ; sans tir, déjà dans `best.score`.
		rated.push({
			group, tpUsed: best.tpUsed, ceiling: (win === undefined ? missed : win.chance * env.objective.score({
				damage: win.damage, heal, shield: 0, exposed: 0, kills: true, won: win.last, progress: best.progress, tpSpent: best.tpUsed,
				boostsCast: group.pv.variant.boosts.length, killed: win.killed, ...(win.regained > 0 ? { regained: win.regained } : {}),
				...(win.ordered === undefined ? {} : { ordered: win.ordered }), ...(share !== 1 ? { share } : {}), ...(win.spared === undefined ? {} : { spared: win.spared })
			}) + (1 - win.chance) * missed) - (best.read.group === null ? 0 : best.poisonLoss ?? 0)
		})
	}
	const ranked = rated.sort((a, b) => b.ceiling - a.ceiling || a.tpUsed - b.tpUsed).slice(0, REFINE_KEEP)
	// Boosts visés de PT qui peuvent donner une option dans cet état (borne de coût comprise) : null, aucune lecture visée par groupe.
	const aiming = ranked.length === 0 ? null : aimedOptionsOf(env, state)
	// Entraves seules prêtes (`CombatBook.bindLeek`, `bindSummon`) : ajoutées aux plans des groupes raffinés du tour joué.
	const binding = k === 0 && harms !== undefined && ((env.catalog.book.bindLeek | env.catalog.book.bindSummon) & mask) !== 0
	// Construits à leur rang d'arrivée : les `keep` meilleurs, le meilleur des `keep` meilleurs groupes et des groupes raffinés.
	if (prune) retain(env, sink, [...top, ...leadersOf(groups, keep!, freeing), ...ranked.map(({ group }) => group.best!)], planOf, viewOf)
	for (const { group } of ranked) {
		budget.tick(4)
		const stay = prune ? group.best!.step! : group.stay!
		let best = stay
		let retreat: TurnStep | null = null
		const reached = { reachedMp: 0 }
		const mp = state.mp + group.pv.variant.mpGain
		if (env.allowRetreat && stay.target !== null && mp > 0) {
			const found = bestRetreat(env, zone, group.cells, group.costs, k, mp, dangers, finishedOf(env, stay.plan, facts), facts, reached,
				k === 0 ? { state, plan: stay.plan } : undefined)
			// L'étape de repli part du plan de la case de tir d'origine (et de sa suite).
			const stepAt = (at: RetreatCell): TurnStep => {
				const combo = group.combos[at.origin]!
				const plan = planOf(zone.cells[group.cells[at.origin]!]!, group.enemyIdx, group.pv, combo, combo.total * group.pv.resolved[group.enemyIdx]!.netFactor,
					group.allyAid, group.follows?.[at.origin])
				return stepOf(env, { ...plan, finalCell: at.finalCell, afterMp: at.afterMp }, undefined, group.name)
			}
			if (found.retreat !== null) {
				retreat = stepAt(found.retreat)
				sink.push(retreat)
				if (betterStep(retreat, best) < 0) best = retreat
			}
			// Fiche 158 : la case de meilleure sortie, 2e repli du groupe (même nom de groupe), notée par le score ; ni soin ni invocation n'en partent.
			if (found.exit !== null) {
				const exit = stepAt(found.exit)
				sink.push(exit)
				noteExitStep(env, exit, found.exit.choice)
			}
		}
		if (env.trace !== undefined && k === 0) env.trace.groups.set(stay.group, { stay, retreat, reachedMp: reached.reachedMp })
		// Boost visé de PT (fiche 202) : option de l'étape retenue du groupe, de son soin/bouclier et de son invocation (comptée dans leur phase).
		if (aiming !== null) for (const aimed of aimedSteps(env, state, best, reread, aiming)) sink.push(aimed)
		const before = budget.ops()
		// Entrave ajoutée au plan (tour joué, `BeamBind.boundSteps`) : versée au puits si elle bat l'étape sans entrave, comptée avec le soutien.
		if (binding) for (const bound of boundSteps(env, best, mask, reread, harms!)) sink.push(bound)
		const support = bestSupport(env, state, best, reread)
		if (support !== null) {
			sink.push(support)
			if (aiming !== null) for (const aimed of aimedSteps(env, state, support, reread, aiming)) sink.push(aimed)
		}
		supportOps += budget.ops() - before
		if (env.summon === null) continue
		const start = budget.ops()
		for (const option of env.summon.options) {
			const summoned = bestSummon(env, state, best, option, k, reread)
			if (summoned === null) continue
			sink.push(summoned)
			if (aiming !== null) for (const aimed of aimedSteps(env, state, summoned, reread, aiming)) sink.push(aimed)
		}
		summonOps += budget.ops() - start
	}
	meter.retreat += budget.ops() - mark - supportOps - summonOps
	meter.support += supportOps
	meter.summon += summonOps
}
