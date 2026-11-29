// Vérification equipe-communication-3 (bindPlan) de bout en bout, dans l'ordre de jeu du moteur en 2 contre 2 :
// chef (fréquence 110) -> ennemi A -> suiveur -> ennemi B. Le chef calcule le plan du suiveur, PUIS A joue sans bouger
// (bouclier absolu sur lui-même, tir sur le suiveur), PUIS le suiveur joue.
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
installGlobals()
const D = "/home/user/Leekwars-AIs/dist/"
const plans = await import(D + "Team/TeamPlans.js")
const profiles = await import(D + "Team/TeamProfiles.js")
const orders = await import(D + "Team/TeamOrders.js")
const support = await import(D + "Classes/Plannification/AllySupport.js")
const reserve = await import(D + "Team/AllyPlanReserve.js")
const channel = await import(D + "Team/TeamChannel.js")
const kassbi = await import(D + "Main/Kassbi_Book.js")
const subordinate = await import(D + "Main/Kassbi_Subordinate.js")
const W = { attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 }
const announcement = (w) => ["kassbi-profile-1", w.attack, w.kill, w.defense, w.shield, w.selfHeal, w.allyHeal, w.allyBoost, w.progress, w.survival]
const keep = (lines) => lines.filter((t) => /^\[Team\] (plan sent|leader plan|follow|orders)|execution:|\[Book\] (chosen|team focus)/.test(t)).map((t) => t.slice(0, 135))
const reset = () => { orders.resetTeamOrders(); plans.resetTeamPlans(); profiles.resetTeamProfiles(); support.resetAllyTp(); reserve.resetAllyPlansReserve(); channel.resetTeamMessages() }

function world(turnNumber) {
	reset()
	const sub = { id: 9, name: "Sub", level: 10, life: 100, maxLife: 100, mp: 3, tp: 10, maxTP: 10, maxMP: 3, strength: 0, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: false, absoluteShield: 0, relativeShield: 0 }
	const w = makeTurnWorld({ turnNumber, meName: "Kassbi", ally: sub, allyAt: [5, 7] })   // chef (5,5), ennemi A #2 (10,5)
	sub.weapon = { ...w.me.weapon }; sub.weapons = [sub.weapon]
	const b = { id: 3, name: "B", level: 10, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0, magic: 0,
		weapon: w.enemy.weapon, weapons: [], chips: [], effects: [], launchedEffects: [], absoluteShield: 0, relativeShield: 0 }
	const at = w.cell(9, 8); at.entity = b; at.empty = false; b.cell = at
	Object.assign(w.enemy, { name: "A", absoluteShield: 0, relativeShield: 0 })
	const foes = [w.enemy, b]
	Object.assign(globalThis.Fight, { getAliveEnemies: () => foes.filter((e) => e.life > 0), getEnemies: () => foes, getNearestEnemy: () => w.enemy })
	const dist = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
	// Le suiveur joue avec les actions du monde ; dégâts réels = 22 par tir moins le bouclier absolu de la cible (moteur EffectDamage : par coup).
	Object.assign(sub, {
		canUseWeapon(target) { const d = dist(this.cell, target.cell); return this.tp >= this.weapon.cost && target.life > 0 && d >= 1 && d <= 6 },
		useWeapon(target) { this.tp -= this.weapon.cost; const dealt = Math.max(0, 22 - (target.absoluteShield ?? 0)); target.life -= dealt; w.actions.push(`tir sur ${target.name} (-${dealt})`); return 1 },
		moveToward: w.me.moveToward, moveAwayFrom: w.me.moveAwayFrom, setWeapon: w.me.setWeapon, canUseChip: () => false, chipCells: () => [], useChip: w.me.useChip, say() {},
		distance(other) { return dist(this.cell, other.cell) }
	})
	return { w, sub, a: w.enemy, b }
}
function enemyATurn({ a, sub }) {   // A ne bouge pas : bouclier absolu 30 sur lui (chaque tir de 20-25 fait 0), 60 dégâts sur le suiveur
	a.absoluteShield = 30
	a.effects = [{ type: 3, value: 30, turns: 3 }]
	sub.life -= 60
}
function subTurn(env, inbox) {
	globalThis.Fight.me = env.sub
	const start = env.w.actions.length
	const lines = withNetwork({ inbox: () => inbox }, () => captureLines(subordinate.turn))
	return `${keep(lines).join("\n      ")}\n      => actions [${env.w.actions.slice(start).join(" ; ")}] ; PT restants ${env.sub.tp}/10 ; PV suiveur ${env.sub.life} ; A ${env.a.life} PV (bouclier ${env.a.absoluteShield}) ; B ${env.b.life} PV`
}

console.log("=== 1. Plan du chef, puis A joue SANS bouger (bouclier absolu 30, -60 PV sur le suiveur), puis le suiveur")
{
	const env = world(3)
	const inbox = [teamMessage(env.sub.id, announcement(W))]
	withNetwork({ inbox: () => inbox, onSend: (type, params) => { inbox.push(teamMessage(env.w.me.id, params, type)) } }, () => {
		console.log("chef :", keep(captureLines(kassbi.turn)).join("\n      "))
	})
	const sent = inbox.map((m) => plans.decodePlan(m.params)).find((p) => p !== null)
	console.log(`plan envoyé au suiveur : cible #${sent.target}, segments ${JSON.stringify(sent.segments)}, dégâts prévus ${sent.usefulDamage}, score ${sent.score}, ennemis listés ${JSON.stringify(sent.enemies)}`)
	enemyATurn(env)
	console.log("suiveur :\n      " + subTurn(env, inbox.filter((m) => m.author.id === env.w.me.id)))
}
console.log("\n=== 2. Témoin : même état réel (A protégé, suiveur à 40 PV), le suiveur n'a reçu NI plan NI ordre et aucun chef vivant ne restreint sa cible (livre libre)")
{
	const env = world(5)
	env.w.me.life = 0   // chef mort : le suiveur est chef de lui-même, son livre choisit librement
	enemyATurn(env)
	console.log("suiveur :\n      " + subTurn(env, []))
}
console.log("\n=== 3. Même état réel, le suiveur n'a reçu que l'ORDRE de cible (A), pas de plan")
{
	const env = world(7)
	enemyATurn(env)
	console.log("suiveur :\n      " + subTurn(env, [teamMessage(env.w.me.id, ["kassbi-orders-1", 7, env.w.me.id, env.a.id])]))
}
