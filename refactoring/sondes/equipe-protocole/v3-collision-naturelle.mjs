// Vérification equipe-communication-2 : sans obstacle posé exprès, deux alliés planifiés par le chef reçoivent-ils la même case ?
// Balayage : ennemi à plusieurs distances, deux bulbes voisins du chef (cases tirées d'une liste fixe), 3 PM, même arme (portée 1 à 6).
import { captureLines, installGlobals, makeTurnWorld, withNetwork } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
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
const mk = (id, gun) => ({ id, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, maxMP: 3, tp: 10, maxTP: 10, strength: 0, agility: 0, wisdom: 0,
	science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: true, weapon: gun, weapons: [gun] })
const spots = [[4, 5], [5, 4], [5, 6], [4, 4], [4, 6], [3, 5], [6, 4], [6, 6], [5, 3], [5, 7]]
let cases = 0, same = 0, lost = 0, moved = 0
const examples = []
let turn = 2
for (const enemyX of [11, 12, 13, 14]) {
	for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
		reset()
		turn += 2
		const w = makeTurnWorld({ turnNumber: turn, meName: "Kassbi", enemyAt: [enemyX, 5] })
		const a = mk(8, { ...w.me.weapon }), b = mk(9, { ...w.me.weapon })
		const put = (e, [x, y]) => { const c = w.cell(x, y); c.entity = e; c.empty = false; e.cell = c }
		put(a, spots[i]); put(b, spots[j])
		globalThis.Fight.getAllies = () => [w.me, a, b]
		const inbox = []
		let sa, sb
		withNetwork({ inbox: () => inbox, onSend: (type, params) => { inbox.push({ author: { id: w.me.id }, type, params }) } }, () => {
			captureLines(kassbi.turn)
			const sent = inbox.map((m) => plans.decodePlan(m.params)).filter((p) => p !== null)
			sa = sent.find((p) => p.ally === a.id); sb = sent.find((p) => p.ally === b.id)
			if (!sa || !sb) return
			cases++
			if (sa.shot.join() !== sa.origin.join() || sb.shot.join() !== sb.origin.join()) moved++
			const clash = sa.shot.join() === sb.shot.join() || sa.destination.join() === sb.destination.join()
			if (!clash) return
			same++
			// Ordre du moteur : le bulbe le plus récent (#9) joue d'abord, puis #8.
			const play = (bulb) => {
				Object.assign(bulb, { canUseWeapon: w.me.canUseWeapon, useWeapon: w.me.useWeapon, moveToward: w.me.moveToward, moveAwayFrom: w.me.moveAwayFrom,
					setWeapon: w.me.setWeapon, canUseChip: () => false, chipCells: () => [], useChip: w.me.useChip, say() {},
					distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } })
				globalThis.Fight.me = bulb
				const start = w.actions.length
				const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS)))
				return { actions: w.actions.slice(start), blocked: lines.some((t) => t.includes("shot cell blocked") || t.includes("not reached")) }
			}
			const first = play(b), second = play(a)
			if (second.blocked || second.actions.length === 0) lost++
			if (examples.length < 3) examples.push(`ennemi (${enemyX},5), bulbes en (${spots[i]}) et (${spots[j]}) : #8 tir (${sa.shot}) fin (${sa.destination}) ; #9 tir (${sb.shot}) fin (${sb.destination}) ; #9 joue [${first.actions}] puis #8 joue [${second.actions}]${second.blocked ? " (case de tir bloquée)" : ""}`)
		})
	}
}
console.log(`configurations avec deux plans envoyés : ${cases} ; au moins un allié se déplace : ${moved} ; même case de tir ou même case finale : ${same} ; second allié sans action ou bloqué : ${lost}`)
for (const e of examples) console.log("  " + e)
