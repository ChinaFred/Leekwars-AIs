// @version:5.8
// file version: 1

/**
 * Mêlées générales du jeu, lues sur le type du combat (`Fight.type`, pont `objects.js` : `getFightType` ; valeurs de `State.java` du moteur
 * leek-wars-generator : solo 0, éleveur 1, équipe 2, battle royale 3, guerre 5, chasse aux coffres 6, colosse 7). Chaque poireau y a son
 * propre camp (`State.addEntity`, `Entity.side`) : le jeu rend donc tous les autres dans `getEnemies`. Le livre garde sa question (« qui est
 * mon ennemi ? ») et y répond selon le mode (`Targets.ts`) :
 * - battle royale : le dernier vivant gagne ; +2 de puissance à tous par tour, +10 (+ la moitié de celle de sa victime) à qui porte le coup
 *   de grâce (`State.onEntityDie`, `giveBRPower`). Chacun a 18 autres cibles : seuls comptent ceux qui me visent sans doute, et une proie.
 * - chasse aux coffres : tous les vivants gagnent quand le dernier coffre s'ouvre (`Fight.computeWinner`), personne sinon. Les coffres sont
 *   les cibles ; les autres joueurs ne sont que des sources de danger.
 * Type absent (objet factice, ancien moteur) : aucun mode, jeu inchangé.
 */
const BATTLE_ROYALE = 3
const CHEST_HUNT = 6
/** Types complets du moteur (`State.FULL_TYPE_BATTLE_ROYALE` ; `FULL_TYPE_CHEST_HUNT_GARDEN`, `_AUTO`) : acceptés aussi, aucun type court ne les vaut. */
const FULL_BATTLE_ROYALE = 15
const FULL_CHEST_HUNT: readonly number[] = [22, 23]

function fightType(): number | null {
	if (typeof Fight === "undefined") return null
	const type = Fight.type
	return typeof type === "number" ? type : null
}

const royal = (type: number | null): boolean => type !== null && (type === (Fight.Type?.BATTLE_ROYALE ?? BATTLE_ROYALE) || type === FULL_BATTLE_ROYALE)
const hunt = (type: number | null): boolean => type !== null && (type === (Fight.Type?.CHEST_HUNT ?? CHEST_HUNT) || FULL_CHEST_HUNT.includes(type))

/** Battle royale (`FIGHT_TYPE_BATTLE_ROYALE`). Lecture absente (mocks, moteur ancien) : faux. */
export function isBattleRoyale(): boolean {
	return royal(fightType())
}

/** Chasse aux coffres (`FIGHT_TYPE_CHEST_HUNT`). */
export function isChestHunt(): boolean {
	return hunt(fightType())
}

/** Mêlée générale : battle royale ou chasse aux coffres. */
export function isFreeForAll(): boolean {
	const type = fightType()
	return royal(type) || hunt(type)
}

/** Ce que la règle lit d'une entité : case lue une fois, vie, invocateur. */
export interface MeleeBody {
	readonly id: number
	readonly x: number
	readonly y: number
	readonly life: number
	readonly maxLife: number
	/** Invocation : identifiant de son invocateur (null : inconnu) ; absent : poireau. */
	readonly summoner?: number | null
}

/** Un adversaire me compte parmi ses `MELEE_RANKS` cibles les plus proches : il me vise sans doute. */
export const MELEE_RANKS = 2
/** Jusqu'à ce nombre de poireaux adverses, la mêlée se joue comme un combat ordinaire : tous sont mes ennemis. */
export const MELEE_DUEL = 4
/** Proie : un poireau à `PREY_REACH` cases au plus et à `PREY_LIFE` de sa vie au plus (le coup de grâce paie en battle royale). */
export const PREY_REACH = 10
export const PREY_LIFE = 0.35
/** Invocation d'invocateur illisible : mon ennemie à cette distance au plus. */
export const MELEE_SUMMON_REACH = 8

const gap = (a: MeleeBody, b: MeleeBody): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/**
 * Mes ennemis du moment en mêlée générale, parmi `others` (tous les vivants que le jeu dit ennemis, hors coffres) ; null : tous (au plus
 * `MELEE_DUEL` poireaux, la fin du combat). Un poireau E est mon ennemi si moins de `MELEE_RANKS` autres poireaux sont strictement plus
 * proches de lui que moi (il a mieux à viser sinon), ou s'il est une proie (`prey` : battle royale). Aucun : le plus proche, pour que le
 * livre garde une cible et une carte de danger. Une invocation suit son invocateur. Distances de Manhattan, sans obstacle ni portée :
 * heuristique non calibrée (2 battle royales et 3 chasses lues le 14 décembre 2026).
 */
export function meleeFoes(me: MeleeBody, others: readonly MeleeBody[], prey: boolean): Set<number> | null {
	const leeks = others.filter((other) => other.summoner === undefined)
	if (leeks.length <= MELEE_DUEL) return null
	const foes = new Set<number>()
	let nearest: MeleeBody | null = null
	let nearestGap = Number.POSITIVE_INFINITY
	for (const leek of leeks) {
		const mine = gap(leek, me)
		if (mine < nearestGap || (mine === nearestGap && nearest !== null && leek.id < nearest.id)) { nearest = leek; nearestGap = mine }
		if (prey && mine <= PREY_REACH && leek.life <= PREY_LIFE * leek.maxLife) { foes.add(leek.id); continue }
		let closer = 0
		for (const rival of leeks) {
			if (rival.id !== leek.id && gap(leek, rival) < mine && ++closer >= MELEE_RANKS) break
		}
		if (closer < MELEE_RANKS) foes.add(leek.id)
	}
	if (foes.size === 0 && nearest !== null) foes.add(nearest.id)
	for (const other of others) {
		if (other.summoner === undefined) continue
		if (other.summoner === null ? gap(other, me) <= MELEE_SUMMON_REACH : foes.has(other.summoner)) foes.add(other.id)
	}
	return foes
}
