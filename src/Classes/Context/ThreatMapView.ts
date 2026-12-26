// @version:5.8
// file version: 5
import { ShotPlan } from "./ShotPlan.js"
import { BodyRef, cellKey, EnemyPart, EnemyReach, EnemyThreat, FriendHit, ThreatCell } from "./ThreatTypes.js"

/** La carte de danger construite et ses lectures (danger, détail par ennemi, collatéral, relectures) (fiche 216). */

/**
 * Carte de danger de mon poireau pour un tour : une entrée par case que je peux atteindre (case actuelle
 * incluse). Immuable en pratique, remplacée à chaque tour (pas d'accumulation). Sert aussi de conteneur à la
 * zone visée (`buildTargetZone`) : une entrée par case qu'un ennemi peut toucher, atteignable par moi ou non.
 */
export class ThreatMap {
	readonly entityId: number
	readonly turn: number
	/** true si `MAX_THREAT_PAIRS` (ou `maxPairs`) a coupé le calcul : cases non évaluées absentes. */
	readonly truncated: boolean
	/** true si une `ReachableCells` en entrée (la mienne ou celle d'un ennemi) était elle-même tronquée. */
	readonly inputsTruncated: boolean
	/** Ennemis vivants au calcul, armés ou non (ceux sans item offensif utilisable n'ajoutent rien au danger). */
	readonly enemyCount: number
	/** Paires (S, X) examinées. */
	readonly pairsEvaluated: number
	/** Appels effectués à `Field.lineOfSight`. */
	readonly lineOfSightCalls: number
	/** Nombre de cases que je pouvais atteindre (évaluées ou non). */
	readonly candidateCells: number
	/** Zone visée seulement : candidates entièrement évaluées (retenues ou à danger nul) ; null pour la carte de danger. */
	readonly evaluatedCells: number | null
	/** Zone visée seulement : opérations consommées par sa construction ; null sans `System` et pour la carte de danger. */
	readonly operations: number | null
	private readonly byKey: ReadonlyMap<number, ThreatCell>
	private cachedMax: number | null = null
	private cachedMin: number | null = null
	/** Relecture d'un plan à PT réduits (`withFewerTp`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly replan: ((threat: EnemyPart, less: number, unarmed: boolean) => ShotPlan | null) | null
	/** Relecture d'une case sans des corps (`withoutBodies`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly freed: ((cell: Cell, gone: readonly BodyRef[]) => readonly EnemyThreat[] | null) | null
	/** Capacité par distance d'un ennemi (`reachOf`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly reach: ((enemyId: number) => EnemyReach | null) | null
	/** Collatéral d'une case (`collateralAt`) : donné par `buildThreatMap` ; absent (carte faite à la main) : null. */
	private readonly collateral: ((cell: Cell) => readonly FriendHit[]) | null
	/** Relecture d'une part à PM réduits (`withFewerMp`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly hobbled: ((cell: Cell, enemyId: number, less: number) => EnemyThreat | null | undefined) | null
	/** Collatéral déjà calculé, par case. */
	private readonly collaterals = new Map<number, readonly FriendHit[]>()
	/** Ennemis préparés qui me visent sur une case (`ThreatMapOptions.aims`) ; null : carte sans la règle case par case. */
	private readonly aimers: ((cell: Cell) => readonly number[]) | null

	constructor(
		entityId: number,
		turn: number,
		byKey: ReadonlyMap<number, ThreatCell>,
		stats: {
			truncated: boolean
			inputsTruncated: boolean
			enemyCount: number
			pairsEvaluated: number
			lineOfSightCalls: number
			candidateCells: number
			evaluatedCells?: number
			operations?: number | null
		},
		replan?: (threat: EnemyPart, less: number, unarmed: boolean) => ShotPlan | null,
		freed?: (cell: Cell, gone: readonly BodyRef[]) => readonly EnemyThreat[] | null,
		reach?: (enemyId: number) => EnemyReach | null,
		collateral?: (cell: Cell) => readonly FriendHit[],
		hobbled?: (cell: Cell, enemyId: number, less: number) => EnemyThreat | null | undefined,
		aimers?: (cell: Cell) => readonly number[]
	) {
		this.hobbled = hobbled ?? null
		this.aimers = aimers ?? null
		this.replan = replan ?? null
		this.freed = freed ?? null
		this.reach = reach ?? null
		this.collateral = collateral ?? null
		this.entityId = entityId
		this.turn = turn
		this.byKey = byKey
		this.truncated = stats.truncated
		this.inputsTruncated = stats.inputsTruncated
		this.enemyCount = stats.enemyCount
		this.pairsEvaluated = stats.pairsEvaluated
		this.lineOfSightCalls = stats.lineOfSightCalls
		this.candidateCells = stats.candidateCells
		this.evaluatedCells = stats.evaluatedCells ?? null
		this.operations = stats.operations ?? null
	}

	/** Nombre de cases évaluées. */
	get size(): number {
		return this.byKey.size
	}

	/** Cases évaluées, par coût de déplacement croissant (ordre du parcours en largeur). */
	entries(): IterableIterator<ThreatCell> {
		return this.byKey.values()
	}

	has(cell: Cell): boolean {
		return this.byKey.has(cellKey(cell))
	}

	/** Entrée de la case ; null si elle n'est pas dans la carte. */
	entryAt(cell: Cell): ThreatCell | null {
		return this.byKey.get(cellKey(cell)) ?? null
	}

	/** Danger de la case ; null si elle n'est pas dans la carte (non atteignable ou non évaluée). */
	dangerAt(cell: Cell): number | null {
		return this.byKey.get(cellKey(cell))?.danger ?? null
	}

	/**
	 * Ennemis préparés qui me visent sur cette case, lue ou non (règle « qui me vise » case par case, `ThreatMapOptions.aims`) : les seuls dont
	 * la part peut y être non nulle. Null : carte sans cette règle (tous les ennemis comptent partout).
	 */
	aimersAt(cell: Cell): readonly number[] | null {
		return this.aimers === null ? null : this.aimers(cell)
	}

	/** Détail par ennemi (dégâts > 0 seulement) ; vide si la case est inconnue ou sans danger. */
	breakdownAt(cell: Cell): readonly EnemyThreat[] {
		return this.byKey.get(cellKey(cell))?.breakdown ?? []
	}

	/**
	 * Collatéral de la case (fiche 215, `jointCollateral`) : PV que l'entité amie `friendId` (toutes, sans id ; `ThreatMapOptions.bodies`)
	 * perdrait par les coups des ennemis qui me visent sur cette case, chacun jouant le plan qui prend le plus de PV à mon camp ; plafonné à
	 * ses PV. Hors du danger (mes PV). Calculé à la première demande pour la case (la carte ne le lit pas), puis gardé. 0 : case inconnue,
	 * aucun collatéral, ou carte faite à la main.
	 */
	collateralAt(cell: Cell, friendId?: number): number {
		if (this.collateral === null) return 0
		const key = cellKey(cell)
		let hits = this.collaterals.get(key)
		if (hits === undefined) this.collaterals.set(key, hits = this.byKey.has(key) ? this.collateral(cell) : [])
		let total = 0
		for (const hit of hits) if (friendId === undefined || hit.id === friendId) total += hit.damage
		return total
	}

	/**
	 * Plan de l'ennemi d'une part de cette carte (`breakdownAt`) quand il a `less` PT de moins pour tirer (entrave de PT, fiche 143 : tours
	 * simulés) : même case de tir et mêmes items qui touchent (`EnemyThreat.hit`), configurations de boost et armes rejugées (`pairOutcome`).
	 * Minorant du meilleur plan à PT réduits : une autre case de tir pourrait faire mieux. Null : carte faite à la main, ou part sans `hit`.
	 * Une capacité par distance (`reachOf`) se relit de même : mêmes items à portée. `unarmed` : ennemi amputé (Sabre luisant), ses armes (et leurs
	 * niveaux d'éclaboussure) retirées des items qui touchent, ses puces seules.
	 */
	withFewerTp(threat: EnemyPart, less: number, unarmed = false): ShotPlan | null {
		return this.replan === null ? null : this.replan(threat, less, unarmed)
	}

	/**
	 * Part de l'ennemi `enemyId` sur la case quand il a `less` PM de moins (entrave que je pose, fiche 143) : ses options relues sur ses seules cases
	 * de tir à PM − `less` de son départ (`fewerMpOption`), la meilleure ; null : aucun dégât à PM réduits. Undefined : carte faite à la main,
	 * ennemi sans option, ou `less` ≤ 0 (la part de la carte reste). Mémoïsée par (case, ennemi, PM retirés).
	 */
	withFewerMp(cell: Cell, enemyId: number, less: number): EnemyThreat | null | undefined {
		return this.hobbled === null || !(less > 0) ? undefined : this.hobbled(cell, enemyId, less)
	}

	/**
	 * Capacité de l'ennemi `enemyId` contre une case à `distance` (Manhattan) de la case d'où il part (fiche 114 : livre, tours simulés, ennemi
	 * déplacé) : sa meilleure part si tous ses items à portée touchaient, depuis toute case de tir à ses PM (`reachOfOptions`). Majorant : ni
	 * obstacle, ni chemin, ni ligne de vue. Null : carte faite à la main, ou ennemi absent de la carte (sans item offensif : aucune part).
	 */
	reachOf(enemyId: number): EnemyReach | null {
		return this.reach === null ? null : this.reach(enemyId)
	}

	/**
	 * Parts des ennemis survivants sur la case quand les corps `gone` (ennemis que mon plan tue : livre, fiche 210) ne bouchent plus ni
	 * leurs chemins ni leur vue : chaque option d'un survivant que l'un de ces corps peut gêner (à sa portée) est relue, zone refaite sans
	 * eux s'ils la bordent, vue redemandée sans eux (`Shooter.removed`) ; sa part est la meilleure, jamais moins que celle de la carte. Les
	 * ennemis de `gone` sont absents. Null : carte faite à la main, case inconnue, ou aucune part ne change.
	 */
	withoutBodies(cell: Cell, gone: readonly BodyRef[]): readonly EnemyThreat[] | null {
		return this.freed === null || gone.length === 0 ? null : this.freed(cell, gone)
	}

	/** `withoutBodies` peut-elle relire une case (carte de `buildThreatMap`) ? Faux : carte faite à la main, elle rend toujours null. */
	get rereadsBodies(): boolean {
		return this.freed !== null
	}

	/** Plus grand danger de la carte (0 si vide). */
	get maxDanger(): number {
		if (this.cachedMax === null) {
			let max = 0
			for (const entry of this.byKey.values()) {
				max = Math.max(max, entry.danger)
			}
			this.cachedMax = max
		}
		return this.cachedMax
	}

	/** Plus petit danger de la carte (0 si vide). */
	get minDanger(): number {
		if (this.cachedMin === null) {
			let min = Number.POSITIVE_INFINITY
			for (const entry of this.byKey.values()) {
				min = Math.min(min, entry.danger)
			}
			this.cachedMin = Number.isFinite(min) ? min : 0
		}
		return this.cachedMin
	}

	/** Cases de danger minimal, la moins coûteuse en PM d'abord (ma case actuelle en tête à égalité). */
	safestCells(): Cell[] {
		const min = this.minDanger
		const cells: Cell[] = []
		for (const entry of this.byKey.values()) {
			if (entry.danger === min) {
				cells.push(entry.cell)
			}
		}
		return cells
	}
}
