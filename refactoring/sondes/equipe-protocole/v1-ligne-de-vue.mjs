// Vérification faisceau-15 / carte-danger-8 : plan du chef pour un allié, ligne de vue lue avec la case du CHEF ignorée (appelant) et
// non celle de l'allié. Ligne de vue = copie du moteur (tests/helpers/engine-sight.mjs, Map.verifyLoS + FieldClass.lineOfSight).
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
import { engineLineOfSight } from "/home/user/Leekwars-AIs/tests/helpers/engine-sight.mjs"

installGlobals()
const D = "/home/user/Leekwars-AIs/dist/"
const plans = await import(D + "Team/TeamPlans.js")
const profiles = await import(D + "Team/TeamProfiles.js")
const orders = await import(D + "Team/TeamOrders.js")
const support = await import(D + "Classes/Plannification/AllySupport.js")
const reserve = await import(D + "Team/AllyPlanReserve.js")
const channel = await import(D + "Team/TeamChannel.js")
const bulbTurn = await import(D + "Team/BulbTurn.js")
const kassbi = await import(D + "Main/Kassbi_Book.js")
const { LeekProfile } = await import(D + "Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import(D + "Classes/Plannification/BookObjective.js")
const keep = (lines) => lines.filter((t) => /^\[Team\] (plan|leader plan|bulb)|execution:|\[Book\] chosen/.test(t)).map((t) => t.slice(0, 130))
const reset = () => { orders.resetTeamOrders(); plans.resetTeamPlans(); profiles.resetTeamProfiles(); support.resetAllyTp(); reserve.resetAllyPlansReserve(); channel.resetTeamMessages() }

function world(allyMp, allyAt, turnNumber) {
	reset()
	const w = makeTurnWorld({ turnNumber, meName: "Kassbi" })   // chef (5,5), ennemi (10,5)
	const gun = { ...w.me.weapon, id: 77, name: "los_gun", needsLos: true }   // portée 1 à 6, AVEC ligne de vue
	const bulb = { id: 8, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: allyMp, maxMP: allyMp, tp: 10, maxTP: 10, strength: 0, agility: 0,
		wisdom: 0, science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: true, weapon: gun, weapons: [gun] }
	const c = w.cell(allyAt[0], allyAt[1]); c.entity = bulb; c.empty = false; bulb.cell = c
	globalThis.Fight.getAllies = () => [w.me, bulb]
	const byId = new Map([[w.me.id, w.me], [bulb.id, bulb], [w.enemy.id, w.enemy]])
	// FieldClass.lineOfSight : sans 3e argument la case de l'APPELANT (Fight.me) ne bloque pas ; un id seul : seule cette entité.
	const sight = engineLineOfSight((x, y) => w.cell(x, y) ?? null, () => globalThis.Fight.me.cell, (id) => byId.get(typeof id === "number" ? id : id.id)?.cell ?? null)
	const calls = { two: 0, three: 0 }
	globalThis.Field.lineOfSight = (from, to, ignored) => { if (ignored === undefined) calls.two++; else calls.three++; return sight(from, to, ignored) }
	const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	// Contrôle natif du jeu au tour du bulbe : portée ET ligne de vue vue par le bulbe (sa case de départ ne bloque jamais).
	Object.assign(bulb, {
		canUseWeapon(target) { const d = dist(this.cell, target.cell); return this.tp >= gun.cost && target.life > 0 && d >= gun.minRange && d <= gun.maxRange && sight(this.cell, target.cell, this.id) },
		useWeapon(target) { this.tp -= gun.cost; target.life -= 22; w.actions.push("shoot"); return 1 },
		moveToward: w.me.moveToward, moveAwayFrom: w.me.moveAwayFrom, setWeapon: w.me.setWeapon, canUseChip: () => false, chipCells: () => [], useChip: w.me.useChip, say() {},
		distance(other) { return dist(this.cell, other.cell) }
	})
	return { w, bulb, calls, sight }
}
const playBulb = (w, bulb) => { globalThis.Fight.me = bulb; const start = w.actions.length; const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS))); return { lines, actions: w.actions.slice(start) } }

for (const [label, mp] of [["bulbe à 0 PM en (4,5) : sa seule case de tir est sa case, le chef (5,5) est sur la ligne vers l'ennemi (10,5)", 0],
	["bulbe à 2 PM en (4,5) : (5,4) lui donne une ligne dégagée", 2]]) {
	console.log(`\n=== ${label}`)
	const { w, bulb, calls, sight } = world(mp, [4, 5], 3)
	console.log(`ligne (4,5)->(10,5) : vue par le chef (appelant, 2 arguments) ${(globalThis.Fight.me = w.me, sight(bulb.cell, w.enemy.cell))} ; vue par le bulbe ${sight(bulb.cell, w.enemy.cell, bulb.id)}`)
	globalThis.Fight.me = w.me
	withNetwork({ inbox: () => [] }, () => {
		const leader = captureLines(kassbi.turn)
		console.log("chef  :", keep(leader).join("\n        "))
		console.log(`        appels Field.lineOfSight pendant le tour du chef : ${calls.two} à 2 arguments, ${calls.three} avec entité ignorée`)
		const b = playBulb(w, bulb)
		console.log("bulbe :", keep(b.lines).join(" | "), `-> actions [${b.actions.join(",")}] case (${bulb.cell.x},${bulb.cell.y}) PT restants ${bulb.tp}/10`)
	})
	// Témoin : même état (après le tour du chef), le bulbe cherche lui-même à son tour, sans plan du chef.
	const again = world(mp, [4, 5], 5)
	withNetwork({ inbox: () => [] }, () => {
		const b = playBulb(again.w, again.bulb)
		console.log("témoin (aucun plan du chef, le bulbe cherche lui-même) :", keep(b.lines).join(" | "), `-> actions [${b.actions.join(",")}] PT restants ${again.bulb.tp}/10`)
	})
}
