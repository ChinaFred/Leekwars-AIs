// Monde de sonde du vérificateur « victoire » (lecture seule du dépôt). Équipement RÉEL : valeurs lues sur leekwars.com/api/chip/get-all et
// weapon/get-all (min = value1, max = value1 + value2), caractéristiques de Kassbi lues dans LWGarden/Data/fights/55085491/fight.json.
export const EFFECT = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const feature = (type, min, max, turns = 0, targets = 31, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const chip = (id, name, cost, cooldown, minRange, maxRange, needsLos, maxUses, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange, maxRange, needsLos, launchType: 7, maxUses, area: 1, features, ...extra })
export const KIT = {
	// Kassbi (niveau 50) : armes magnum, broadsword ; puces flame, flash, protein, motivation, spark (puny_bulb à part).
	magnum: () => ({ id: 45, name: "magnum", cost: 5, minRange: 1, maxRange: 8, needsLos: true, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 25, 40)] }),
	broadsword: () => ({ id: 108, name: "broadsword", cost: 5, minRange: 1, maxRange: 1, needsLos: true, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 39, 41)] }),
	flame: () => chip(5, "flame", 4, 0, 2, 7, true, 3, [feature(1, 29, 31)]),
	flash: () => chip(6, "flash", 3, 1, 1, 10, true, -1, [feature(1, 32, 35)], { launchType: 1, area: 3 }),
	spark: () => chip(18, "spark", 3, 0, 0, 10, false, 5, [feature(1, 8, 16)]),
	protein: () => chip(8, "protein", 3, 3, 0, 4, true, -1, [feature(38, 80, 100, 2, 30)]),
	motivation: () => chip(15, "motivation", 4, 6, 0, 5, true, -1, [feature(32, 2, 2, 3, 30)]),
	// Poireautecteur (niveau 6-7) : pistol ; puces shock, pebble, bandage.
	pistol: () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 7, needsLos: true, launchType: 7, maxUses: 4, area: 1, features: [feature(1, 15, 20)] }),
	shock: () => chip(1, "shock", 2, 0, 0, 6, true, 5, [feature(1, 7, 9)]),
	pebble: () => chip(19, "pebble", 2, 1, 0, 5, true, -1, [feature(1, 2, 34)]),
	bandage: () => chip(3, "bandage", 2, 1, 0, 6, true, -1, [feature(2, 10, 15, 0, 30)]),
	// Puces de soin plus fortes (niveaux supérieurs, réelles) pour la question (b).
	cure: () => chip(4, "cure", 4, 2, 0, 5, true, -1, [feature(2, 35, 43, 0, 30)]),
}
export const kassbiKit = () => ({ weapons: [KIT.magnum(), KIT.broadsword()], chips: [KIT.flame(), KIT.flash(), KIT.spark(), KIT.protein(), KIT.motivation()] })
export const poireautecteurKit = () => ({ weapons: [KIT.pistol()], chips: [KIT.shock(), KIT.pebble(), KIT.bandage()] })

/** M = modules d'un dist ; danger(cell) rend le danger de la case (part unique de l'ennemi 2). Grille ouverte 25 x 11. */
export function world(M, { me: at = [6, 5], tp = 10, mp = 5, life = 567, maxLife = 567, strength = 160, agility = 10, wisdom = 0, resistance = 10, level = 50,
	weapons = [], chips = [], held = 0, enemies = [[14, 5, 100]], danger = () => 0, enemyMp = 5, weights = undefined, turn = 5, effects = [], sight = () => true } = {}) {
	delete globalThis.System
	globalThis.Effect = EFFECT
	M.resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: sight }
	const me = { id: 1, name: "me", level, life, maxLife, mp, tp, strength, magic: 0, agility, wisdom, science: 0, resistance,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[held] ?? null, weapons, chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: 600, mp: enemyMp, tp: 10, weapon: { maxRange: 7 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = M.computeReachableCells(me, me.mp, turn)
	const threat = new M.ThreatMap(me.id, turn, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const d = danger(cell)
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: d, breakdown: d > 0 ? [{ enemyId: 2, name: "#2", damage: d }] : [] }]
	})),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, foes, cells, context: { reachable, threat }, profile: new M.LeekProfile(weights) }
}
export async function load(dir) {
	const P = await import(dir + "/Classes/Plannification/BookPlanner.js")
	const B = await import(dir + "/Classes/Plannification/BookBeam.js")
	const C = await import(dir + "/Classes/Plannification/BookCatalog.js")
	const R = await import(dir + "/Classes/Context/ReachableCells.js")
	const T = await import(dir + "/Classes/Context/ThreatMap.js")
	const L = await import(dir + "/Classes/LeekProfile.js")
	const G = await import(dir + "/Toolbox/Logger.js")
	const O = await import(dir + "/Classes/Plannification/BookObjective.js")
	const config = new G.LogConfig(); config.setAll(false); G.initLeekLogging(config)
	return { ...P, ...B, ...C, ...R, ...T, ...L, ...G, ...O }
}
export const describe = (run, node) => node.steps.map((s) => {
	const items = run.catalog.book.items
	const names = s.combo.items.map((i) => items[i].ref.name).join("+") || "-"
	return `[${s.shotCell.x},${s.shotCell.y}>${s.finalCell.x},${s.finalCell.y} ${names}${s.boosts.length ? " boost:" + s.boosts.map((b) => b.chip.name).join("+") : ""}` +
		`${s.supports.length ? " soin:" + s.supports.map((x) => x.chip.name).join("+") : ""}${s.summon ? " invoc" : ""} dmg ${s.outcome.damage.toFixed(1)}` +
		`${s.outcome.heal ? " heal " + s.outcome.heal.toFixed(1) : ""} exp ${s.outcome.exposed.toFixed(0)}${s.outcome.won ? " WON" : s.outcome.kills ? " kills(sans marge)" : ""}${s.lethal ? " LETHAL" : ""} s ${s.score.toFixed(1)}${s.fleePenalty ? ` flee-${s.fleePenalty.toFixed(0)}` : ""}]`
}).join(" ")
