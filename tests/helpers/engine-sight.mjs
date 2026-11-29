/**
 * Ligne de vue du moteur, recopiée de leek-wars-generator `Map.verifyLoS` (appelé par `Field.lineOfSight`, `FieldClass.lineOfSight`) :
 * cases du segment parcourues colonne par colonne ; une case hors carte ou obstacle bloque ; une case occupée par une entité vivante
 * bloque, sauf la case de départ, la case d'arrivée (vue dégagée) et `ignored` (la case du poireau qui appelle).
 */
export function engineLineOfSight(cellAt, ignored = () => null) {
	return (start, end) => {
		const a = Math.abs(start.y - end.y)
		const b = Math.abs(start.x - end.x)
		const dx = start.x > end.x ? -1 : 1
		const dy = start.y < end.y ? 1 : -1
		const path = []
		if (b === 0) {
			path.push(0, a + 1)
		} else {
			const d = a / b / 2
			let h = 0
			for (let i = 0; i < b; ++i) {
				const y = 0.5 + (i * 2 + 1) * d
				path.push(h, Math.ceil(y - 0.00001) - h)
				h = Math.floor(y + 0.00001)
			}
			path.push(h, a + 1 - h)
		}
		const skip = ignored()
		for (let p = 0; p < path.length; p += 2) {
			for (let i = 0; i < path[p + 1]; ++i) {
				const cell = cellAt(start.x + (p / 2) * dx, start.y + (path[p] + i) * dy)
				if (cell === null || cell.obstacle) return false
				if (cell.entity !== null && cell.entity !== undefined && cell.entity.life > 0) {
					if (cell.x === start.x && cell.y === start.y) continue
					if (cell.x === end.x && cell.y === end.y) return true
					if (skip === null || skip.x !== cell.x || skip.y !== cell.y) return false
				}
			}
		}
		return true
	}
}
