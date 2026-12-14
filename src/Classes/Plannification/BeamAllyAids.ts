// @version:5.8
// file version: 5
import { type GuardFacts, posedShields } from "./AllyGuard.js"
import { type CareBase, careAt } from "../Context/ItemCare.js"
import type { Buff } from "./BookCatalog.js"
import type { SimBulb } from "./BookSummon.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import type { SimState, TurnStep } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import type { BookObjective } from "./BookObjective.js"
import { careStatsOf } from "./BeamFacts.js"
import { allyAidsOf } from "./BeamVariants.js"
import { aidHealsEnemy } from "./BeamAimedCare.js"

/**
 * Soutiens d'allié de chaque tour du faisceau (fiche 318) : soin, boost ou protection lancés sur un poireau allié ou un bulbe de mon camp, notés au
 * tour joué ET aux tours simulés, avec les mêmes règles (`allyAidsOf`, `BeamGuard.guardValueOf`) ; une puce en recharge dans l'état n'est pas
 * proposée. Une puce lancée au tour joué paie ainsi l'aide que sa recharge empêche au tour suivant : l'enchaînement qui la garde la note, le score
 * tranche. L'état simulé porte ce que l'enchaînement a déjà donné à chaque allié (`SimState.aidTargets`, `aidTargetsAfter`), pour ne pas créditer
 * deux fois les mêmes PV manquants, la même phase couverte ou la même caractéristique. Hypothèses (celles du tour joué) : l'allié reste sur sa case,
 * ses PV et ses boucliers ne changent que par mes aides et la durée ; mon bulbe du terrain est lu sur l'état (`SimState.bulbs` : case, PV,
 * boucliers). Le danger de sa case à chaque phase qu'une protection couvre : celui de son tour (fiche 320, `BeamGuard.ts`).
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
	/** PV que le poison posé sur lui lui ôtera encore (`PoisonOn.poisonLossOf`), ce qu'un antidote lui épargne. Absent : aucun poison lu. */
	readonly poison?: number
	/**
	 * Poids plancher du soin et de l'antidote lancés sur lui : notre tourelle empoisonnée (`BookEntities.BASE_CARE_WEIGHT`), dont la mort perd le
	 * combat ; ce que le poids `allyHeal` de mon profil ne paie pas de ce plancher est compté tel quel (`careFloorCredit`). Absent : aucun.
	 */
	readonly careFloor?: number
}

/**
 * Soutien d'un allié à un tour du faisceau : une puce lancée sur lui. Soin (`heal` : soin de BASE, sagesse et agilité à 0 ; `care` : sa lecture,
 * relue à la sagesse et l'agilité du tour, `ItemCare.healAt`, plafonnée par ses PV manquants), boost (`boost` : gain de dégâts estimé de
 * l'allié sur la durée du boost, `AllySupport.ts`) ou protection (fiche 146 ; `care` : boucliers et vie max de BASE ; `guard` : ses règles de
 * relance ; sa valeur dépend de ma case finale et des statistiques de la variante, `BeamGuard.guardValueOf`, lue par `stepOf`).
 */
export interface AllyAid {
	readonly chip: Chip
	readonly cost: number
	readonly ally: AllyTarget
	readonly kind: "heal" | "boost" | "protect"
	readonly heal: number
	readonly care: CareBase
	readonly boost: number
	readonly guard?: { readonly stacks: boolean; readonly locked: boolean }
	/** Soin qui retire aussi le poison de l'allié (Antidote) : il lui épargne `AllyTarget.poison` en plus des PV rendus. Absent : non. */
	readonly cleanses?: true
}

/** PV qu'un soin d'allié lui vaut : `healed` PV rendus (déjà plafonnés à ses PV manquants) plus le poison qu'un antidote lui retire. */
export function aidCareOf(aid: AllyAid, healed: number): number {
	return healed + (aid.cleanses === true ? aid.ally.poison ?? 0 : 0)
}

/**
 * Part du plancher de soin de `ally` (`AllyTarget.careFloor`) que le poids `allyHeal` de l'objectif ne paie pas, pour `amount` PV : comptée telle
 * quelle au score (`TurnOutcome.allyGuard`). 0 sans plancher.
 */
export function careFloorCredit(objective: BookObjective, ally: AllyTarget, amount: number): number {
	if (ally.careFloor === undefined || !(amount > 0)) return 0
	const price = objective.score({ damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0, allyHeal: 1 })
	return amount * Math.max(0, ally.careFloor - price)
}

const NO_AIDS: readonly AllyAid[] = []

/**
 * Soutiens d'allié du tour `k` depuis `state` (`allyAidsOf`) : puce prête dans l'état × cible lue à cet état (tour joué : `BeamEnv.aidTargets`, sinon
 * `allies` ; tour simulé : `SimState.aidTargets`) ; une protection, sur toute cible dont elle lit les faits : `BeamExpand` ne l'essaie qu'aux
 * cases où elle vaut quelque chose (`BeamGuard.guardValueOf`, fiche 320). Un soin de zone qui couvrirait un ennemi n'est pas proposé.
 */
export function allyOptionsOf(env: BeamEnv, state: SimState, k: number): readonly AllyAid[] {
	const targets = k === 0 ? env.aidTargets ?? env.allies : state.aidTargets
	if (targets === undefined || targets.length === 0) return NO_AIDS
	const aids = allyAidsOf(env.catalog, targets, { bulb: isAllySummon(env.me) }, (chip) => state.cooldowns[env.catalog.chipIndex.get(chip)!] === 0,
		() => true, targets.some((ally) => ally.guard !== undefined))
	return withoutEnemyHeals(aids, state)
}

/** `aids` sans les soins de zone qui couvriraient un ennemi vivant de l'état depuis la case de l'allié (`aidHealsEnemy` : aucun soin rendu à l'ennemi). */
export function withoutEnemyHeals(aids: readonly AllyAid[], state: Pick<SimState, "enemies">): readonly AllyAid[] {
	for (const aid of aids) {
		if (aid.kind === "heal" && aidHealsEnemy(state, aid.chip, aid.ally.cell)) {
			return aids.filter((other) => other.kind !== "heal" || !aidHealsEnemy(state, other.chip, other.ally.cell))
		}
	}
	return aids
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
		// PV rendus : le crédit du soin sans le poison qu'un antidote retire ; lui parti, plus de poison ni de plancher (`careFloor`).
		const cleansed = mine !== null && mine.cleanses === true
		const healed = mine !== null && mine.kind === "heal" ? Math.max(0, (step.outcome.allyHeal ?? 0) - (cleansed ? ally.poison ?? 0 : 0)) : 0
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
		const { poison: _poison, careFloor: _careFloor, ...clean } = ally
		next.push({
			...(cleansed ? clean : ally), missing: Math.max(0, ally.missing - healed), turn, ...(boosted === undefined ? {} : { boosted }),
			...(guard === undefined ? {} : { guard })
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
