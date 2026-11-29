// Fuite du coffre : (A) règle active (moveAwayFrom réel) ; (B) règle neutralisée par l'API simulée (moveAwayFrom ne bouge pas) : le livre décide seul,
// avec le danger forfaitaire du coffre déjà dans la carte. Monde : tests/helpers/turn-world.mjs (aide du dépôt), PM 3 ou 5.
import { captureLines, installGlobals, makeTurnWorld } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
installGlobals()
const { turn } = await import("/home/user/Leekwars-AIs/dist/Main/Kassbi_Book.js")
class FakeChest {}
globalThis.Chest = FakeChest
const d = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
function play({ chestAt, flee, turnNumber, mp = 3, enemyAt = [10, 5] }) {
	const w = makeTurnWorld({ turnNumber, enemyAt })
	w.me.mp = mp
	w.enemy.weapons = [w.enemy.weapon]
	w.enemy.distance = function (o) { return d(this.cell, o.cell) }
	if (chestAt) {
		const chest = Object.assign(Object.create(FakeChest.prototype), { id: 20, name: "chest", life: 500, maxLife: 500, mp: 0, tp: 0, weapons: [], chips: [], effects: [], launchedEffects: [],
			strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0, magic: 0, weapon: null, level: 1 })
		const c = w.cell(chestAt[0], chestAt[1]); c.entity = chest; c.empty = false; chest.cell = c
		chest.distance = function (o) { return d(this.cell, o.cell) }
		const base = Fight.getAliveEnemies
		Fight.getAliveEnemies = () => [...base(), chest]
	}
	w.me.moveAwayFrom = function (target, steps = this.mp) {
		if (!flee) { w.actions.push("flee:0(neutralisée)"); return 0 }
		const dir = this.cell.y <= target.cell.y ? -1 : 1
		let moved = 0
		while (moved < steps && this.mp > 0) {
			const next = w.cell(this.cell.x, this.cell.y + dir)
			if (!next || next.entity) break
			this.cell.entity = null; this.cell.empty = true; next.entity = this; next.empty = false; this.cell = next; this.mp--; moved++
		}
		w.actions.push(`flee:${moved}`)
		return moved
	}
	const lines = captureLines(turn)
	return { w, lines }
}
play({ turnNumber: 1 })
let t = 2
for (const [label, chestAt, mp] of [["coffre à 3 cases, 3 PM (toute la zone reste à portée du coffre)", [5, 8], 3], ["coffre à 5 cases, 5 PM (sortie de la zone possible)", [5, 10], 5]]) {
	for (const flee of [true, false]) {
		const { w, lines } = play({ chestAt, flee, turnNumber: t++, mp })
		console.log(`\n--- ${label} ; règle de fuite ${flee ? "ACTIVE" : "NEUTRALISÉE"}`)
		for (const l of lines) for (const s of l.split("\n")) if (/^\[(ChestTrap|Threat)\]|\[Book\] planning|\[Book\] chosen|\[Reserve\] start|\[History\]|fallback:/.test(s.trim())) console.log("  ", s.trim().slice(0, 230))
		console.log("   actions:", w.actions.join(", "), "| case finale", w.me.cell.x, w.me.cell.y, "distance au coffre", d(w.me.cell, w.cell(chestAt[0], chestAt[1])), "| PM restants", w.me.mp, "PT restants", w.me.tp)
	}
}
