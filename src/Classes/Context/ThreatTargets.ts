// @version:5.8
// file version: 6
import { isSummon, isTurret } from "./Targets.js"

/**
 * Ennemis qui me visent (idée de l'éleveur du 17 décembre 2026, guerre nulle de la veille à 23h15 : GrosPoivreau 54 tours sur 64 sans dégât,
 * souvent immobile à 21 cases, la carte additionnant le danger de 10 ennemis comme s'ils le visaient tous). En combat d'équipe, en guerre et en
 * combat d'éleveur (situations `equipe` et `eleveur`, `playsTeamRules`, lue par `TurnObservation`), la carte de danger ne compte un ennemi que si je suis parmi ses `AIMED_RANK` cibles les plus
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
 *
 * Le plus fragile (décision de l'éleveur du 20 décembre 2026) : beaucoup d'IA tirent sur le poireau qui a le moins de vie, pas sur le plus
 * proche. Si, parmi les poireaux de mon camp que l'ennemi peut toucher au prochain tour (`strikeReach` : ses PM et sa plus longue portée), c'est
 * moi qui ai le moins de vie, il me vise sur toute case de sa portée : la limite devient sa portée si elle est plus grande. Combats d'équipe et
 * de guerre du 17 au 20 décembre : la règle des deux plus proches comptait le tueur dans 54 de nos 67 morts, avec le plus fragile dans 64.
 */
export function aimLimits(me: Entity, enemies: readonly Entity[], camp: readonly Entity[], rank = AIMED_RANK): Map<number, AimLimit> | null {
	const targets: Array<{ readonly x: number; readonly y: number }> = []
	for (const ally of camp) {
		if (ally.id === me.id || !(ally.life > 0) || (isSummon(ally) && !isTurret(ally))) continue
		const cell = ally.cell
		if (cell !== null && cell !== undefined) targets.push({ x: cell.x, y: cell.y })
	}
	if (targets.length < rank) return null
	// Poireaux de mon camp plus fragiles que moi (moins de vie), pour la règle du plus fragile : tourelle et invocations n'en sont pas.
	const frailer: Array<{ readonly x: number; readonly y: number }> = []
	for (const ally of camp) {
		if (ally.id === me.id || !(ally.life > 0) || isSummon(ally) || isTurret(ally) || ally.life >= me.life) continue
		const cell = ally.cell
		if (cell !== null && cell !== undefined) frailer.push({ x: cell.x, y: cell.y })
	}
	const limits = new Map<number, AimLimit>()
	for (const enemy of enemies) {
		const cell = enemy.cell
		if (cell === null || cell === undefined) continue
		const ex = cell.x
		const ey = cell.y
		const distances = targets.map((target) => Math.abs(target.x - ex) + Math.abs(target.y - ey)).sort((a, b) => a - b)
		let limit = distances[rank - 1]!
		const reach = strikeReach(enemy)
		if (reach > limit && !frailer.some((ally) => Math.abs(ally.x - ex) + Math.abs(ally.y - ey) <= reach)) limit = reach
		limits.set(enemy.id, { x: ex, y: ey, limit })
	}
	return limits
}

/**
 * La règle « qui me vise », case par case, en BATTLE ROYALE (chacun pour soi : mon camp, c'est moi seul). Les cibles d'un ennemi sont alors
 * tous les autres poireaux vivants, moi compris : sur une case, il me vise si elle est au plus à la distance de sa `rank`e cible la plus
 * proche parmi les autres poireaux (lui, son invocateur et moi exclus), le même rang qu'en équipe (`AIMED_RANK`). Le plus fragile à sa portée
 * ne compte pas ici, à la différence de `aimLimits`. Un ennemi qui a moins de `rank` autres cibles n'a pas d'entrée : il me vise partout,
 * comme en duel.
 *
 * Mesure de la manche Battle royale du tournoi d'IA du 26 décembre 2026 (123 combats à 10 poireaux identiques, 15 000 coups) : la victime d'un
 * coup est l'un des 2 poireaux les plus proches du tireur au début de son tour 85 fois sur 100 (75 avec 10 vivants), et le poireau le moins en
 * vie à 15 cases du tireur une fois sur deux seulement. Un poireau qu'aucun adversaire n'a parmi ses 2 plus proches reçoit dix fois moins de
 * dégâts que celui que deux adversaires ont parmi les leurs. Avec la clause du plus fragile, un seul coup reçu avant mon premier tour faisait de
 * moi la cible de tous les ennemis sur toutes les cases. Sans la règle, la carte comptait les 9 adversaires sur chaque case (27 puces et 8 PM
 * chacun) : elle atteignait son plafond d'opérations 96 fois sur 100 tant qu'il restait 8 poireaux ou plus, ne lisait que 12 % des cases, et
 * une fois sur deux aucune ; le livre voyait le même danger partout, ou ne jouait pas du tout (plan B).
 */
export function meleeAimLimits(enemies: readonly Entity[], rank = AIMED_RANK): Map<number, AimLimit> {
	const leeks: Array<{ readonly id: number; readonly x: number; readonly y: number }> = []
	for (const enemy of enemies) {
		if (!(enemy.life > 0) || isSummon(enemy) || isTurret(enemy)) continue
		const cell = enemy.cell
		if (cell !== null && cell !== undefined) leeks.push({ id: enemy.id, x: cell.x, y: cell.y })
	}
	const limits = new Map<number, AimLimit>()
	for (const enemy of enemies) {
		const cell = enemy.cell
		if (cell === null || cell === undefined) continue
		const ex = cell.x
		const ey = cell.y
		// Une invocation ne tire pas sur son invocateur.
		const ownerId = isSummon(enemy) ? enemy.summoner?.id ?? -1 : -1
		const distances: number[] = []
		for (const leek of leeks) {
			if (leek.id !== enemy.id && leek.id !== ownerId) distances.push(Math.abs(leek.x - ex) + Math.abs(leek.y - ey))
		}
		if (distances.length < rank) continue
		distances.sort((a, b) => a - b)
		limits.set(enemy.id, { x: ex, y: ey, limit: distances[rank - 1]! })
	}
	return limits
}

/** Effets qui ôtent de la vie (`Effect.java` : `EFFECT_DAMAGE`, `EFFECT_POISON`) : les puces qui en portent comptent dans la portée de frappe. */
const STRIKE_EFFECTS: readonly number[] = [1, 13]

/**
 * Distance (Manhattan) à laquelle un ennemi peut me frapper au prochain tour : ses PM plus la plus longue portée de ses armes et de ses puces qui
 * ôtent de la vie. Ni ligne de vue, ni saut, ni recharge : une borne simple. Sans arme ni puce lisible : 0, la règle du plus fragile ne joue pas.
 */
export function strikeReach(enemy: Entity): number {
	let range = 0
	for (const weapon of enemy.weapons ?? []) if (weapon.maxRange > range) range = weapon.maxRange
	for (const chip of enemy.chips ?? []) {
		if (chip.maxRange <= range) continue
		if ((chip.features ?? []).some((feature) => STRIKE_EFFECTS.includes(feature.type))) range = chip.maxRange
	}
	return range > 0 ? Math.max(0, enemy.mp) + range : 0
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

/**
 * Ennemis comptés en proportion des cœurs (demande de l'éleveur du 19 décembre 2026). Un cœur donne un million d'opérations par tour, et
 * la carte de danger coûte de 100 000 à 250 000 opérations par ennemi compté (combats des 18 et 19 décembre). En combat d'éleveur,
 * Poireaujectile (1 cœur) y laissait 22 % de son budget, sa carte était tronquée et son livre coupé avant le deuxième niveau. La carte compte
 * donc au plus `ENEMIES_PER_CORE` ennemi par cœur, au moins un : elle reste vers un dixième du budget. À 6 cœurs et plus, un combat
 * d'éleveur (4 ennemis) n'est pas touché.
 */
export const ENEMIES_PER_CORE = 1

/** Opérations par tour que donne un cœur. */
export const OPERATIONS_PER_CORE = 1_000_000

/** Nombre d'ennemis que la carte peut compter avec `maxOperations` opérations par tour (un cœur : un million) ; budget inconnu : sans borne. */
export function enemiesForBudget(maxOperations: number): number {
	if (!Number.isFinite(maxOperations) || maxOperations <= 0) return Number.POSITIVE_INFINITY
	return Math.max(1, Math.floor((maxOperations / OPERATIONS_PER_CORE) * ENEMIES_PER_CORE))
}

/**
 * Les `cap` ennemis de `enemies` que la carte compte : les poireaux et tourelles avant les invocations, puis les plus proches de moi (distance
 * de Manhattan ; sans case : en dernier). L'ordre de `enemies` est gardé. Les autres restent observés mais ne pèsent pas dans le danger.
 */
export function nearestCounted(me: Entity, enemies: readonly Entity[], cap: number): Entity[] {
	if (enemies.length <= cap) return [...enemies]
	const mine = me.cell
	const rank = (enemy: Entity): number => {
		const cell = enemy.cell
		const far = mine === null || mine === undefined || cell === null || cell === undefined ? 10_000
			: Math.abs(mine.x - cell.x) + Math.abs(mine.y - cell.y)
		return (isSummon(enemy) && !isTurret(enemy) ? 100_000 : 0) + far
	}
	const kept = new Set(enemies.map((enemy, i) => ({ enemy, i, r: rank(enemy) })).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, cap).map((e) => e.enemy))
	return enemies.filter((enemy) => kept.has(enemy))
}
