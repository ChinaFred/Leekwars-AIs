// @version:5.8
// file version: 3
import type { EnemySteal } from "../Context/HealModel.js"
import { factsOf } from "./BeamFacts.js"
import { finishedOf } from "./BeamKill.js"
import { phaseEnemiesOf } from "./BeamShackle.js"
import type { BeamNode, SimEnemy, SimState, TurnStep } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"

/**
 * Vol de vie de l'ennemi à la phase adverse simulée (fiche 218) : ce qu'il regagne par ses coups sur moi, en plus de son soin (fiche 149, `phaseGains`).
 * Moteur (`EffectDamage`, relu) : à chaque coup direct, round(dégâts × sagesse / 1000), dégâts plafonnés aux PV de la victime, s'il est blessé ; et
 * (`Entity.onCritical`) à chaque coup critique, arme ou puce, le soin du passif `CRITICAL_TO_HEAL` de chacune de ses armes.
 */

/** Vol de vie d'un ennemi de l'état (`HealModel.EnemySteal`) et sa fraction de perte apprise (fiche 116, `rate`). */
export type PhaseSteal = EnemySteal & { readonly rate: number }

/**
 * Vol de vie des ennemis de l'état (`BeamEnv.steals`), lu une fois par recherche : `stealOf` (`EnemyMemory.stealOf`) et `rateOf`, sa fraction de perte
 * (`BookOptions.lossRateOf`, sinon celle de l'objectif). Null sans lecture ou si aucun ne vole.
 */
export function stealsOf(
	enemies: readonly Entity[], stealOf: ((enemy: Entity) => EnemySteal | null) | undefined, rateOf: (enemyId: number) => number
): ReadonlyMap<number, PhaseSteal> | null {
	if (stealOf === undefined) return null
	const steals = new Map<number, PhaseSteal>()
	for (const enemy of enemies) {
		const steal = stealOf(enemy)
		if (steal !== null) steals.set(enemy.id, { ...steal, rate: rateOf(enemy.id) })
	}
	return steals.size === 0 ? null : steals
}

/**
 * PV que chaque ennemi de `state` (même rang) regagne par ses coups à la phase adverse qui suit l'étape `step`, avant le plafond à ses PV manquants
 * (l'appelant, avec son soin : `nextState`) ; null si aucun. Sa perte attendue sur moi (fiche 116) : sa part de la carte sur ma case finale (mêmes
 * parts que l'exposition : morts de l'état et tués par l'étape retirés, survivants relus sans leurs corps, fiche 210) × sa fraction apprise × la part
 * de mon exposition sous mes boucliers (exposition / danger de l'étape) × le plafond de ma perte à mes PV (fiche 131) ; × sa sagesse / 1000 ; plus,
 * avec le passif, ses coups directs annoncés (`ShotHit.count`) à la même part × sa chance de critique × le soin d'un critique. Rien pour un ennemi
 * mort (`lives`, PV après mon tour et le 1er tick de mon poison) ou absent de la carte, ni si le tour gagne. Mes alliés : le faisceau ne simule
 * aucun coup sur eux, rien n'y est volé (limite).
 */
export function phaseSteals(env: BeamEnv, state: SimState, step: TurnStep, lives: readonly number[], during: readonly SimEnemy[]): number[] | null {
	const steals = env.steals
	const outcome = step.outcome
	if (steals === undefined || outcome.won || !(outcome.exposed > 0) || !(step.danger > 0)) return null
	const k = step.plan.k
	const facts = factsOf(env, state)
	const removed = [...facts.dead, ...finishedOf(env, step.plan, facts)]
	const parts = (removed.length === 0 ? undefined : env.freedAt?.(step.finalCell, k, removed, during)?.parts) ?? env.partsAt?.(step.finalCell, k, during)
	if (parts === undefined || parts.length === 0) return null
	const loss = env.objective.expectedLoss(outcome.exposed, outcome.rate)
	const scale = outcome.exposed / step.danger * (outcome.lossCap !== undefined && loss > 0 ? outcome.lossCap / loss : 1)
	let gains: number[] | null = null
	state.enemies.forEach((enemy, i) => {
		const steal = steals.get(enemy.enemy.id)
		if (steal === undefined || !(lives[i]! > 0) || removed.includes(enemy.enemy.id)) return
		const part = parts.find((entry) => entry.enemyId === enemy.enemy.id)
		if (part === undefined || !(part.damage > 0)) return
		const landed = steal.rate * scale
		let hits = 0
		if (steal.critical > 0) for (const hit of part.hits ?? []) if (hit.shielded) hits += hit.count
		const gain = part.damage * landed * steal.wisdom / 1000 + hits * landed * steal.critical * steal.critHeal
		if (gain > 0) (gains ??= new Array<number>(state.enemies.length).fill(0))[i] = gain
	})
	return gains
}

/**
 * Journal (fiche 218) : `[Book] enemy life steal: <nom> #id wisdom <s> rate <f>[ crit <soin> x <chance>]: <PV> > <PV> > <PV>` : pour chaque ennemi qui
 * vole, ce qu'il regagne par ses coups à chaque phase simulée de l'enchaînement retenu (`phaseSteals`, avant le plafond à ses PV manquants).
 */
export function stealLine(env: BeamEnv, node: BeamNode): string {
	const steals = env.steals ?? new Map<number, PhaseSteal>()
	const first = node.steps[0]!.plan.state.enemies
	const phases = node.steps.map((step, j) => {
		const after = (node.steps[j + 1]?.plan.state ?? node.state).enemies.map((enemy) => enemy.life)
		return phaseSteals(env, step.plan.state, step, after, phaseEnemiesOf(env, step.plan) ?? step.plan.state.enemies)
	})
	const parts: string[] = []
	first.forEach((enemy, i) => {
		const steal = steals.get(enemy.enemy.id)
		if (steal === undefined) return
		parts.push(`${enemy.enemy.name} #${enemy.enemy.id} wisdom ${steal.wisdom} rate ${steal.rate.toFixed(2)}` +
			`${steal.critical > 0 ? ` crit ${steal.critHeal.toFixed(1)} x ${steal.critical.toFixed(2)}` : ""}: ${phases.map((gains) => (gains?.[i] ?? 0).toFixed(1)).join(" > ")}`)
	})
	return `[Book] enemy life steal: ${parts.length === 0 ? "none" : parts.join(", ")}`
}
