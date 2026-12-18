// @version:5.8
// file version: 2
import { isSummon, isTurret } from "./Targets.js"

/**
 * Ennemis qui me visent (idée de l'éleveur du 17 décembre 2026, guerre nulle de la veille à 23h15 : GrosPoivreau 54 tours sur 64 sans dégât,
 * souvent immobile à 21 cases, la carte additionnant le danger de 10 ennemis comme s'ils le visaient tous). En combat d'équipe et en guerre
 * (situation `equipe`, lue par `TurnObservation`), la carte de danger ne compte un ennemi que si je suis parmi ses `AIMED_RANK` cibles les plus
 * proches : poireaux vivants et tourelle de mon camp, moi compris, à la distance de Manhattan de sa case (une égalité compte pour moi). Les
 * autres restent observés (mémoire, portée, obstacles, corps) mais ne pèsent ni dans le danger ni dans la chance de mort. Invocations de mon
 * camp : pas des cibles. Hypothèse assumée : un ennemi tire sur l'une de ses deux cibles les plus proches ; une zone qui me touche en visant
 * un allié voisin n'est pas comptée.
 */
export const AIMED_RANK = 2

/**
 * Cases que je peux gagner au-delà de mes PM dans le tour, pour choisir les ennemis que la carte prépare (`aimingWithin`) : un saut (portée 3)
 * et un boost de PM (+2). Borne large : un ennemi préparé qui ne me vise sur aucune case lue ne coûte que sa préparation.
 */
export const AIM_EXTRA_REACH = 5

/** Ennemis de `enemies` pour qui `me` est parmi les `rank` cibles les plus proches de mon camp (`camp` : mes alliés, moi exclu). */
export function aimingAt(me: Entity, enemies: readonly Entity[], camp: readonly Entity[], rank = AIMED_RANK): Entity[] {
	const targets: Array<{ readonly x: number; readonly y: number }> = []
	for (const ally of camp) {
		if (ally.id === me.id || !(ally.life > 0) || (isSummon(ally) && !isTurret(ally))) continue
		const cell = ally.cell
		if (cell !== null && cell !== undefined) targets.push({ x: cell.x, y: cell.y })
	}
	const mine = me.cell
	if (mine === null || mine === undefined || targets.length < rank) return [...enemies]
	const mx = mine.x
	const my = mine.y
	return enemies.filter((enemy) => {
		const cell = enemy.cell
		if (cell === null || cell === undefined) return true
		const ex = cell.x
		const ey = cell.y
		const here = Math.abs(mx - ex) + Math.abs(my - ey)
		let nearer = 0
		for (const target of targets) {
			if (Math.abs(target.x - ex) + Math.abs(target.y - ey) < here && ++nearer >= rank) return false
		}
		return true
	})
}

/** Case d'un ennemi et distance (Manhattan) de sa `rank`e cible la plus proche de mon camp, moi exclu : plus loin que `limit`, il ne me vise pas. */
export interface AimLimit { readonly x: number; readonly y: number; readonly limit: number }

/**
 * La même règle, lue CASE PAR CASE (tournoi d'IA, manche Guerre du 18 décembre 2026 : avec la règle lue depuis ma seule case de départ, un
 * frappeur avançait vers des ennemis que la carte ne comptait pas et mourait au tour 11 en moyenne, contre le tour 21 avant). Pour chaque
 * ennemi, la distance de sa `rank`e cible la plus proche parmi mes alliés (`camp`, moi exclu) : sur une case, il me vise si elle est au plus
 * à cette distance de lui (égalité pour moi, comme `aimingAt`). Null : moins de `rank` cibles dans mon camp, tout ennemi compte partout. Un ennemi
 * sans case n'a pas d'entrée : il compte partout.
 */
export function aimLimits(me: Entity, enemies: readonly Entity[], camp: readonly Entity[], rank = AIMED_RANK): Map<number, AimLimit> | null {
	const targets: Array<{ readonly x: number; readonly y: number }> = []
	for (const ally of camp) {
		if (ally.id === me.id || !(ally.life > 0) || (isSummon(ally) && !isTurret(ally))) continue
		const cell = ally.cell
		if (cell !== null && cell !== undefined) targets.push({ x: cell.x, y: cell.y })
	}
	if (targets.length < rank) return null
	const limits = new Map<number, AimLimit>()
	for (const enemy of enemies) {
		const cell = enemy.cell
		if (cell === null || cell === undefined) continue
		const ex = cell.x
		const ey = cell.y
		const distances = targets.map((target) => Math.abs(target.x - ex) + Math.abs(target.y - ey)).sort((a, b) => a - b)
		limits.set(enemy.id, { x: ex, y: ey, limit: distances[rank - 1]! })
	}
	return limits
}

/** L'ennemi `id` me vise-t-il sur la case (`x`, `y`) ? Sans entrée dans `limits` : oui. */
export function aimsAt(limits: ReadonlyMap<number, AimLimit>, id: number, x: number, y: number): boolean {
	const found = limits.get(id)
	return found === undefined || Math.abs(x - found.x) + Math.abs(y - found.y) <= found.limit
}

/** Ennemis qui me visent sur au moins une case à `reach` cases de la mienne (mes PM, un saut, un boost de PM) : les seuls que la carte prépare. */
export function aimingWithin(me: Entity, enemies: readonly Entity[], limits: ReadonlyMap<number, AimLimit>, reach: number): Entity[] {
	const mine = me.cell
	if (mine === null || mine === undefined) return [...enemies]
	const mx = mine.x
	const my = mine.y
	return enemies.filter((enemy) => {
		const found = limits.get(enemy.id)
		return found === undefined || Math.abs(mx - found.x) + Math.abs(my - found.y) - reach <= found.limit
	})
}
