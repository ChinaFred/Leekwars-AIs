// @version:5.8
// file version: 1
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
