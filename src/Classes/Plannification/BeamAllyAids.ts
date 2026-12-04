// @version:5.8
// file version: 1
import { type GuardFacts, posedShields } from "./AllyGuard.js"
import { type CareBase, careAt } from "../Context/ItemCare.js"
import type { Buff } from "./BookCatalog.js"
import type { SimBulb } from "./BookSummon.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import type { BeamEnv, SimState, TurnStep } from "./BeamTypes.js"
import { careStatsOf } from "./BeamFacts.js"
import { NO_BOOST, allyAidsOf, guardValueOf } from "./BeamVariants.js"

/**
 * Soutiens d'allié de chaque tour du faisceau (fiche 318) : soin, boost ou protection lancés sur un poireau allié ou un bulbe de mon camp, notés au
 * tour joué ET aux tours simulés, avec les mêmes règles (`allyAidsOf`, `guardValueOf`) ; une puce en recharge dans l'état n'est pas proposée. Une
 * puce lancée au tour joué paie ainsi l'aide que sa recharge empêche au tour suivant : l'enchaînement qui la garde la note, le score tranche.
 * L'état simulé porte ce que l'enchaînement a déjà donné à chaque allié (`SimState.aidTargets`, `aidTargetsAfter`), pour ne pas créditer deux
 * fois les mêmes PV manquants, la même phase couverte ou la même caractéristique. Hypothèses (celles du tour joué) : l'allié reste sur sa case,
 * ses PV et ses boucliers ne changent que par mes aides et la durée ; mon bulbe du terrain est lu sur l'état (`SimState.bulbs` : case, PV,
 * boucliers). Le danger de sa case est celui de la phase qui suit le tour noté (`BeamEnv.partsAt` au tour k, ennemis de l'état).
 */

/**
 * Poireau allié vivant (`BeamEnv.allies`) ou bulbe de mon camp : sa case et ses PV manquants (0 : indemne, ou soin interdit par le profil), lus
 * au début du tour. `guard` (fiche 146) : ce qu'une protection lit de lui (PV, boucliers, valeur de survie d'un bulbe), lu seulement si une de
 * mes puces protège ; `guardOnly` : bulbe d'un autre invocateur, il ne reçoit que des protections. Aux tours simulés (fiche 318) : sa lecture
 * à l'état (`aidTargetsAfter`).
 */
export interface AllyTarget {
	readonly entity: Entity
	readonly cell: Cell
	readonly missing: number
	readonly guard?: GuardFacts
	readonly guardOnly?: true
	/** Facteur de la valeur d'une protection lancée sur lui (le chef élu d'un profil qui le favorise, `LeekProfile.leaderGuardFactor`) ; absent : 1. */
	readonly guardFactor?: number
	/** Tour simulé de cette lecture (fiche 318) : ses effets du tour réel ont perdu `turn` tours, ses tours prévus commencent `turn` tours plus loin. Absent : 0. */
	readonly turn?: number
	/** Caractéristiques que mes boosts de l'enchaînement lui donnent encore (fiche 318), tours restants : un boost de la même ne vaut rien. */
	readonly boosted?: ReadonlyArray<{ readonly stat: Buff["stat"]; readonly turns: number }>
}

/**
 * Soutien d'un allié à un tour du faisceau : une puce lancée sur lui. Soin (`heal` : soin de BASE, sagesse et agilité à 0 ; `care` : sa lecture,
 * relue à la sagesse et l'agilité du tour, `ItemCare.healAt`, plafonnée par ses PV manquants), boost (`boost` : gain de dégâts estimé de
 * l'allié sur la durée du boost, `AllySupport.ts`) ou protection (fiche 146 ; `care` : boucliers et vie max de BASE ; `guard` : sa valeur aux
 * statistiques du tour sans boost, relue à celles de la variante par `stepOf`, et ses règles de relance).
 */
export interface AllyAid {
	readonly chip: Chip
	readonly cost: number
	readonly ally: AllyTarget
	readonly kind: "heal" | "boost" | "protect"
	readonly heal: number
	readonly care: CareBase
	readonly boost: number
	readonly guard?: { readonly value: number; readonly stacks: boolean; readonly locked: boolean }
}

const NO_AIDS: readonly AllyAid[] = []

/**
 * Soutiens d'allié du tour `k` depuis `state` (`allyAidsOf`) : puce prête dans l'état × cible lue à cet état (tour joué : `BeamEnv.aidTargets`, sinon
 * `allies` ; tour simulé : `SimState.aidTargets`) ; une protection vaut sa valeur aux statistiques du tour sans boost (`careStatsOf`), sur le danger
 * de la case de l'allié à la phase qui suit le tour `k` (`guardValueOf`).
 */
export function allyOptionsOf(env: BeamEnv, state: SimState, k: number): readonly AllyAid[] {
	const targets = k === 0 ? env.aidTargets ?? env.allies : state.aidTargets
	if (targets === undefined || targets.length === 0) return NO_AIDS
	const stats = targets.some((ally) => ally.guard !== undefined) ? careStatsOf(env, state, NO_BOOST) : null
	return allyAidsOf(env.catalog, targets, { bulb: isAllySummon(env.me) }, (chip) => state.cooldowns[env.catalog.chipIndex.get(chip)!] === 0,
		() => true, stats === null ? undefined : (chip, reach, ally) => guardValueOf(env, state.enemies, chip, reach.guard, reach.relaunch, ally, stats, k))
}

/**
 * Cibles des soutiens d'allié à l'état qui suit `step` (fiche 318) ; undefined sans cible. Chacune après mon tour et la manche : mon bulbe du terrain
 * à sa case, ses PV et ses boucliers de l'état suivant (`bulbs`, ma protection comprise) ; un autre allié garde sa case, gagne les PV que mon soin
 * lui rend (ôtés de ses PV manquants), la vie max de ma protection et ses boucliers posés comme le moteur (`posedShields`), puis chaque bouclier
 * perd un tour (retiré à 0). Mes boosts sur lui (`AllyTarget.boosted`) durent leur durée.
 */
export function aidTargetsAfter(env: BeamEnv, state: SimState, step: TurnStep, bulbs: readonly SimBulb[]): readonly AllyTarget[] | undefined {
	const targets = state.aidTargets ?? env.aidTargets ?? env.allies
	if (targets === undefined || targets.length === 0) return undefined
	const aid = step.allyAid
	const turn = step.plan.k + 1
	const next: AllyTarget[] = []
	for (const ally of targets) {
		const id = ally.entity.id
		const mine = aid !== null && aid.ally.entity.id === id ? aid : null
		const boosted = boostedAfter(env, ally, mine)
		const simulated = state.bulbs.some((bulb) => bulb.id === id)
		if (simulated) {
			const bulb = bulbs.find((other) => other.id === id)
			if (bulb === undefined) continue
			next.push({
				...ally, cell: bulb.cell, turn, ...(boosted === undefined ? {} : { boosted }),
				...(ally.guard === undefined ? {} : { guard: { ...ally.guard, life: bulb.life, shields: bulb.shields ?? [] } })
			})
			continue
		}
		const healed = mine !== null && mine.kind === "heal" ? step.outcome.allyHeal ?? 0 : 0
		let guard = ally.guard
		if (guard !== undefined) {
			let { shields } = guard
			let life = guard.life + healed
			if (mine !== null && mine.kind === "protect") {
				const care = careAt(mine.care, careStatsOf(env, state, step.plan.variant))
				life += care.vitality
				shields = posedShields(shields, care, mine.chip.id, mine.guard!.stacks, mine.guard!.locked)
			}
			guard = { ...guard, life, shields: shields.map((shield) => ({ ...shield, turns: shield.turns - 1 })).filter((shield) => shield.turns > 0) }
		}
		next.push({
			...ally, missing: Math.max(0, ally.missing - healed), turn, ...(boosted === undefined ? {} : { boosted }), ...(guard === undefined ? {} : { guard })
		})
	}
	return next
}

/** Mes boosts encore actifs sur `ally` après la manche : les siens moins un tour, plus ceux de mon boost `mine` sur lui (sa durée, moins ce tour). */
function boostedAfter(env: BeamEnv, ally: AllyTarget, mine: AllyAid | null): AllyTarget["boosted"] {
	const kept = (ally.boosted ?? []).map((boost) => ({ stat: boost.stat, turns: boost.turns - 1 }))
	if (mine !== null && mine.kind === "boost") {
		const entry = env.catalog.aids.find((aid) => aid.chip === mine.chip)
		const reach = entry === undefined ? null : isAllySummon(ally.entity) ? entry.summon : entry.leek
		for (const boost of reach?.boosts ?? []) kept.push({ stat: boost.stat, turns: boost.turns - 1 })
	}
	const active = kept.filter((boost) => boost.turns > 0)
	return active.length === 0 ? undefined : active
}
