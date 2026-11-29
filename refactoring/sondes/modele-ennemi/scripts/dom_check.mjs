// Contrôle : le module patché (élagage désactivé) retrouve-t-il le maximum exact du pire cas de l'auditeur ? Puis balayage des équipements RÉELS.
import fs from "node:fs"
const V = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/etude/verif-modele-ennemi"
globalThis.Color = { rgb: () => 0 }; globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, POISON: 13, BUFF_STRENGTH: 3, RAW_BUFF_STRENGTH: 38, BUFF_TP: 8, RAW_BUFF_TP: 32 }
globalThis.Fight = { turn: 1 }
const cells = new Map()
for (let x = -30; x <= 30; x++) for (let y = -30; y <= 30; y++) cells.set(x * 4096 + y, { id: cells.size, x, y, obstacle: false, entity: null })
globalThis.Field = { cellFromXY: (x, y) => cells.get(x * 4096 + y) ?? null, lineOfSight: () => true }
const { computeReachableCells } = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ReachableCells.js")
const TM = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ThreatMap.js")
const TMN = await import(V + "/dist-nodom/Classes/Context/ThreatMap.js")
const SP = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ShotPlan.js")
const chipsRaw = Object.values(JSON.parse(fs.readFileSync(V + "/chips.json", "utf8")).chips)
const weaponsRaw = Object.values(JSON.parse(fs.readFileSync(V + "/weapons.json", "utf8")).weapons)
const toItem = (o, chip) => ({ id: o.id, name: o.name, cost: o.cost, minRange: o.min_range, maxRange: o.max_range, needsLos: o.los, launchType: o.launch_type,
	area: o.area, maxUses: o.max_uses ?? -1, ...(chip ? { cooldown: o.cooldown, currentCooldown: 0 } : {}),
	features: o.effects.map((e) => ({ type: e.id, minValue: e.value1, maxValue: e.value1 + e.value2, turns: e.turns, targets: e.targets })) })
const chipById = new Map(chipsRaw.map((c) => [c.id, toItem(c, true)]))
const weaponByItem = new Map(weaponsRaw.map((w) => [w.item, toItem(w, false)]))
const byName = (n) => [...weaponByItem.values(), ...chipById.values()].find((i) => i.name === n)
const me = { id: 1, cell: Field.cellFromXY(0, 0) }
function danger(mod, foe, at, mp = 0) {
	const e = { id: 2, cell: Field.cellFromXY(at[0], at[1]) }
	const map = mod.buildThreatMap(me, computeReachableCells(me, 0, 1), [{ ...foe, id: 2, name: "foe", reachable: computeReachableCells(e, mp, 1) }], 1)
	return map.dangerAt(me.cell) ?? 0
}
// pire cas de l'auditeur
const worst = { strength: 100, tp: 11, weapon: byName("pistol"), otherWeapons: [byName("magnum")], chips: [byName("flame")] }
console.log("pire cas auditeur, distance 4 : dist =", danger(TM, worst, [4, 0]), "| sans élagage =", danger(TMN, worst, [4, 0]))
// équipements réels : un cas par (combat, ennemi, arme équipée possible, PT)
const FIGHTS = "/home/user/Leekwars-AIs/LWGarden/Data/fights"
const seen = new Map()
for (const fid of fs.readdirSync(FIGHTS).filter((d) => /^\d+$/.test(d))) {
	const fight = JSON.parse(fs.readFileSync(`${FIGHTS}/${fid}/fight.json`, "utf8")), meta = JSON.parse(fs.readFileSync(`${FIGHTS}/${fid}/meta.json`, "utf8"))
	const mine = fight.data.leeks.find((l) => l.farmer === meta.farmer_id)
	if (!mine) continue
	for (const l of fight.data.leeks) {
		if (l.team === mine.team) continue
		const ws = (l.equipment?.weapons ?? []).map((i) => weaponByItem.get(i)).filter((w) => w && SP.hasDamage(w))
		const cs = (l.equipment?.chips ?? []).map((i) => chipById.get(i)).filter((c) => c && (SP.hasDamage(c) || SP.purePoisonOf(c) > 0))
		const bs = (l.equipment?.chips ?? []).map((i) => chipById.get(i)).filter((c) => c && (SP.strengthBoostOf(c, l.science) > 0 || SP.tpBoostOf(c, l.science) > 0))
		if (ws.length < 2) continue
		const key = JSON.stringify([ws.map((w) => w.name).sort(), cs.map((c) => c.name).sort(), bs.map((c) => c.name).sort(), l.tp, l.strength, l.science, l.magic])
		if (!seen.has(key)) seen.set(key, { ws, cs, bs, l, fights: [] })
		seen.get(key).fights.push(Number(fid))
	}
}
let loadouts = 0, susceptible = 0, cases = 0, under = 0
const shown = []
for (const { ws, cs, bs, l, fights } of seen.values()) {
	loadouts++
	let bad = null
	for (const equipped of [null, ...ws]) for (const tpDelta of [0, 2, -1, -2]) for (const withBoost of [true, false]) for (const str of [l.strength, l.strength + 90]) {
		const foe = { strength: str, tp: l.tp + tpDelta, weapon: equipped, otherWeapons: ws.filter((w) => w !== equipped), chips: cs, boosts: withBoost ? bs : [], science: l.science, magic: l.magic }
		for (let d = 1; d <= 12; d++) for (const at of [[d, 0], [d - 1, 1], ...(d % 2 === 0 ? [[d / 2, d / 2]] : [])]) {
			if (at[0] < 0 || (at[0] === 0 && at[1] === 0)) continue
			cases++
			const a = danger(TM, foe, at), b = danger(TMN, foe, at)
			if (b > a + 1e-6) { under++; if (!bad || (b - a) / b > bad.rel) bad = { rel: (b - a) / b, a, b, d, at, equipped: equipped?.name ?? null, tp: foe.tp, str, withBoost } }
		}
	}
	if (bad) { susceptible++; shown.push({ ...bad, weapons: ws.map((w) => w.name), chips: cs.map((c) => c.name), fights: fights.length, sample: fights.slice(0, 3) }) }
}
console.log(`équipements ennemis réels distincts à 2 armes de dégâts ou plus : ${loadouts} ; sensibles à l'élagage (au moins une distance, un PT ou une arme équipée) : ${susceptible} ; cas ${cases}, sous-estimés ${under}`)
for (const s of shown.sort((x, y) => y.rel - x.rel).slice(0, 12)) console.log(JSON.stringify(s))
