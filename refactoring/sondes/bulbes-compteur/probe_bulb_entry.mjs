// Sonde (lecture seule, dist/ actuel) : tour d'un bulbe (playBulbTurn) quand System.operations ne part PAS de zéro (report des
// opérations hôte de l'invocateur, règle du moteur). On fait varier le compteur d'entrée ; l'horloge avance de STEP ops par lecture.
const R = "/home/user/Leekwars-AIs"
const { captureLines, installGlobals, makeTurnWorld } = await import(`${R}/tests/helpers/turn-world.mjs`)
installGlobals()
const { LeekProfile } = await import(`${R}/dist/Classes/LeekProfile.js`)
const { BULB_WEIGHTS } = await import(`${R}/dist/Classes/Plannification/BookObjective.js`)
const support = await import(`${R}/dist/Classes/Plannification/AllySupport.js`)
const orders = await import(`${R}/dist/Team/TeamOrders.js`)
const plans = await import(`${R}/dist/Team/TeamPlans.js`)
const bulbTurn = await import(`${R}/dist/Team/BulbTurn.js`)
const { searchGlobalCap } = await import(`${R}/dist/Classes/Plannification/ExecutionBudget.js`)
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const chipOf = (id, name, cost, cooldown, maxRange, type, min, max, turns = 0) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange, needsLos: false, launchType: 7, maxUses: -1, area: 1,
	features: [{ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 }]
})
const magnum = { id: 45, name: "magnum", cost: 5, minRange: 1, maxRange: 8, needsLos: true, maxUses: 2, features: [{ type: 1, minValue: 25, maxValue: 40 }] }
const MAX = 3_000_000
function run(entry, step) {
	orders.resetTeamOrders(); plans.resetTeamPlans(); support.resetAllyTp()
	const leader = { id: 0, name: "Kassbi", life: 300, maxLife: 564, strength: 160, agility: 10, tp: 10, maxTP: 10, mp: 5, maxMP: 5, summoned: false,
		weapons: [magnum], weapon: magnum, chips: [], effects: [], launchedEffects: [] }
	const world = makeTurnWorld({ turnNumber: 5, meName: "puny_bulb", ally: leader, allyAt: [5, 7], enemyAt: [11, 5] })
	const me = world.me
	Object.assign(me, { summoned: true, id: 9, level: 48, life: 90, maxLife: 90, tp: 4, mp: 3, strength: 16, wisdom: 16, science: 16, agility: 16, weapon: null, weapons: [] })
	const pebble = chipOf(19, "pebble", 2, 1, 5, 1, 2, 34), bandage = chipOf(3, "bandage", 2, 1, 6, 2, 23, 28), protein = chipOf(8, "protein", 3, 3, 4, 38, 80, 100, 2)
	me.chips = [pebble, bandage, protein]
	me.canUseWeapon = () => false
	me.canUseChip = (c, t) => c.currentCooldown === 0 && c.cost <= me.tp && distance(me.cell, t.cell) <= c.maxRange
	me.chipCells = (c, t) => { const out = []; for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) { const cell = world.cell(x, y); if (distance(cell, t.cell) <= c.maxRange) out.push(cell) } return out }
	me.useChip = (c, t) => { world.actions.push(`${c.name}>#${t.id}`); me.tp -= c.cost; c.currentCooldown = c.cooldown; return 1 }
	let now = entry, reads = 0
	globalThis.System = { maxOperations: MAX, get operations() { reads++; now += step; return now } }
	let lines
	try { lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS))) } finally { delete globalThis.System }
	console.log(`\n== entrée ${entry} (${(entry / MAX * 100).toFixed(0)} % de ${MAX}), ${step} ops par lecture ; fin ${now} (${(now / MAX * 100).toFixed(1)} %), lectures ${reads}, plafond global ${searchGlobalCap()}`)
	for (const line of lines) if (/SEARCH CUT|\[Team\] bulb|\[Book\] (chosen|planning|best|profile)|\[Reserve\] (start|no attack|plan before|cached|progress)|\[Tactical\] execution/.test(line)) console.log("  " + line.replace(/\s+/g, " ").slice(0, 250))
	console.log("  actions du bulbe :", world.actions.join(", ") || "(aucune)", "| PT restants", me.tp, "| PM restants", me.mp)
}
for (const entry of [0, 1_000_000, 1_700_000, 1_810_000, 2_700_000, 2_860_000]) run(entry, 300)
