// @version:5.8
// file version: 1

/**
 * Part d'un ennemi dans le danger d'une case (`EnemyThreat` de la carte de danger), avec ses coups quand ils sont connus :
 * `damage` = Σ `hits` + `unshielded`. Sans `hits` (carte construite sans détail), la part n'a pas de coups connus.
 */
export interface ThreatPart {
	readonly enemyId: number
	readonly damage: number
	/** Dégâts de chaque coup que les boucliers réduisent (un par feature `DAMAGE`, `featureHits`). */
	readonly hits?: readonly number[]
	/** Part que les boucliers ne réduisent pas (poison). */
	readonly unshielded?: number
}

const NO_IDS: readonly number[] = []

/**
 * Danger d'une case que MES boucliers retirent, coup par coup. Moteur (`EffectDamage`, leek-wars-generator) : à chaque coup
 * `d -= d × relatif / 100 + absolu`, plancher 0 ; le bouclier absolu est un retrait fixe PAR COUP, jamais consommé (aucune réserve de
 * points) : n coups de `d` perdent chacun min(d, d × R / 100 + A), un bouclier annule donc les petits coups en entier. Poison : ni
 * `EffectPoison` ni `Entity.removeLife` ne lisent les boucliers, il n'est pas réduit.
 *
 * `danger` = danger de la case SANS les ennemis de `excluded` (morts, ou tués par le tour : `BeamEnv.partAt`). Ce qu'aucune part à coups
 * connus n'explique (part sans `hits`, coffre, case sans détail) reste un seul bloc au modèle de réserve d'avant, `min(reste, A + reste ×
 * R / 100)` : sans aucune part, le résultat est exactement `min(danger, A + danger × R / 100)`. Coût : O(parts + coups).
 * `absolute` : points par coup ; `relative` : % (≤ 100).
 */
export function shieldedCredit(
	danger: number, parts: readonly ThreatPart[] | undefined, absolute: number, relative: number, excluded: readonly number[] = NO_IDS
): number {
	let credit = 0
	let explained = 0
	if (parts !== undefined) {
		for (const part of parts) {
			if (part.hits === undefined || excluded.includes(part.enemyId)) continue
			explained += part.damage
			for (const hit of part.hits) credit += Math.min(hit, absolute + hit * relative / 100)
		}
	}
	const rest = explained === 0 ? danger : Math.max(0, danger - explained)
	return credit + Math.min(rest, absolute + rest * relative / 100)
}
