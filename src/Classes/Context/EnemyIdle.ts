// @version:5.8
// file version: 1

/** Tours d'inertie adverse pendant lesquels ma perte attendue garde son prix plein, puis part du prix retirée à chaque tour inerte de plus. */
export const IDLE_TURNS_AT_FULL_PRICE = 2
export const IDLE_PRICE_STEP = 0.5

/** Un vivant vu au début de mon tour : ennemi ou membre de mon camp (moi, alliés, invocations). */
export interface IdleView {
	readonly id: number
	readonly cell: { readonly x: number; readonly y: number }
	readonly life: number
	readonly effects?: { readonly length: number }
}

interface Seen { cell: string; life: number; effects: number; idle: number }

/**
 * Ennemis inertes (combat 55760475, nul : Firenze91, IA en panne à chaque tour, ne bouge ni ne tire pendant 64 tours ; Opioleek, sous le
 * profil de booster, s'arrête à 11 cases parce que l'approche coûtait 52,5 de perte attendue pour 97 dégâts sur 100 PV). Le danger d'une case
 * suppose que chaque ennemi avance et tire ; un ennemi qui n'a rien fait depuis plusieurs tours ne le fera sans doute pas au suivant.
 *
 * Un tour adverse est inerte pour un ennemi quand, d'un début de mon tour au suivant, il est resté sur sa case, n'a pas regagné de PV et ne
 * porte pas plus d'effets, et que personne de mon camp (moi, alliés, invocations) n'a perdu de PV ni disparu : un tir sur un allié ou sur un
 * bulbe ne laisse aucune trace sur le tireur. Tout le reste remet son compteur à zéro, y compris ce que je lui inflige moi-même (un effet posé
 * par moi compte comme le sien : lecture prudente). Un ennemi apparu (invocation) commence à zéro.
 *
 * `factor` : facteur du prix de ma perte attendue (terme de défense du score, multiplié à l'avance de `BookLead.ts`), selon le plus petit
 * compteur des ennemis vivants : 1 jusqu'à `IDLE_TURNS_AT_FULL_PRICE` = 2 tours inertes, 0,5 au 3e, 0 au 4e. Comme l'avance, il ne touche ni
 * la perte sûre, ni le coût d'un tour mortel, ni la limite létale. Un campeur immobile qui attendait que j'entre à sa portée tire : son
 * compteur repart de zéro et le prix plein revient au tour suivant ; le prix de l'erreur est une salve.
 */
export class IdleTracker {
	private turnSeen = -1
	private enemies = new Map<number, Seen>()
	private side = new Map<number, number>()
	private least = 0

	/** Plus petit nombre de tours inertes consécutifs parmi les ennemis vivants (0 sans ennemi). */
	get turns(): number { return this.least }

	get factor(): number {
		return Math.max(0, Math.min(1, 1 - IDLE_PRICE_STEP * (this.least - IDLE_TURNS_AT_FULL_PRICE)))
	}

	/** À appeler une fois au début de MON tour (idempotent dans un même tour) : ennemis vivants, puis vivants de mon camp, moi compris. */
	observe(turn: number, enemies: readonly IdleView[], mine: readonly IdleView[]): void {
		if (turn === this.turnSeen) return
		const first = this.turnSeen < 0
		this.turnSeen = turn
		let hurt = false
		const side = new Map<number, number>()
		for (const entity of mine) {
			const before = this.side.get(entity.id)
			if (before !== undefined && entity.life < before) hurt = true
			side.set(entity.id, entity.life)
		}
		// Un des miens a disparu (mort) : quelqu'un a tiré.
		for (const id of this.side.keys()) if (!side.has(id)) hurt = true
		this.side = side
		const seen = new Map<number, Seen>()
		let least = Number.POSITIVE_INFINITY
		for (const enemy of enemies) {
			const cell = `${enemy.cell.x},${enemy.cell.y}`
			const effects = enemy.effects?.length ?? 0
			const before = this.enemies.get(enemy.id)
			const still = !first && !hurt && before !== undefined && before.cell === cell && enemy.life <= before.life && effects <= before.effects
			const idle = still ? before.idle + 1 : 0
			seen.set(enemy.id, { cell, life: enemy.life, effects, idle })
			least = Math.min(least, idle)
		}
		this.enemies = seen
		this.least = Number.isFinite(least) ? least : 0
	}
}
