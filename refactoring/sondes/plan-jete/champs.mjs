// Vérification : quels plans « sans bouger » la condition de BookPlanner.ts:378 jette-t-elle ?
// Un cas par champ de TurnStep : rien, soin d'allié, boost d'allié, soin sur soi, bouclier sur soi, boost sur soi, invocation.
const R = "/home/user/Leekwars-AIs"
const { captureLines, installGlobals, makeTurnWorld } = await import(`${R}/tests/helpers/turn-world.mjs`)
installGlobals()
const orders = await import(`${R}/dist/Team/TeamOrders.js`)
const plans = await import(`${R}/dist/Team/TeamPlans.js`)
const support = await import(`${R}/dist/Classes/Plannification/AllySupport.js`)
const kassbi = await import(`${R}/dist/Main/Kassbi_Book.js`)
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const chipOf = (id, name, cost, cooldown, maxRange, type, min, max, turns = 0, extra = {}) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange, needsLos: false, launchType: 7, maxUses: -1, area: 1,
	features: [{ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 }], ...extra
})
const helmet = () => chipOf(21, "helmet", 3, 3, 4, 3, 15, 15, 2)
const pebble = () => chipOf(19, "pebble", 2, 1, 5, 1, 2, 34)
const bandage = () => chipOf(3, "bandage", 2, 1, 6, 2, 23, 28)
const protein = () => chipOf(8, "protein", 3, 3, 4, 38, 80, 100, 2)
const PUNY_STATS = { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 11: [0, 100], 12: [0, 100], 13: [0, 0] }
const bulbChip = () => ({
	id: 73, name: "puny_bulb", cost: 6, cooldown: 4, currentCooldown: 0, minRange: 1, maxRange: 3, needsLos: true, launchType: 7, maxUses: -1, area: 1,
	features: [{ type: 14, minValue: 1, maxValue: 1, turns: 0, targets: 31, modifiers: 0 }], bulbChips: [helmet(), pebble(), bandage(), protein()], bulbStats: PUNY_STATS
})
const leek = (id, name, life, maxLife = 300) => ({ id, name, life, maxLife, strength: 100, agility: 0, tp: 10, maxTP: 10, mp: 3, maxMP: 3, summoned: false,
	weapons: [{ id: 45, name: "magnum", cost: 5, minRange: 1, maxRange: 8, needsLos: true, maxUses: 2, features: [{ type: 1, minValue: 25, maxValue: 40 }] }],
	chips: [], effects: [], launchedEffects: [] })

function run(label, { chips = [], ally = null, myLife = 300, mp = 0, enemyAt = [25, 5], turnNumber = 4 }) {
	orders.resetTeamOrders(); plans.resetTeamPlans?.(); support.resetAllyTp?.()
	const world = makeTurnWorld({ turnNumber, meName: "Kassbi", ally, allyAt: [5, 7], enemyAt })
	const me = world.me
	me.level = 49; me.mp = mp; me.life = myLife; me.chips = chips
	me.canUseChip = (c, t) => c.currentCooldown === 0 && c.cost <= me.tp && distance(me.cell, t.cell) >= c.minRange && distance(me.cell, t.cell) <= c.maxRange
	me.canUseChipOnCell = (c, cell) => { const d = distance(me.cell, cell); return d >= c.minRange && d <= c.maxRange }
	me.chipCells = (c, t) => { const out = []; for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) { const cell = world.cell(x, y); if (distance(cell, t.cell) <= c.maxRange) out.push(cell) } return out }
	me.useChip = (c, t) => { world.actions.push(`${c.name}>#${t.id}`); me.tp -= c.cost; c.currentCooldown = c.cooldown; return 1 }
	me.summon = (c, cell, cb) => { if (typeof cb !== "function") return -1; world.actions.push(`summon@${cell.x},${cell.y}`); me.tp -= c.cost; return 1 }
	const lines = captureLines(kassbi.turn)
	const beam = lines.find((l) => l.trim().startsWith("[Book] beam")) ?? "(pas de faisceau)"
	const nothing = lines.some((l) => l.includes("best sequence does nothing"))
	const chosen = lines.find((l) => l.trim().startsWith("[Book] chosen"))
	const err = lines.filter((l) => /ERROR|Error/.test(l))
	console.log(`\n== ${label}`)
	console.log("  1er faisceau :", beam.trim().slice(0, 200))
	console.log("  verdict      :", nothing ? "JETÉ (does nothing -> repli)" : chosen ? "plan exécuté : " + chosen.trim().slice(0, 160) : "autre")
	console.log("  actions      :", world.actions.join(", ") || "(aucune)", "| PT restants", me.tp)
	for (const l of lines) if (/\[Reserve\] (no attack|start)|SkipShootOrChip/.test(l)) console.log("  repli        :", l.trim().slice(0, 170))
	if (err.length) console.log("  erreurs      :", err.slice(0, 3).join(" | ").slice(0, 300))
}

const CASES = [
	() => run("A  rien à faire (0 PM, aucun tir, aucune puce)", {}),
	() => run("B  soin d'allié seul, sans bouger (allié 100/300 à 2 cases)", { chips: [bandage()], ally: leek(4, "Sub", 100) }),
	() => run("C  boost d'allié seul, sans bouger (protéine sur allié en pleine vie)", { chips: [protein()], ally: leek(4, "Sub", 300) }),
	() => run("D  soin sur moi seul, sans bouger (moi 100/300)", { chips: [bandage()], myLife: 100 }),
	() => run("E  bouclier sur moi seul, sans bouger (ennemi à portée de me toucher : 8 cases, 0 PM, pas d'arme à portée)", { chips: [helmet()], enemyAt: [13, 5] }),
	() => run("E' bouclier sur moi seul, ennemi hors de portée", { chips: [helmet()] }),
	() => run("F  boost de force sur moi seul, sans bouger", { chips: [protein()] }),
	() => run("G  invocation seule, sans bouger (ennemi à 12 cases)", { chips: [bulbChip()], enemyAt: [17, 5], turnNumber: 2 }),
	() => run("H  marche seule (3 PM, ennemi hors de portée)", { mp: 3 })
]
CASES[Number(process.argv[2])]()
