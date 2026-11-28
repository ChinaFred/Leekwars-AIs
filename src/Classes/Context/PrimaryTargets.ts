// @version:5.8
// file version: 1
import { aliveEnemies } from "./Targets.js"

/**
 * Poids des dégâts sur une cible NON principale tant qu'une cible principale vit (et aucun bonus de kill). Une invocation (bulbe) apparue
 * après le tour 1 ne doit pas détourner le tir du poireau : ses PV sans bouclier valent des dégâts « faciles » qui écrasaient ceux
 * absorbés par le bouclier du poireau (combat 55055291 : 573 dégâts sur les bulbes, 35 sur Neuraleek). Non exclue : un bulbe qui
 * bloque la ligne de vue ou le passage, ou un poireau hors de portée, laisse une action utile. Valeur non calibrée en combat.
 */
export const NON_PRIMARY_TARGET_WEIGHT = 0.15

/**
 * Cibles principales : ids des ennemis (hors coffres) présents au tour 1, lus à chaque appel DU TOUR 1, figés ensuite (lecture paresseuse :
 * valable que l'observation ait eu lieu ou non). Sans appel au tour 1 (combat repris plus tard), aucune n'est connue : toute
 * entité vaut son poids plein. Un combat neuf (tour qui recule, ou tour 1) efface la mémoire.
 */
let primary: ReadonlySet<number> | null = null
let lastTurn = 0

/** Efface la mémoire (tests : un module partagé entre plusieurs combats simulés dans le même processus). */
export function resetPrimaryTargets(): void {
	primary = null
	lastTurn = 0
}

/** Ids des cibles principales, ou null si le tour 1 n'a pas été vu. */
export function primaryTargets(): ReadonlySet<number> | null {
	const turn = Fight.turn
	if (turn < lastTurn) primary = null
	lastTurn = turn
	// Au tour 1, relu à chaque appel : aucun ennemi n'agit pendant MON tour, la liste ne change pas, et un combat neuf (tour 1) repart de zéro.
	if (turn === 1) primary = new Set(aliveEnemies().map((enemy) => enemy.id))
	return primary
}

/** Les cibles principales si au moins une des entités vivantes de `enemies` en est une, sinon null (toute entité à poids plein). */
export function activePrimary(enemies: readonly Entity[]): ReadonlySet<number> | null {
	const ids = primaryTargets()
	return ids !== null && enemies.some((enemy) => enemy.life > 0 && ids.has(enemy.id)) ? ids : null
}

/** Poids des dégâts sur `target` : 1 sans cible principale vivante ou pour une principale, `NON_PRIMARY_TARGET_WEIGHT` sinon. */
export function targetWeight(active: ReadonlySet<number> | null, target: { readonly id: number }): number {
	return active === null || active.has(target.id) ? 1 : NON_PRIMARY_TARGET_WEIGHT
}

/** Principales vivantes d'abord (ordre relatif conservé) : les bornes de nombre de cibles ne doivent pas écarter le poireau. */
export function primaryFirst(enemies: Entity[], active: ReadonlySet<number> | null): Entity[] {
	if (active === null) return enemies
	return [...enemies.filter((enemy) => active.has(enemy.id)), ...enemies.filter((enemy) => !active.has(enemy.id))]
}
