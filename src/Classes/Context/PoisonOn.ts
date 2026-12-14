// @version:5.8
// file version: 1
import { idOf } from "./HitAttribution.js"

/**
 * Poison posé sur une entité de mon camp, lu sur ses effets (14 décembre 2026 : notre tourelle tuée au poison dans 3 des 5 défaites d'équipe du
 * jour, combat 55867579). Un effet `POISON` de valeur et de durée positives retire `value` PV au début de chacun de ses `turns` prochains tours
 * (moteur `EffectPoison.applyStartTurn`) et tombe avec son lanceur (`Entity.die`) ou sous un antidote (`Entity.clearPoisons`).
 */

/** PV que le poison posé sur `entity` lui ôtera encore, par lanceur (valeur × tours restants ; lanceur inconnu : -1). Vide : aucun poison. */
export function pendingPoisonOf(entity: Entity): Map<number, number> {
	const pending = new Map<number, number>()
	for (const effect of entity.effects ?? []) {
		if (effect.type !== Effect.POISON || !(effect.value > 0) || !(effect.turns > 0)) continue
		const caster = idOf(effect.caster) ?? -1
		pending.set(caster, (pending.get(caster) ?? 0) + effect.value * effect.turns)
	}
	return pending
}

/** Total de `pendingPoisonOf`, plafonné aux PV de l'entité : ce qu'un antidote lancé sur elle lui épargne. */
export function poisonLossOf(entity: Entity): number {
	let total = 0
	for (const loss of pendingPoisonOf(entity).values()) total += loss
	return Math.min(total, Math.max(0, entity.life))
}
