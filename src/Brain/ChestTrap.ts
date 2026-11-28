// @version:5.8
// file version: 4
import { CHEST_REACH } from "../Classes/Context/ChestDanger.js"
import { track } from "../Classes/Context/StagnationTracker.js"
import { aliveChests, aliveEnemies } from "../Classes/Context/Targets.js"
import { reportError } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/** Une façon de frapper le coffre depuis ma case : arme (équipée ou non) ou puce à dégâts. */
type ChestShot =
	| { readonly kind: "weapon"; readonly weapon: Weapon; readonly swap: boolean }
	| { readonly kind: "chip"; readonly chip: Chip }

function dealsDamage(item: Weapon | Chip): boolean {
	return item.features.some((feature) => feature.type === Effect.DAMAGE)
}

/** Tir le moins cher en PT possible maintenant sur le coffre (arme équipée, puces à dégâts, autres armes à +1 PT) ; null sinon. */
function cheapestShot(me: Me, chest: Entity): ChestShot | null {
	let best: ChestShot | null = null
	let bestCost = Number.POSITIVE_INFINITY
	const consider = (shot: ChestShot, cost: number): void => {
		if (cost < bestCost) {
			best = shot
			bestCost = cost
		}
	}
	if (me.weapon !== null && dealsDamage(me.weapon) && me.canUseWeapon(chest)) {
		consider({ kind: "weapon", weapon: me.weapon, swap: false }, me.weapon.cost)
	}
	for (const chip of me.chips ?? []) {
		if (dealsDamage(chip) && me.tp >= chip.cost && me.canUseChip(chip, chest)) {
			consider({ kind: "chip", chip }, chip.cost)
		}
	}
	for (const weapon of me.weapons ?? []) {
		if (weapon !== me.weapon && dealsDamage(weapon) && me.tp >= weapon.cost + 1 && me.canUseWeapon(chest, weapon)) {
			consider({ kind: "weapon", weapon, swap: true }, weapon.cost + 1)
		}
	}
	return best
}

/** Le coffre que l'ennemi atteindrait avant moi et que je peux frapper d'ici (le plus proche de moi) ; null sinon. */
function contestedChest(me: Me): Entity | null {
	const enemies = aliveEnemies()
	if (enemies.length === 0) {
		return null
	}
	let best: Entity | null = null
	let bestDistance = Number.POSITIVE_INFINITY
	for (const chest of aliveChests()) {
		const mine = me.distance(chest)
		const theirs = Math.min(...enemies.map((enemy) => enemy.distance(chest)))
		if (theirs < mine && mine < bestDistance && chest.life >= chest.maxLife && cheapestShot(me, chest) !== null) {
			best = chest
			bestDistance = mine
		}
	}
	return best
}

/** Portée de tir connue de l'ennemi (armes et puces à dégâts) ; 0 si rien de connu. */
function enemyShotRange(enemy: Entity): number {
	let range = 0
	for (const item of [...(enemy.weapons ?? []), ...(enemy.chips ?? [])]) {
		if (dealsDamage(item)) range = Math.max(range, item.maxRange)
	}
	return range
}

/**
 * Coffre intact près de moi (≤ `CHEST_REACH`), pas plus loin de moi que de l'ennemi, que cet ennemi peut frapper ce tour
 * (distance ≤ ses PM + sa portée) : il le réveillerait et je deviendrais la cible. Le plus proche de moi ; null sinon.
 */
function chestEnemyCouldWake(me: Me): Entity | null {
	const enemies = aliveEnemies()
	let best: Entity | null = null
	let bestDistance = Number.POSITIVE_INFINITY
	for (const chest of aliveChests()) {
		const mine = me.distance(chest)
		if (mine > CHEST_REACH || mine >= bestDistance || chest.life < chest.maxLife) continue
		const threatened = enemies.some((enemy) => enemy.distance(chest) >= mine && enemy.distance(chest) <= enemy.mp + enemyShotRange(enemy))
		if (threatened) {
			best = chest
			bestDistance = mine
		}
	}
	return best
}

function fire(me: Me, chest: Entity, shot: ChestShot): boolean {
	if (shot.kind === "chip") {
		return track(me, shot.chip, chest, () => me.useChip(shot.chip, chest)) > 0
	}
	if (shot.swap && !track(me, "equip", null, () => me.setWeapon(shot.weapon))) {
		return false
	}
	return track(me, shot.weapon, chest, () => me.useWeapon(chest)) > 0
}

/**
 * Piège du coffre : si je peux frapper un coffre INTACT d'ici (n'importe quelle arme ou puce à dégâts) alors qu'un ennemi
 * en est plus proche que moi, je tire UNE fois, avec le tir le moins cher en PT : une blessure suffit à le réveiller,
 * il frappe alors l'ennemi à son tour. Les PT restants servent au plan normal (tirs sur l'ennemi), qui lit le danger du coffre.
 * Renvoie `true` si le tir a abouti.
 */
export function springChestTrap(me: Me): boolean {
	try {
		if (me.life <= 0) {
			return false
		}
		const chest = contestedChest(me)
		if (chest === null) {
			const risky = chestEnemyCouldWake(me)
			if (risky !== null && me.mp > 0) {
				const steps = Math.min(me.mp, CHEST_REACH + 1 - me.distance(risky))
				const moved = steps > 0 ? me.moveAwayFrom(risky, steps) : 0
				log(() => `[ChestTrap] ${risky.name} (#${risky.id}) near me and in reach of an enemy shot: moved away ${moved} cell(s)`, LOG_CONTEXT.PLANNING)
			}
			return false
		}
		const shot = cheapestShot(me, chest)
		if (shot === null || !fire(me, chest, shot)) {
			return false
		}
		log(() => `[ChestTrap] ${chest.name} (#${chest.id}) at distance ${me.distance(chest)}, an enemy is nearer: one shot, chest HP ${chest.life}/${chest.maxLife}, ${me.tp} TP left for the normal plan`, LOG_CONTEXT.PLANNING)
		return true
	} catch (error) {
		reportError("src/Brain/ChestTrap.ts", "springChestTrap", error)
		return false
	}
}
