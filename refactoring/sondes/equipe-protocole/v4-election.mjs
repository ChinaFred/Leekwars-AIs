// Vérification equipe-communication-6 et point (f) : élection du chef. (1) deux poireaux se croient-ils chefs ? (2) étranger élu.
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
installGlobals()
const D = "/home/user/Leekwars-AIs/dist/"
const roles = await import(D + "Team/TeamRoles.js")
const plans = await import(D + "Team/TeamPlans.js")
const profiles = await import(D + "Team/TeamProfiles.js")
const orders = await import(D + "Team/TeamOrders.js")
const support = await import(D + "Classes/Plannification/AllySupport.js")
const reserve = await import(D + "Team/AllyPlanReserve.js")
const channel = await import(D + "Team/TeamChannel.js")
const poireautecteur = await import(D + "Main/Poireautecteur_Book.js")
const reset = () => { orders.resetTeamOrders(); plans.resetTeamPlans(); profiles.resetTeamProfiles(); support.resetAllyTp(); reserve.resetAllyPlansReserve(); channel.resetTeamMessages() }

console.log("=== 1. Chaque poireau à nous élit-il le même chef ? (vue de chaque poireau : noms tels que le moteur les lui rend)")
// Moteur EntityClass.getName + canReadIdentity : en combat anonyme, un poireau du MÊME éleveur garde son vrai nom, un poireau d'un autre
// éleveur porte un pseudonyme. Les ids, `alive` et `summon` sont les mêmes pour tous.
const team = [
	{ id: 0, real: "Zombizou", farmer: 512 }, { id: 3, real: "Kassbi", farmer: 98285 }, { id: 5, real: "Poireautecteur", farmer: 98285 }, { id: 7, real: "Sub", farmer: 98285 }
]
const viewOf = (viewer, anonymous, dead = []) => team.map((m) => ({ id: m.id, alive: !dead.includes(m.id), summon: false,
	name: anonymous && m.farmer !== viewer.farmer ? `Leek-${m.id * 7 + 11}` : m.real }))
for (const [label, anonymous, dead] of [["combat normal", false, []], ["combat anonyme", true, []], ["combat normal, Kassbi mort", false, [3]], ["combat anonyme, Kassbi mort", true, [3]]]) {
	const ours = team.filter((m) => m.farmer === 98285 && !dead.includes(m.id))
	const elected = ours.map((viewer) => `${viewer.real} élit #${roles.electLeader(viewOf(viewer, anonymous, dead))}`)
	const leaders = ours.filter((viewer) => roles.electLeader(viewOf(viewer, anonymous, dead)) === viewer.id).map((m) => m.real)
	console.log(`${label} : ${elected.join(" ; ")} -> se croient chefs : [${leaders.join(", ")}]`)
}

console.log("\n=== 2. Poireautecteur seul des nôtres avec un poireau d'un autre éleveur (#0, plus petit id), deux ennemis : A (300 PV) près de l'étranger, B (40 PV, tuable) ")
function run(label, strangerAlive, turnNumber) {
	reset()
	const stranger = { id: 0, name: "Zombizou", level: 300, life: strangerAlive ? 3000 : 0, maxLife: 3000, mp: 6, tp: 20, strength: 0, agility: 0, wisdom: 0, science: 0,
		magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: false, weapons: [], weapon: null }
	const w = makeTurnWorld({ turnNumber, meName: "Poireautecteur", ally: stranger, allyAt: [9, 2], enemyAt: [10, 3], enemyName: "A" })   // moi (5,5) ; A (10,3), distance 7 -> à portée après 1 PM
	const b = { id: 3, name: "B", level: 10, life: 40, maxLife: 300, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0, magic: 0,
		weapon: w.enemy.weapon, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const at = w.cell(8, 7); at.entity = b; at.empty = false; b.cell = at
	Object.assign(w.enemy, { absoluteShield: 30, effects: [{ type: 3, value: 30, turns: 3 }] })   // A sous bouclier absolu 30 : chaque tir (20-25) y fait 0
	const foes = [w.enemy, b]
	Object.assign(globalThis.Fight, { getAliveEnemies: () => foes.filter((e) => e.life > 0), getEnemies: () => foes })
	const dist = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
	w.me.useWeapon = function (target) { this.tp -= this.weapon.cost; const dealt = Math.max(0, 22 - (target.absoluteShield ?? 0)); target.life -= dealt; w.actions.push(`tir sur ${target.name} (-${dealt})`); return 1 }
	const lines = withNetwork({ inbox: () => [teamMessage(0, "attack 3", 2)] }, () => captureLines(poireautecteur.turn))
	const kept = lines.filter((t) => /^\[Team\] (role|follow|leader plan|ops reserve)|\[Book\] (chosen|team focus)/.test(t)).map((t) => t.slice(0, 140))
	console.log(`${label}\n   ${kept.join("\n   ")}\n   => actions [${w.actions.join(" ; ")}] ; A ${w.enemy.life} PV ; B ${b.life} PV`)
}
run("étranger vivant :", true, 3)
run("témoin, étranger mort (Poireautecteur chef de lui-même, livre libre) :", false, 5)
