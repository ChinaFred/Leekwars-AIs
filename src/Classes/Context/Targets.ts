// @version:5.8
// file version: 11
import { isCaptureFlag, isChestHunt } from "./FightMode.js"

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

/** Identifiants des deux drapeaux du combat, lus une fois (ils ne changent pas) ; vide hors de la Capture du drapeau. */
let flagIds: Set<number> | null = null

/** Tests : chaque combat a ses drapeaux. */
export function resetFlags(): void {
	flagIds = null
}

/**
 * Drapeau de la Capture du drapeau (`FightMode.isCaptureFlag`) : invincible, sans tour ni arme, le moteur le range parmi les alliés ou les
 * ennemis comme une tourelle (`State.getTeamEntitiesForAI`). Ni cible, ni source de danger, ni allié à soigner : seul `CaptureFlag.ts` le lit
 * (combats 56119235, 56130750, 56146573 : le drapeau adverse comptait parmi les ennemis « sans qui pas de victoire »).
 */
export function isFlag(entity: Entity): boolean {
	if (flagIds === null) {
		flagIds = new Set()
		if (isCaptureFlag()) {
			for (const flag of [Fight.getAlliedFlag?.() ?? null, Fight.getEnemyFlag?.() ?? null]) if (flag !== null) flagIds.add(flag.id)
		}
	}
	return flagIds.size > 0 && flagIds.has(entity.id)
}

/**
 * Ennemis vivants hors coffres et drapeaux : seule liste à utiliser pour cibler et évaluer le danger. Battle royale et chasse aux coffres (`FightMode.ts`) :
 * tous les joueurs, sans tri (décision de l'éleveur du 15 décembre 2026 : pas d'heuristique, les poids du livre tranchent, déclarés par
 * situation dans `Main/` ; combat 55900313 : 1 joueur retenu sur 19 au tour 1, mort au tour 4 sous 5 joueurs ; battle royale 55902310 : 2
 * retenus sur 16 au tour 2, tué au tour 3 par un poireau non retenu).
 */
export function aliveEnemies(): Entity[] {
	return Fight.getAliveEnemies().filter((enemy) => !isChest(enemy) && !isFlag(enemy))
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
 * Chasse aux coffres (`FightMode.isChestHunt`) : les cibles sont les coffres vivants, dont l'ouverture gagne pour tous les vivants ; les
 * autres joueurs (`living`) restent des sources de danger, jamais visées (combat 55791324 : 7 joueurs tués, puis 20 tours sans rien faire).
 */
export function livingTargets(hitMe: (enemyId: number) => boolean = () => false): { living: Entity[]; targets: Entity[] } {
	const living = aliveEnemies().filter((enemy) => enemy.life > 0)
	if (isChestHunt()) {
		const chests = aliveChests().filter((chest) => chest.life > 0)
		if (chests.length > 0) return { living, targets: chests }
	}
	return { living, targets: targetEnemies(living, hitMe) }
}

/** Coffres vivants (sans appel API si le moteur ne fournit pas la classe `Chest`). */
export function aliveChests(): Entity[] {
	if (typeof Chest === "undefined") {
		return []
	}
	return Fight.getAliveEnemies().filter((enemy) => isChest(enemy))
}

/** Ennemi le plus proche hors coffres et drapeaux ; null s'il n'en reste aucun. */
export function nearestEnemy(): Entity | null {
	const nearest = Fight.getNearestEnemy()
	if (nearest === null || (!isChest(nearest) && !isFlag(nearest))) {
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
