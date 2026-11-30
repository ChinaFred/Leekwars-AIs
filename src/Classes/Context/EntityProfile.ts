// @version:5.8
// file version: 2
import { ReachableCells } from "./ReachableCells.js"

/**
 * Ce que l'on sait d'une entité (moi, allié ou ennemi) : identité et cases atteignables. Les PM d'une autre entité ne sont pas
 * gardés : relus à chaque tour (`nextTurnStats`, `EnemyMemory.ts`).
 * Collecte de données uniquement : aucune décision tactique n'en dépend. `EnemyProfile` en hérite.
 */
export class EntityProfile {
	readonly id: number
	readonly name: string
	readonly level: number
	readonly identifiedTurn: number
	/** Cases atteignables calculées au début de mon dernier tour (null : jamais calculées ou entité morte). */
	reachable: ReachableCells | null = null

	constructor(entity: Entity, turn: number) {
		this.id = entity.id
		this.name = entity.name
		this.level = entity.level
		this.identifiedTurn = turn
	}

	/** PM utilisés pour `reachable` (null s'il n'y en a pas). */
	get reachableMp(): number | null {
		return this.reachable?.mp ?? null
	}

	/** Tour de calcul de `reachable` (null s'il n'y en a pas). */
	get reachableTurn(): number | null {
		return this.reachable?.turn ?? null
	}

	setReachable(reachable: ReachableCells): void {
		this.reachable = reachable
	}

	clearReachable(): void {
		this.reachable = null
	}
}
