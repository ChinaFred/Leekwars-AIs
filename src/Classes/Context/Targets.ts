// @version:5.8
// file version: 2

/** Un coffre n'est pas un adversaire : suivi à part, jamais ciblé ni compté dans le danger. */
export function isChest(entity: Entity): boolean {
	return typeof Chest !== "undefined" && entity instanceof Chest
}

/** Ennemis vivants hors coffres : seule liste à utiliser pour cibler et évaluer le danger. */
export function aliveEnemies(): Entity[] {
	return Fight.getAliveEnemies().filter((enemy) => !isChest(enemy))
}

/** Invocation (bulbe) : classe officielle `Bulb` (arbre des classes, doc JavaScript_and_TypeScript : `enemy instanceof Bulb`). */
export function isSummon(entity: Entity): boolean {
	return typeof Bulb !== "undefined" && entity instanceof Bulb
}

/**
 * Cibles du livre : `enemies` sans les invocations à qui aucun dégât sur moi n'a été attribué de tout le combat (`hitMe` faux),
 * tant qu'un ennemi non invoqué est vivant : une invocation meurt avec son invocateur (combat 55080670), tuer le dernier poireau
 * gagne. Elles restent des obstacles (`Cell.entity`) et comptent dans la carte de danger, qui lit `aliveEnemies`.
 */
export function targetEnemies(enemies: readonly Entity[], hitMe: (enemyId: number) => boolean): Entity[] {
	if (!enemies.some((enemy) => !isSummon(enemy))) return [...enemies]
	return enemies.filter((enemy) => !isSummon(enemy) || hitMe(enemy.id))
}

/** Coffres vivants (sans appel API si le moteur ne fournit pas la classe `Chest`). */
export function aliveChests(): Entity[] {
	if (typeof Chest === "undefined") {
		return []
	}
	return Fight.getAliveEnemies().filter((enemy) => isChest(enemy))
}

/** Ennemi le plus proche hors coffres ; null s'il n'en reste aucun. */
export function nearestEnemy(): Entity | null {
	const nearest = Fight.getNearestEnemy()
	if (nearest === null || !isChest(nearest)) {
		return nearest
	}
	const me = Fight.me
	let best: Entity | null = null
	let bestDistance = Number.POSITIVE_INFINITY
	for (const enemy of aliveEnemies()) {
		const distance = me.distance(enemy)
		if (distance < bestDistance) {
			best = enemy
			bestDistance = distance
		}
	}
	return best
}
