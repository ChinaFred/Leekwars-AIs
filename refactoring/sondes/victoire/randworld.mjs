import { world, kassbiKit, poireautecteurKit } from "./world.mjs"
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, n, cost, cooldown, features, extra = {}) => ({ id, name: n, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const bulbKit = () => [chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })]
const puny = () => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], { minRange: 1, maxRange: 3, needsLos: true, bulbChips: bulbKit(), bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] } })
export function spec(seed) {
	const r = rng(seed)
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const pick = (list) => list[Math.floor(r() * list.length)]
	const who = pick(["kassbi", "kassbi", "kassbi+bulb", "poireautecteur", "poireautecteur-healer"])
	const enemyCount = pick([1, 1, 1, 2])
	const me = [int(2, 8), int(2, 8)]
	const enemies = []
	for (let i = 0; i < enemyCount; i++) enemies.push([int(9, 20), int(0, 10), pick([5, 13, 25, 40, 60, 90, 150, 300, 600])])
	return { who, me, enemies, lifeRatio: pick([1, 1, 0.8, 0.55, 0.3, 0.15]), sight: r() < 0.75, heal: pick([0, 0, 0, 28.1, 31.5, 111]), scale: pick([0, 0, 8, 15, 30, 60]), radius: int(6, 11),
		cooldowns: [r() < 0.3, r() < 0.3, r() < 0.3, r() < 0.3], tp: pick([10, 10, 10, 9, 7, 6]), stance: pick(["aggressive", "defensive", "unknown"]), approaching: r() < 0.6, depth: pick([1, 2, 3, 3, 3]) }
}
export function make(M, s) {
	const kassbi = s.who.startsWith("kassbi")
	const kit = kassbi ? kassbiKit() : poireautecteurKit()
	if (s.who === "kassbi+bulb") kit.chips.push(puny())
	const maxLife = kassbi ? 567 : 218
	const danger = (cell) => s.enemies.reduce((sum, [x, y]) => { const d = Math.abs(cell.x - x) + Math.abs(cell.y - y); return sum + (d <= s.radius ? s.scale * (s.radius + 1 - d) : 0) }, 0)
	const weights = s.who === "poireautecteur-healer" ? { attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 } : undefined
	const w = world(M, { ...kit, me: s.me, tp: s.tp, mp: kassbi ? 5 : 4, life: Math.max(1, Math.round(maxLife * s.lifeRatio)), maxLife, strength: kassbi ? 160 : 0, agility: kassbi ? 10 : 0,
		wisdom: kassbi ? 0 : 70, resistance: kassbi ? 10 : 0, level: kassbi ? 50 : 7, enemies: s.enemies.map(([x, y, hp]) => [x, y, hp, { maxLife: Math.max(hp, 600) }]), danger, sight: () => s.sight, weights })
	// le danger par ennemi : world.mjs n'attribue qu'à l'ennemi 2 ; suffisant ici (un mort retire la part du 2 seulement).
	kit.chips.forEach((c, i) => { if (s.cooldowns[i % 4] && c.cooldown > 0) c.currentCooldown = 1 })
	if (s.who === "kassbi+bulb") w.me.summon = () => 1
	const options = { deepen: true, depth: s.depth, stanceOf: () => s.stance, approaching: () => s.approaching, retreating: () => false, ...(s.heal > 0 ? { healOf: () => s.heal } : {}),
		...(s.who === "kassbi+bulb" ? { bulbProfile: new M.LeekProfile(M.BULB_WEIGHTS) } : {}) }
	return [w, options]
}
