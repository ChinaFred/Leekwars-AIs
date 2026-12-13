// @version:5.8
// file version: 7

/** Camps lus par entité (`sideOf`) : fixes sur le combat (moteur : équipe posée à l'entrée de l'entité). */
const sides = new Map<number, number>()

/**
 * Camp d'une entité dans le combat (`Entity.side`, getSide, 5 opérations ; fiche 213), lu une fois par entité et par combat. Moteur : en
 * battle royale chaque poireau a le sien et ses invocations le même que lui ; deux entités sont alliées si elles ont le même. Null :
 * illisible (objet factice), non mémorisé ; l'appelant garde alors la règle à deux camps (mes alliés du jeu contre mes ennemis).
 */
export function sideOf(entity: Entity): number | null {
	const known = sides.get(entity.id)
	if (known !== undefined) return known
	const side = entity.side
	if (typeof side !== "number" || !Number.isFinite(side)) return null
	sides.set(entity.id, side)
	return side
}

/** Un coffre n'est pas un adversaire : suivi à part, jamais ciblé ni compté dans le danger. */
export function isChest(entity: Entity): boolean {
	return typeof Chest !== "undefined" && entity instanceof Chest
}

/** Ennemis vivants hors coffres : seule liste à utiliser pour cibler et évaluer le danger. */
export function aliveEnemies(): Entity[] {
	return Fight.getAliveEnemies().filter((enemy) => !isChest(enemy))
}

/**
 * Invocation : `Entity.summoned` (moteur `Entity.isSummon`), ou classe officielle `Bulb`. Une plante (piment, maïs, prototaxite : type
 * `TYPE_PLANT` du moteur 2.50, enracinée) est une invocation sans être un `Bulb` : lue comme un poireau, elle passait pour une cible
 * impossible à écarter et coupait le livre à 4 poireaux et un piment (tournoi d'IA, combat 55643847 : `enemies bound (5 > 4)`).
 */
export function isSummon(entity: Entity): boolean {
	return entity.summoned === true || (typeof Bulb !== "undefined" && entity instanceof Bulb)
}

/**
 * Tourelle d'équipe : classe officielle `Turret` (`leekwars.d.ts` officiel). Ni poireau ni invocation : sa mort fait perdre son camp, mais
 * tuer tous les poireaux adverses gagne sans elle (encyclopédie « Tourelles » ; moteur `Team.isDead`).
 */
export function isTurret(entity: Entity): boolean {
	return typeof Turret !== "undefined" && entity instanceof Turret
}

/**
 * Cibles : `enemies` sans les invocations à qui aucun dégât sur moi n'a été attribué de tout le combat (`hitMe` faux),
 * tant qu'un ennemi non invoqué est vivant : une invocation meurt avec son invocateur (combat 55080670), tuer le dernier poireau
 * gagne. Elles restent des obstacles (`Cell.entity`) et comptent dans la carte de danger, qui lit `aliveEnemies`.
 */
export function targetEnemies(enemies: readonly Entity[], hitMe: (enemyId: number) => boolean): Entity[] {
	if (!enemies.some((enemy) => !isSummon(enemy))) return [...enemies]
	return enemies.filter((enemy) => !isSummon(enemy) || hitMe(enemy.id))
}

/**
 * Une seule règle de cibles pour le livre, le plan conjoint et le plan B (l'approche passive est retirée, fiche 307) : `living`
 * (vivants hors coffres) sert au danger, aux positions et au contrôle `ThreatMap.enemyCount` ; `targets` (`targetEnemies`) aux
 * tirs, au progrès et à la victoire.
 * `hitMe` absent : aucun dégât attribué (combats 55082497, 55082504, 55082494 : 623 dégâts du repli sur des bulbes inoffensifs).
 */
export function livingTargets(hitMe: (enemyId: number) => boolean = () => false): { living: Entity[]; targets: Entity[] } {
	const living = aliveEnemies().filter((enemy) => enemy.life > 0)
	return { living, targets: targetEnemies(living, hitMe) }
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
