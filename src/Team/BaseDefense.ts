// @version:5.8
// file version: 2
import { pendingPoisonOf } from "../Classes/Context/PoisonOn.js"
import { aliveEnemies, isSummon, isTurret } from "../Classes/Context/Targets.js"

/**
 * DÉFENSE DE LA BASE (13 décembre 2026). Notre tourelle morte, le combat est perdu, poireaux vivants ou non. 22 combats d'équipe du 13
 * décembre : les 4 défaites sont notre tourelle tuée 1 à 3 tours après le premier coup, 5 de nos 6 poireaux vivants à 15-21 cases ; dans
 * 55791284 son agresseur (ErwanD) était la cible du chef aux tours 1 et 2, puis abandonné : en s'éloignant de nos poireaux il sortait des 4
 * cibles du livre (`BookTargetCap.ts`, les plus proches de moi).
 * Règle du chef, en fin de tour : l'AGRESSEUR de la base est le poireau ennemi vivant le plus proche de notre tourelle (à égalité le plus petit
 * `id`), s'il est à `BASE_ALERT_RANGE` cases d'elle au plus, s'il a passé notre ligne (plus près d'elle que chacun de nos poireaux vivants : il
 * est encore à portée de nous, une tourelle frappée meurt trop vite pour un retour), ou si elle a perdu des PV depuis la fin de mon tour
 * précédent (à toute distance).
 * Il devient la cible de l'ordre, devant celle de mon plan, et l'ordre porte `defend` : pour chaque poireau des nôtres, chef compris, le tir
 * sur lui vaut `BASE_ORDER_FACTOR` fois son poids au tour joué (au moins) et il reste dans l'état du livre quel que soit le plafond de cibles.
 * Rien n'est imposé : le score juge toujours. Non modélisé : la mort de notre tourelle dans le score du faisceau, le retour à la base de poireaux
 * qui ont un tir sous la main. Non mesuré en combat.
 *
 * EMPOISONNEUR (14 décembre 2026). 16 combats d'équipe du jour : les 5 défaites sont encore notre tourelle tuée, dans 3 d'entre elles surtout
 * par le poison (55867579 : 1 829 PV de poison en 5 tours, aucun coup direct ; 55867305 ; 55867307). L'ennemi le plus proche d'elle n'est alors
 * pas celui qui la tue : l'empoisonneur tire de loin (Venin : 10 cases). Un poison tombe avec son lanceur (moteur `Entity.die`) : le tuer la
 * sauve. Règle : l'ennemi vivant (poireau ou invocation, pas une tourelle) dont le poison posé sur notre tourelle lui ôtera le plus de PV
 * (`poisonerOf` : valeur × tours restants, à égalité le plus petit `id`) est l'agresseur, devant le plus proche. Non mesuré en combat.
 */
export const BASE_ALERT_RANGE = 10
/** Facteur du poids du tir sur l'agresseur de la base (`ORDER.discipline`). */
export const BASE_ORDER_FACTOR = 2.5

const distance = (a: Cell, b: Cell): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** PV de notre tourelle à la fin de mon tour précédent (module du chef) ; null : jamais vus. */
let lastLife: { readonly id: number; readonly life: number } | null = null

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetBaseDefense(): void {
	lastLife = null
}

/** Notre tourelle vivante, null sans tourelle. */
export function alliedTurret(): Entity | null {
	return Fight.getAllies().find((ally) => ally.life > 0 && isTurret(ally)) ?? null
}

/**
 * Agresseur de la base `turret` parmi `enemies` (poireaux vivants) ; `hit` : elle a perdu des PV ; `line` : distance à elle de notre poireau
 * vivant le plus proche (absent : aucun poireau, la ligne ne compte pas) ; null : aucun.
 */
export function aggressorOf(turret: Entity, enemies: readonly Entity[], hit: boolean, line = Number.NEGATIVE_INFINITY): Entity | null {
	let best: Entity | null = null
	let bestDistance = Number.POSITIVE_INFINITY
	for (const enemy of enemies) {
		if (!(enemy.life > 0) || isSummon(enemy) || isTurret(enemy)) continue
		const d = distance(enemy.cell, turret.cell)
		if (d < bestDistance || (d === bestDistance && best !== null && enemy.id < best.id)) {
			best = enemy
			bestDistance = d
		}
	}
	return best !== null && (hit || bestDistance <= BASE_ALERT_RANGE || bestDistance < line) ? best : null
}

/** Empoisonneur de `turret` parmi `enemies` (vivants, tourelle exclue) : celui dont le poison posé sur elle pèse le plus ; null : aucun. */
export function poisonerOf(turret: Entity, enemies: readonly Entity[]): Entity | null {
	const pending = pendingPoisonOf(turret)
	if (pending.size === 0) return null
	let best: Entity | null = null
	let bestPoison = 0
	for (const enemy of enemies) {
		if (!(enemy.life > 0) || isTurret(enemy)) continue
		const poison = pending.get(enemy.id) ?? 0
		if (poison > bestPoison || (poison > 0 && poison === bestPoison && best !== null && enemy.id < best.id)) {
			best = enemy
			bestPoison = poison
		}
	}
	return best
}

/** Fin du tour du chef : l'agresseur de notre base (son empoisonneur, `poisonerOf`, sinon `aggressorOf`), puis mémorise les PV de la tourelle ; null sans tourelle ni agresseur. */
export function baseAggressor(): Entity | null {
	const turret = alliedTurret()
	if (turret === null) {
		lastLife = null
		return null
	}
	const hit = lastLife !== null && lastLife.id === turret.id && turret.life < lastLife.life
	lastLife = { id: turret.id, life: turret.life }
	// Notre ligne : le poireau vivant de mon camp le plus proche de la tourelle (moi compris).
	let line = Number.POSITIVE_INFINITY
	for (const ally of [Fight.me, ...Fight.getAllies()]) {
		if (ally.life > 0 && !isSummon(ally) && !isTurret(ally)) line = Math.min(line, distance(ally.cell, turret.cell))
	}
	const enemies = aliveEnemies()
	return poisonerOf(turret, enemies) ?? aggressorOf(turret, enemies, hit, Number.isFinite(line) ? line : Number.NEGATIVE_INFINITY)
}
