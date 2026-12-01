// @version:5.8
// file version: 5
import { careBaseOf, healAt } from "./ItemCare.js"
import { allyBits, selfBits, selfLaunchFactor } from "./ItemReach.js"
import { infoOf } from "./ShotPlan.js"

/** Soin attendu d'un ennemi par tour et PT qu'il prend à ses tirs (fiche 211 ; fiche 216 : découpage de `EnemyMemory.ts`). */

/** PT qu'une phase adverse simulée retire des tirs d'un ennemi pour son soin (`less`), avec leur probabilité (`weight`, somme 1). */
export interface HealTp { readonly less: number; readonly weight: number }

/** Soin attendu d'un ennemi par tour et les PT qu'il prend à ses tirs, du même choix de lancers (`healModelOf`). */
export interface HealModel {
	readonly heal: number
	readonly spent: readonly HealTp[]
}

const NO_SPENT: readonly HealTp[] = [{ less: 0, weight: 1 }]
export const NO_HEAL: HealModel = { heal: 0, spent: NO_SPENT }

/** Puce de soin candidate d'un tour (`healModelOf`) : soin moyen d'un lancer, PT payés (0 : coût illisible), cadence, lancers par tour. */
interface HealOption { readonly heal: number; readonly paid: number; readonly rate: number; readonly uses: number; readonly perTp: number }

/**
 * Soin attendu d'un ennemi par tour (livre : phase adverse de chaque tour simulé, `BeamNext.nextState`) et les PT qu'il prend à ses tirs
 * (`spent`, relus à PT réduits par `ThreatMap.withFewerTp`), tous deux du même choix de lancers. Puces de soin : soin de ses features de soin
 * qui l'atteignent, poireau ou invocation (`summoned`, fiche 141), lu par `ItemCare.healAt` (fiche 142 : × (1 + sagesse / 100), critique espéré
 * à son agilité `agility`, soin sur la durée compté en entier : vaccin, 3 ticks) × facteur du meilleur lancer qui l'atteint (`selfLaunchFactor` :
 * Goutte, portée 2 et zone cercle 2 : 0,6 ; Sucre, portée 1 sans zone : 0). Une puce est prête à une phase avec la probabilité 1 / max(1, cooldown de base), indépendamment des autres
 * (une puce ne se relance qu'à son cooldown) ; sans recharge (cooldown 0), elle se relance dans le tour jusqu'à `maxUses` fois (-1 : sans
 * limite ; moteur `State.useChip`), sinon une fois. Fiche 211 : à chaque phase, l'ennemi lance ses puces prêtes par soin par PT
 * décroissant (ordre des puces à égalité), autant de fois qu'elles tiennent dans ses PT du prochain tour (`tp`, `nextTurnStats`) ; une
 * puce à coût illisible (non fini ou ≤ 0) ne prend aucun PT ; PT inconnus (`tp` infini) : chaque puce une fois, sans borne. Sagesse de
 * BASE (`EnemyProfile.stats`) : ses boosts de sagesse ne sont pas modélisés (Leekay : cure 139 sous Connaissance, la surestimer ferait
 * attendre Kassbi). Une puce à cooldown infini (< 0, une fois par combat) ne compte pas. Ryüku (sagesse 160, 1290bf4) : cure attendue
 * 99-120, observée 105 en moyenne. `onOwner` (fiche 142) : le soin d'un bulbe sur son invocateur, poireau allié (`allyBits(false)`), lancé sur
 * sa case (facteur 1 ; portée supposée suffisante) : mêmes lancers sous les PT du bulbe.
 */
export function healModelOf(
	chips: readonly Chip[], wisdom: number, tp: number = Number.POSITIVE_INFINITY, summoned = false, agility = 0, onOwner = false
): HealModel {
	const options: HealOption[] = []
	for (const chip of chips) {
		const info = infoOf(chip)
		const base = info.cooldown
		const cooldown = base !== undefined && Number.isFinite(base) ? base : 0
		if (cooldown < 0) continue
		const heal = healAt(onOwner ? careBaseOf(chip, allyBits(false)) : careBaseOf(chip, selfBits(summoned), selfLaunchFactor(info)), wisdom, agility)
		if (!(heal > 0)) continue
		const maxUses = info.maxUses
		const uses = cooldown !== 0 || typeof maxUses !== "number" ? 1 : maxUses === -1 ? Number.POSITIVE_INFINITY : maxUses
		if (!(uses > 0)) continue
		const paid = Number.isFinite(info.cost) && info.cost > 0 ? info.cost : 0
		options.push({ heal, paid, rate: 1 / Math.max(1, cooldown), uses, perTp: paid > 0 ? heal / paid : Number.POSITIVE_INFINITY })
	}
	if (options.length === 0) return NO_HEAL
	options.sort((a, b) => a.perTp === b.perTp ? 0 : b.perTp > a.perTp ? 1 : -1)
	const bounded = Number.isFinite(tp)
	// PT dépensés par le soin → probabilité, après chaque puce dans l'ordre : son choix ne dépend que des PT restants et de sa recharge.
	let spread = new Map<number, number>([[0, 1]])
	let heal = 0
	for (const option of options) {
		const next = new Map<number, number>()
		for (const [spent, weight] of spread) {
			const casts = !bounded ? 1 : option.paid === 0 ? (Number.isFinite(option.uses) ? option.uses : 1)
				: Math.min(option.uses, Math.floor((tp - spent) / option.paid))
			if (option.rate < 1) next.set(spent, (next.get(spent) ?? 0) + weight * (1 - option.rate))
			heal += weight * option.rate * casts * option.heal
			const after = spent + casts * option.paid
			next.set(after, (next.get(after) ?? 0) + weight * option.rate)
		}
		spread = next
	}
	return { heal, spent: [...spread].map(([less, weight]) => ({ less, weight })) }
}

/** Soin attendu d'un ennemi par tour (`healModelOf`). */
export function expectedHealOf(chips: readonly Chip[], wisdom: number, tp: number = Number.POSITIVE_INFINITY): number {
	return healModelOf(chips, wisdom, tp).heal
}
