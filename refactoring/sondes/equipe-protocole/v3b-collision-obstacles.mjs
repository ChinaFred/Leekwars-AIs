// Suite de v3 : mêmes mesures sur des cartes à obstacles aléatoires (graine fixe), ligne de vue du moteur, arme à ligne de vue (portée 1 à 5),
// deux bulbes à 3 PM posés au hasard à 1-3 cases du chef (portée de la puce d'invocation puny_bulb : 1 à 3).
import { captureLines, installGlobals, makeTurnWorld, withNetwork } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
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
const reset = () => { orders.resetTeamOrders(); plans.resetTeamPlans(); profiles.resetTeamProfiles(); support.resetAllyTp(); reserve.resetAllyPlansReserve(); channel.resetTeamMessages() }
let seed = 12345
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
const pick = (n) => Math.floor(rnd() * n)
const density = Number(process.argv[2] ?? 0.2), trials = Number(process.argv[3] ?? 300)
let cases = 0, same = 0, lost = 0, bothAct = 0, turn = 2
const examples = []
for (let t = 0; t < trials; t++) {
	reset(); turn += 2
	const ex = 9 + pick(5), ey = 3 + pick(5)
	const w = makeTurnWorld({ turnNumber: turn, meName: "Kassbi", enemyAt: [ex, ey] })
	const free = (x, y) => { const c = w.cell(x, y); return c && c.entity === null && !c.obstacle }
	for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) if (free(x, y) && rnd() < density) { const c = w.cell(x, y); c.obstacle = true; c.empty = false }
	const gun = { ...w.me.weapon, id: 77, name: "los_gun", needsLos: true, maxRange: 5 }
	const mk = (id) => ({ id, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, maxMP: 3, tp: 10, maxTP: 10, strength: 0, agility: 0, wisdom: 0, science: 0,
		magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: true, weapon: gun, weapons: [gun] })
	const a = mk(8), b = mk(9)
	const near = []
	for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const d = Math.abs(dx) + Math.abs(dy); if (d >= 1 && d <= 3 && free(5 + dx, 5 + dy)) near.push([5 + dx, 5 + dy]) }
	if (near.length < 2) continue
	const put = (e, [x, y]) => { const c = w.cell(x, y); c.entity = e; c.empty = false; e.cell = c }
	const i = pick(near.length); put(a, near[i]); near.splice(i, 1); put(b, near[pick(near.length)])
	globalThis.Fight.getAllies = () => [w.me, a, b]
	const byId = new Map([[w.me.id, w.me], [a.id, a], [b.id, b], [w.enemy.id, w.enemy]])
	const sight = engineLineOfSight((x, y) => w.cell(x, y) ?? null, () => globalThis.Fight.me.cell, (id) => byId.get(typeof id === "number" ? id : id.id)?.cell ?? null)
	globalThis.Field.lineOfSight = sight
	const dist = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
	const inbox = []
	withNetwork({ inbox: () => inbox, onSend: (type, params) => { inbox.push({ author: { id: w.me.id }, type, params }) } }, () => {
		captureLines(kassbi.turn)
		const sent = inbox.map((m) => plans.decodePlan(m.params)).filter((p) => p !== null)
		const sa = sent.find((p) => p.ally === a.id), sb = sent.find((p) => p.ally === b.id)
		if (!sa || !sb) return
		cases++
		if (sa.tpUsed > 0 && sb.tpUsed > 0) bothAct++
		const clash = sa.shot.join() === sb.shot.join() || sa.destination.join() === sb.destination.join() || sa.shot.join() === sb.destination.join() || sb.shot.join() === sa.destination.join()
		if (!clash) return
		same++
		const play = (bulb) => {
			Object.assign(bulb, {
				canUseWeapon(target) { const d = dist(this.cell, target.cell); return this.tp >= gun.cost && target.life > 0 && d >= 1 && d <= 5 && sight(this.cell, target.cell, this.id) },
				useWeapon(target) { this.tp -= gun.cost; target.life -= 22; w.actions.push("shoot"); return 1 },
				moveToward: w.me.moveToward, moveAwayFrom: w.me.moveAwayFrom, setWeapon: w.me.setWeapon, canUseChip: () => false, chipCells: () => [], useChip: w.me.useChip, say() {},
				distance(other) { return dist(this.cell, other.cell) } })
			globalThis.Fight.me = bulb
			const start = w.actions.length
			let lines = []
			try { lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS))) } catch (e) { lines = ["EXC " + e.message] }
			return { actions: w.actions.slice(start), lines: lines.filter((x) => x.includes("execution:")) }
		}
		const first = play(b), second = play(a)
		const wasted = second.lines.some((x) => /blocked|not reached/.test(x))
		if (wasted) lost++
		if (examples.length < 4) examples.push(`chef (5,5) ennemi (${ex},${ey}) : #8 (${sa.origin}) tir (${sa.shot}) fin (${sa.destination}) ${sa.tpUsed} PT ; #9 (${sb.origin}) tir (${sb.shot}) fin (${sb.destination}) ${sb.tpUsed} PT ; #9 joue [${first.actions}] ; #8 joue [${second.actions}] ${second.lines.join(" ")}`)
	})
}
console.log(`densité d'obstacles ${density} : ${cases} mondes avec deux plans envoyés (dont ${bothAct} où les deux alliés agissent) ; plans qui se partagent une case : ${same} ; second allié arrêté (case bloquée ou non atteinte) : ${lost}`)
for (const e of examples) console.log("  " + e.slice(0, 330))
