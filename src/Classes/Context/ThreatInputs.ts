// @version:5.8
// file version: 2
import { ChestView } from "./ChestDanger.js"
import { EnemyProfile } from "./EnemyProfile.js"
import { sideOf } from "./Targets.js"
import { isMpBoostType, isPowerBoostType, isStrengthBoostType, isTpBoostType, multipliesTargets } from "./ShotPlan.js"
import { BodyRef, CountedEntity, ThreatBody, ThreatEnemy } from "./ThreatTypes.js"
import { idOf } from "./HitAttribution.js"

/**
 * Entrées de la carte de danger lues sur les entités : état au prochain tour, puces prêtes, corps, entités comptées, corps partis et
 * clé de ligne de vue (fiche 216 : découpage de `EnemyMemory.ts`).
 */

/** Ennemis vivants distincts de la liste (même filtre que `enemyInputs`), armés ou non : `ThreatMap.enemyCount`. */
export function livingCount(enemies: readonly Entity[]): number {
	return new Set(enemies.filter((enemy) => enemy.life > 0).map((enemy) => enemy.id)).size
}

/** Entité vue par la clé de ligne de vue : un coffre (`ChestView`) n'a pas d'id. */
type Occupant = { readonly id?: number; readonly life: number; readonly cell: Cell | null }

/** Corps partis d'un tireur (`departureOf`) : ceux qui ne bouchent plus sa vue ni ses chemins. */
export type Departure = (shooter: Entity) => readonly BodyRef[]

export const NO_DEPARTED: readonly BodyRef[] = []

/** Rang lisible dans l'ordre de jeu (`Entity.turnOrder`) ; null : absent (mock), entité morte, valeur non entière ou ≤ 0. */
function rankOf(entity: Entity): number | null {
	const rank = entity.turnOrder
	return typeof rank === "number" && Number.isInteger(rank) && rank > 0 ? rank : null
}

/**
 * Corps partis de la carte de `owner` (fiche 212) : pour un tireur, les entités vivantes de `entities` autres que `owner` et que lui qui
 * jouent après `owner` et avant lui (ordre cyclique : manche en cours ou suivante ; moteur : une invocation joue juste après son
 * invocateur, dès sa manche), sauf une entité statique (`isStatic` : ni déplacée ni déplaçable). Quand il tirera, elles auront joué : sa
 * zone et sa vue ignorent leur case. Majorant : la case où elles s'arrêtent n'est pas simulée (elle pourrait le gêner). Rang lu une fois
 * par entité (`turnOrder`, 30 opérations), `isStatic` (15) et la case seulement pour une entité qui joue avant un tireur. Rang illisible
 * (mock sans ordre, entité morte) : l'entité n'est ni corps parti ni tireur à corps partis ; celui de `owner` : aucun corps parti.
 */
export function departureOf(owner: Entity, entities: readonly Entity[]): Departure {
	const mine = rankOf(owner)
	if (mine === null) return () => NO_DEPARTED
	const ranks = new Map<number, number | null>([[owner.id, null]])
	const others: Entity[] = []
	let last = mine
	for (const entity of entities) {
		if (ranks.has(entity.id) || !(entity.life > 0)) continue
		const rank = rankOf(entity)
		ranks.set(entity.id, rank === mine ? null : rank)
		if (rank === null || rank === mine) continue
		others.push(entity)
		last = Math.max(last, rank)
	}
	// Places après `owner` : 1 pour l'entité qui le suit ; la manche suivante reprend après la dernière place.
	const after = (rank: number): number => rank > mine ? rank - mine : rank - mine + last
	const bodies = new Map<number, BodyRef | null>()
	const bodyOf = (entity: Entity): BodyRef | null => {
		let body = bodies.get(entity.id)
		if (body === undefined) {
			const cell = entity.isStatic === true ? null : entity.cell
			bodies.set(entity.id, body = cell ? { id: entity.id, x: cell.x, y: cell.y } : null)
		}
		return body
	}
	return (shooter) => {
		const rank = ranks.has(shooter.id) ? ranks.get(shooter.id)! : rankOf(shooter)
		if (rank === null || rank === mine) return NO_DEPARTED
		const limit = after(rank)
		let gone: BodyRef[] | null = null
		for (const entity of others) {
			if (entity.id === shooter.id || after(ranks.get(entity.id)!) >= limit) continue
			const body = bodyOf(entity)
			if (body !== null) (gone ??= []).push(body)
		}
		return gone ?? NO_DEPARTED
	}
}

/**
 * Corps de la carte de `ownerId` (`ThreatMapOptions.bodies`, fiche 210) : entités vivantes de `entities` autres que lui et que les ennemis
 * `enemyIds`, une fois chacune ; PV, invocation et boucliers lus maintenant (accesseurs, quelques entités).
 */
export function bodiesOf(ownerId: number, entities: readonly Entity[], enemyIds: ReadonlySet<number> | null = null): ThreatBody[] {
	const bodies: ThreatBody[] = []
	const seen = new Set<number>([ownerId])
	for (const entity of entities) {
		if (seen.has(entity.id) || !(entity.life > 0) || enemyIds?.has(entity.id) === true) continue
		const cell = entity.cell
		if (!cell) continue
		seen.add(entity.id)
		bodies.push({
			id: entity.id, cell, x: cell.x, y: cell.y, life: entity.life, summoned: entity.summoned === true,
			absoluteShield: entity.absoluteShield ?? 0, relativeShield: entity.relativeShield ?? 0
		})
	}
	return bodies
}

/**
 * Entités comptées par un item multiplié par le nombre de cibles (`ThreatMapOptions.others`) : vivantes de `entities` (une fois chacune ;
 * camp lu, `sideOf`, fiche 213 : en battle royale, un autre ennemi n'est pas l'allié du tireur ; illisible : deux camps, celui des ennemis
 * étant `enemyIds`) et coffres (ennemis de tous, ids négatifs), à leur case actuelle. Undefined, sans lire une seule entité, si aucune arme
 * ni puce des `inputs` n'est multipliée (`multipliesTargets`).
 */
export function countedOf(
	inputs: readonly ThreatEnemy[], entities: readonly Entity[], enemyIds: ReadonlySet<number>, chests: readonly ChestView[]
): CountedEntity[] | undefined {
	if (!inputs.some((input) => [input.weapon, ...input.otherWeapons ?? [], ...input.chips].some((item) => item !== null && multipliesTargets(item)))) {
		return undefined
	}
	const counted: CountedEntity[] = []
	const seen = new Set<number>()
	for (const entity of entities) {
		if (seen.has(entity.id) || !(entity.life > 0) || !entity.cell) continue
		seen.add(entity.id)
		const side = sideOf(entity)
		counted.push({ id: entity.id, x: entity.cell.x, y: entity.cell.y, summoned: entity.summoned === true, enemy: enemyIds.has(entity.id),
			...(side === null ? {} : { side }) })
	}
	chests.forEach((chest, i) => {
		if (chest.life > 0) counted.push({ id: -1 - i, x: chest.cell.x, y: chest.cell.y, summoned: false, enemy: false })
	})
	return counted
}

/**
 * Clé du cache de ligne de vue : cases (id, triés) occupées par une entité vivante des `lists` autre que `ignoredId` (l'appelant, ou
 * l'entité ignorée par `Field.lineOfSight` : sa case ne bloque pas). Seule l'occupation compte pour la ligne de vue : mêmes cases
 * occupées, même clé, quelle que soit la façon de lister les entités (doublons compris).
 */
export function sightKeyOf(ignoredId: number, lists: readonly (readonly Occupant[] | null)[]): string {
	const cells = new Set<number>()
	for (const list of lists) {
		for (const entity of list ?? []) {
			if (entity.id !== ignoredId && entity.life > 0 && entity.cell) cells.add(entity.cell.id)
		}
	}
	return [...cells].sort((a, b) => a - b).join(";")
}

/** PT, PM, force et puissance d'une entité au début de son prochain tour (`nextTurnStats`). */
export interface NextTurnStats {
	readonly tp: number
	readonly mp: number
	readonly strength: number
	readonly power: number
}

/**
 * PT et PM totaux d'une entité lue hors de son tour : `maxTP`/`maxMP` (moteur `getTotalTP`/`getTotalMP`, boosts et entraves en cours
 * compris) s'ils sont lisibles, sinon `tp`/`mp`, qui valent ce total hors de son tour (`Entity.endTurn` remet à zéro les PT et PM
 * dépensés). Seul accesseur lu quand le total est lisible (15 opérations chacun).
 */
export function totalTp(entity: Entity): number {
	const total = entity.maxTP
	return typeof total === "number" && Number.isFinite(total) ? total : entity.tp ?? 0
}

export function totalMp(entity: Entity): number {
	const total = entity.maxMP
	return typeof total === "number" && Number.isFinite(total) ? total : entity.mp ?? 0
}

/**
 * État d'une entité au début de son prochain tour, lue hors de son tour : PT et PM totaux (`totalTp`, `totalMp`), force et puissance
 * courantes (`power`, 15 opérations, absente des objets factices : 0), chacun diminué des boosts de la même caractéristique qu'elle s'est
 * lancés et dont `turns` vaut 1 (moteur `Entity.startTurn` : un effet non périodique perd un tour au début du tour de son lanceur et
 * disparaît à 0). Un boost lancé par une autre entité, ou à `turns` > 1, reste compté ; une entrave aussi. Une seule lecture de
 * `effects` (25 opérations). Pour le tour qu'elle vient de jouer (`suspect`, `isCompatible`), lire les totaux sans rien retrancher.
 */
export function nextTurnStats(entity: Entity): NextTurnStats {
	let tp = totalTp(entity)
	let mp = totalMp(entity)
	let strength = entity.strength ?? 0
	const read = entity.power
	let power = typeof read === "number" && Number.isFinite(read) ? read : 0
	for (const effect of entity.effects ?? []) {
		if (effect.turns !== 1 || idOf(effect.caster) !== entity.id) continue
		if (isTpBoostType(effect.type)) tp -= effect.value
		else if (isMpBoostType(effect.type)) mp -= effect.value
		else if (isStrengthBoostType(effect.type)) strength -= effect.value
		else if (isPowerBoostType(effect.type)) power -= effect.value
	}
	return { tp: Math.max(0, tp), mp: Math.max(0, mp), strength, power }
}

/**
 * Première phase adverse (0 : son prochain tour) où la puce de `enemy` est prête (fiche 143) : recharge lue (`currentCooldownOf`, 30 opérations ;
 * lue hors de son tour, ≤ 1 : prête à son prochain tour) moins 1, au moins 0 ; sinon la mémoire (prête au prochain tour : 0, sinon 1).
 */
export function readyPhaseOf(chip: Chip, enemy: Entity, profile: EnemyProfile): number {
	const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(enemy) : undefined
	return typeof left === "number" && Number.isFinite(left) ? Math.max(0, left - 1) : profile.isChipReadyNextTurn(chip) ? 0 : 1
}

/**
 * Puce de `enemy` utilisable à son prochain tour : le moteur retire au début du tour du lanceur toute recharge ≤ 1. Valeur du moteur
 * (`currentCooldownOf`, 30 opérations) si elle est lisible, sinon recharge suivie par la mémoire (objets factices des tests).
 */
export function readyNextTurn(chip: Chip, enemy: Entity, profile: EnemyProfile): boolean {
	const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(enemy) : undefined
	return typeof left === "number" ? left <= 1 : profile.isChipReadyNextTurn(chip)
}
