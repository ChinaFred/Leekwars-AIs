// Rejoue les combats archivés (lecture seule) : à chaque début de tour de Kassbi, reconstruit positions, PT/PM, force, arme équipée et
// recharges réelles des ennemis d'après fight.json, puis calcule la carte de danger du dépôt (dist/) avec les entrées du dépôt (V0)
// et avec chaque variante corrigée. Sortie : JSON lignes par tour (stdout) ; résumé par agrégat dans summarize.py.
import fs from "node:fs"
import { engineLineOfSight } from "/home/user/Leekwars-AIs/tests/helpers/engine-sight.mjs"

const V = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/etude/verif-modele-ennemi"
const FIGHTS = "/home/user/Leekwars-AIs/LWGarden/Data/fights"
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13,
	RAW_BUFF_MP: 31, RAW_BUFF_TP: 32, RAW_BUFF_STRENGTH: 38, RAW_BUFF_AGILITY: 41 }
globalThis.Fight = { turn: 1 }

const { computeReachableCells } = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ReachableCells.js")
const TM = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ThreatMap.js")
const TMN = await import(V + "/dist-nodom/Classes/Context/ThreatMap.js")
const SP = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ShotPlan.js")

const chipsRaw = Object.values(JSON.parse(fs.readFileSync(V + "/chips.json", "utf8")).chips)
const weaponsRaw = Object.values(JSON.parse(fs.readFileSync(V + "/weapons.json", "utf8")).weapons)
const toItem = (o, chip) => ({ id: o.id, name: o.name, cost: o.cost, minRange: o.min_range, maxRange: o.max_range, needsLos: o.los, launchType: o.launch_type,
	area: o.area, maxUses: o.max_uses ?? -1, ...(chip ? { cooldown: o.cooldown, currentCooldown: 0 } : {}),
	features: o.effects.map((e) => ({ type: e.id, minValue: e.value1, maxValue: e.value1 + e.value2, turns: e.turns, targets: e.targets, modifiers: e.modifiers })) })
const chipById = new Map(chipsRaw.map((c) => [c.id, toItem(c, true)]))
const chipByTpl = new Map(chipsRaw.map((c) => [c.template, chipById.get(c.id)]))
const weaponByItem = new Map(weaponsRaw.map((w) => [w.item, toItem(w, false)]))
const weaponByTpl = new Map(weaponsRaw.map((w) => [w.template, weaponByItem.get(w.item)]))
const durable = (chip) => chip.features.some((f) => f.turns !== 0)

function buildWorld(map) {
	const WIDTH = map.width, HEIGHT = map.height, rows = WIDTH * 2 - 1
	const cells = []
	for (let id = 0; id < rows * HEIGHT - (WIDTH - 1); id++) {
		const column = id % rows, line = Math.floor(id / rows)
		const y = line - (column % WIDTH)
		cells.push({ id, x: (id - (WIDTH - 1) * y) / WIDTH, y, obstacle: false, empty: true, entity: null,
			north: !(line === 0 && column < WIDTH) && column + 1 !== WIDTH, south: !(line + 1 === HEIGHT && column >= WIDTH) && column !== 0,
			west: !(line === 0 && column < WIDTH) && column !== 0, east: !(line + 1 === HEIGHT && column >= WIDTH) && column + 1 !== WIDTH })
	}
	const byXY = new Map(cells.map((cell) => [cell.x * 4096 + cell.y, cell]))
	const neighbor = (cell, dir) => !cell ? null : dir === "E" && cell.east ? cells[cell.id + WIDTH] : dir === "S" && cell.south ? cells[cell.id + WIDTH - 1] : null
	let odd = 0
	for (const [anchor, size] of Object.entries(map.obstacles ?? {})) {
		const cell = cells[Number(anchor)]
		if (!cell) continue
		cell.obstacle = true; cell.empty = false
		if (size === 2) {
			const south = neighbor(cell, "S")
			for (const covered of [neighbor(cell, "E"), south, south && neighbor(south, "E")]) if (covered) { covered.obstacle = true; covered.empty = false }
		} else if (size !== 1) odd++
	}
	return { cells, at: (x, y) => byXY.get(x * 4096 + y) ?? null, odd }
}

const TPB = new Set([8, 32]), MPB = new Set([7, 31]), STRB = new Set([3, 38]), TPS = 18, MPS = 17, STRS = new Set([19, 65])

function replay(fid, emit) {
	const fight = JSON.parse(fs.readFileSync(`${FIGHTS}/${fid}/fight.json`, "utf8"))
	const meta = JSON.parse(fs.readFileSync(`${FIGHTS}/${fid}/meta.json`, "utf8"))
	const data = fight.data
	const leeks = new Map(data.leeks.map((l) => [l.id, l]))
	const mine = data.leeks.find((l) => l.farmer === meta.farmer_id && !l.summon && l.name === meta.account)
	if (!mine) return
	const world = buildWorld(data.map)
	const ents = new Map()
	const place = (e, cellId) => { if (e.cell) e.cell.entity = null; const c = world.cells[cellId]; if (!c) return; if (c.entity && c.entity !== e && c.entity.life > 0) e.conflict = true; c.entity = e; e.cell = c }
	const make = (l) => {
		const e = { id: l.id, name: l.name, team: l.team, summon: !!l.summon, level: l.level, life: 1, alive: false, base: l, cell: null,
			weapons: (l.equipment?.weapons ?? []).map((i) => weaponByItem.get(i)).filter(Boolean), chips: (l.equipment?.chips ?? []).map((i) => chipById.get(i)).filter(Boolean),
			equipped: null, cd: new Map(), memCd: new Map(), usedSince: new Set(), maxTp: 0, maxMp: 0, turnIndex: 0, lastEnd: null, effects: new Map() }
		ents.set(l.id, e); return e
	}
	for (const l of data.leeks) { const e = make(l); if (!l.summon) { e.alive = true; place(e, l.cellPos) } }
	const me = ents.get(mine.id)
	const effects = new Map() // id -> {target, caster, type, value, left}
	const stat = (e, plus, minusOne) => { let v = 0; for (const f of e.effects.values()) { if (plus.has(f.type)) v += f.value; else if (minusOne !== null && (typeof minusOne === "number" ? f.type === minusOne : minusOne.has(f.type))) v -= f.value } return v }
	const tpOf = (e) => e.base.tp + stat(e, TPB, TPS), mpOf = (e) => e.base.mp + stat(e, MPB, MPS), strOf = (e) => e.base.strength + stat(e, STRB, STRS)
	const expiring = (e, set) => { let v = 0; for (const f of e.effects.values()) if (set.has(f.type) && f.caster === e.id && f.left === 1) v += f.value; return v }
	let round = 1, pending = false, snapshot = null, uncertain = false, checkTp = [0, 0]
	const actions = data.actions
	const onKassbiTurn = () => {
		// Mémoire du dépôt (EnemyProfile.advanceTo puis startCooldown des usages détectés) et maxima vus.
		for (const e of ents.values()) {
			if (e.team === me.team) continue
			for (const [k, v] of e.memCd) { if (v - 1 <= 0) e.memCd.delete(k); else e.memCd.set(k, v - 1) }
			for (const chip of e.usedSince) if (chip.cooldown !== 0) e.memCd.set(chip.id, chip.cooldown < 0 ? 66 : chip.cooldown)
			e.usedSince.clear()
			if (e.alive) { e.maxTp = Math.max(e.maxTp, tpOf(e)); e.maxMp = Math.max(e.maxMp, mpOf(e)) }
		}
		snapshot = takeSnapshot()
	}
	const takeSnapshot = () => {
		globalThis.Fight = { turn: round, me }
		const all = [...ents.values()].filter((e) => e.alive && e.cell)
		const cellOf = (id) => ents.get(id)?.cell ?? null
		const losNormal = engineLineOfSight(world.at, () => me.cell, cellOf)
		const enemies = all.filter((e) => e.team !== me.team)
		const myMp = mpOf(me)
		globalThis.Field = { cellFromXY: world.at, lineOfSight: losNormal }
		const mineReach = computeReachableCells(me, myMp, round)
		const inputs = (opt) => {
			const list = []
			for (const e of enemies) {
				const weapon = e.equipped
				const otherWeapons = e.weapons.filter((w) => SP.hasDamage(w) && w.id !== weapon?.id)
				const ready = (chip) => opt.cooldown === "engine" ? (e.cd.get(chip.id) ?? 0) <= 1 : !e.memCd.has(chip.id)
				const chips = e.chips.filter((c) => (SP.hasDamage(c) || SP.purePoisonOf(c) > 0) && ready(c))
				const science = e.base.science ?? 0
				const boosts = e.chips.filter((c) => (SP.strengthBoostOf(c, science) > 0 || SP.tpBoostOf(c, science) > 0) && ready(c))
				if ((weapon === null || !SP.hasDamage(weapon)) && otherWeapons.length === 0 && chips.length === 0) continue
				const tp = opt.tp === "max" ? Math.max(e.maxTp, tpOf(e)) : opt.tp === "cur" ? tpOf(e) : tpOf(e) - expiring(e, TPB)
				const mp = opt.tp === "max" ? e.maxMp : opt.tp === "cur" ? mpOf(e) : mpOf(e) - expiring(e, MPB)
				const strength = opt.strength === "exp" ? strOf(e) - expiring(e, STRB) : strOf(e)
				list.push({ id: e.id, name: e.name, strength, tp, weapon, otherWeapons, chips, boosts, science, magic: e.base.magic ?? 0,
					reachable: computeReachableCells(e, mp, round, { ignoreEntityId: me.id }), _mp: mp })
			}
			return list
		}
		const build = (mod, list, los = losNormal) => {
			globalThis.Field = { cellFromXY: world.at, lineOfSight: los }
			return mod.buildThreatMap(me, mineReach, list, round, { provider: new mod.GeometricShotCells(new Map(), null) })
		}
		const dangers = (map) => { const out = new Map(); for (const r of mineReach.entries()) out.set(r.cell.id, map.dangerAt(r.cell) ?? 0); return out }
		const base = inputs({ cooldown: "memory", tp: "max", strength: "cur" })
		const v0map = build(TM, base)
		const v0 = dangers(v0map)
		const res = { fid, round, kassbi: me.id, cells: mineReach.size, armed: base.length, enemies: enemies.length, myCell: me.cell.id,
			v0max: Math.max(0, ...v0.values()), v0min: Math.min(...v0.values()), pairs: v0map.pairsEvaluated,
			enemyMp: base.map((b) => [b.id, b._mp, b.reachable.size]), variants: {}, v0: Object.fromEntries(v0) }
		const add = (name, values) => { res.variants[name] = Object.fromEntries([...values].filter(([k, v]) => Math.abs(v - v0.get(k)) > 0.01)) }
		// V1 : recharge exacte du moteur (valeur lue <= 1 : prête à son prochain tour).
		add("cooldown", dangers(build(TM, inputs({ cooldown: "engine", tp: "max", strength: "cur" }))))
		// V2a : PT/PM courants ; V2b : courants moins les buffs auto-lancés qui expirent au début de son tour ; V2c : + force.
		add("tpmp_cur", dangers(build(TM, inputs({ cooldown: "memory", tp: "cur", strength: "cur" }))))
		add("tpmp_exp", dangers(build(TM, inputs({ cooldown: "memory", tp: "exp", strength: "cur" }))))
		add("strength_exp", dangers(build(TM, inputs({ cooldown: "memory", tp: "max", strength: "exp" }))))
		// Toutes les corrections d'entrées ensemble : recharge exacte, PT/PM et force courants moins les buffs expirants.
		add("all_inputs", dangers(build(TM, inputs({ cooldown: "engine", tp: "exp", strength: "exp" }))))
		// V3 : sans l'élagage `dominates`.
		add("nodom", dangers(build(TMN, base)))
		// V4 : le corps du tireur ne bouche pas ses propres cases de tir (carte par ennemi, ligne de vue ignorant sa case).
		{
			const sum = new Map([...v0.keys()].map((k) => [k, 0]))
			for (const one of base) {
				const los = engineLineOfSight(world.at, () => me.cell, cellOf)
				const m = build(TM, [one], (a, b) => los(a, b, [one.id]))
				for (const r of mineReach.entries()) sum.set(r.cell.id, sum.get(r.cell.id) + (m.dangerAt(r.cell) ?? 0))
			}
			add("body", sum)
		}
		// V5 : laser (area 2) : ligne arrêtée par les obstacles seuls. Mesure isolée : carte « arme laser seule » avec et sans entités.
		{
			const lasers = base.map((b) => ({ ...b, weapon: [b.weapon, ...b.otherWeapons].find((w) => w && w.area === 2 && SP.hasDamage(w)) ?? null, otherWeapons: [], chips: [], boosts: [] }))
				.filter((b) => b.weapon !== null)
			if (lasers.length > 0) {
				// l'arme laser peut ne pas être l'équipée : le PT de changement est ignoré ici (mesure de géométrie seulement)
				const a = dangers(build(TM, lasers))
				const noEntities = engineLineOfSight((x, y) => { const c = world.at(x, y); return c === null ? null : { ...c, entity: null } }, () => me.cell, cellOf)
				const b = dangers(build(TM, lasers, noEntities))
				// même mesure en n'ignorant que le corps des tireurs (pour séparer « corps du tireur » de « autre entité sur la ligne »)
				const shooters = new Set(lasers.map((l) => l.id))
				const noShooters = engineLineOfSight((x, y) => { const c = world.at(x, y); return c === null ? null : (c.entity && shooters.has(c.entity.id) ? { ...c, entity: null } : c) }, () => me.cell, cellOf)
				const c2 = dangers(build(TM, lasers, noShooters))
				res.laser = { enemies: lasers.length, cellsDiffer: [...a].filter(([k, v]) => Math.abs(v - b.get(k)) > 0.01).map(([k, v]) => [k, v, b.get(k), c2.get(k)]) }
			}
		}
		res.engineCd = enemies.map((e) => [e.id, [...e.cd].map(([k, v]) => [chipById.get(k)?.name, v]), [...e.memCd].map(([k, v]) => [chipById.get(k)?.name, v])])
		res.tp = enemies.map((e) => [e.id, e.maxTp, tpOf(e), tpOf(e) - expiring(e, TPB), e.maxMp, mpOf(e), mpOf(e) - expiring(e, MPB), strOf(e), strOf(e) - expiring(e, STRB)])
		res.uncertain = uncertain || all.some((e) => e.conflict)
		return res
	}
	for (let i = 0; i < actions.length; i++) {
		const a = actions[i], t = a[0]
		if (pending && [8, 9, 10, 12, 13, 16, 203, 205, 201].includes(t)) { pending = false; onKassbiTurn() }
		if (t === 6) round = a[1]
		else if (t === 7) {
			const e = ents.get(a[1])
			if (e) {
				e.turnIndex++
				// moteur : decrementOrRemove au début du tour, puis effets non périodiques lancés par lui : un tour de moins
				for (const [k, v] of e.cd) { if (v <= 1) e.cd.delete(k); else e.cd.set(k, v - 1) }
				for (const f of effects.values()) if (f.caster === e.id && f.type !== 13 && f.left > 0) f.left--
				if (e === me) pending = true
			}
		} else if (t === 8) {
			const e = ents.get(a[1])
			if (e) {
				e.lastEnd = [a[2], a[3]]
				checkTp[0]++; if (tpOf(e) !== a[2] || mpOf(e) !== a[3]) checkTp[1]++
				if (e === me && snapshot) { snapshot.endCell = me.cell.id; snapshot.tracking = checkTp.slice(); emit(snapshot); snapshot = null }
			}
		} else if (t === 10) { const e = ents.get(a[1]); if (e) place(e, a[2]) }
		else if (t === 9) { const e = ents.get(a[2]); if (e) { e.alive = true; place(e, a[3]) } }
		else if (t === 5) { const e = ents.get(a[1]); if (e) { e.alive = false; e.life = 0; if (e.cell) { e.cell.entity = null; e.cell = null } for (const [id, f] of effects) if (f.target === e.id) { effects.delete(id); e.effects.delete(id) } } }
		else if (t === 13) { const cur = currentEntity(actions, i, ents); if (cur) cur.equipped = weaponByTpl.get(a[1]) ?? null }
		else if (t === 12) {
			const cur = currentEntity(actions, i, ents)
			const chip = chipByTpl.get(a[1])
			if (cur && chip && a[3] >= 1) {
				if (chip.cooldown !== 0) cur.cd.set(chip.id, chip.cooldown < 0 ? 66 : chip.cooldown)
				if (durable(chip)) cur.usedSince.add(chip)
				if (["teleportation", "inversion", "grapple", "boxing_glove", "repotting", "jump", "knockback"].includes(chip.name)) uncertain = true
			}
		} else if (t === 301 || t === 302) {
			const [, , id, caster, target, type, value, turns] = a
			const f = { target, caster, type, value, left: turns }
			effects.set(id, f); ents.get(target)?.effects.set(id, f)
		} else if (t === 303) { const f = effects.get(a[1]); if (f) { effects.delete(a[1]); ents.get(f.target)?.effects.delete(a[1]) } }
		else if (t === 304 || t === 14) { const f = effects.get(a[1]); if (f) f.value = t === 304 ? a[2] : f.value + a[2] }
		else if (t === 105) uncertain = true
	}
}
function currentEntity(actions, i, ents) { for (let k = i; k >= 0; k--) if (actions[k][0] === 7) return ents.get(actions[k][1]) ?? null; return null }

const only = process.argv[2] ? process.argv.slice(2).map(Number) : null
const ids = only ?? fs.readdirSync(FIGHTS).filter((d) => /^\d+$/.test(d)).map(Number).sort((a, b) => a - b)
const out = fs.createWriteStream(V + (only ? "/replay-sample.jsonl" : "/replay.jsonl"))
let n = 0, failed = 0
for (const fid of ids) {
	try { replay(fid, (snap) => { out.write(JSON.stringify(snap) + "\n"); n++ }) } catch (error) { failed++; console.error("ECHEC", fid, error.message) }
}
out.end()
console.log(`combats ${ids.length}, tours de Kassbi rejoués ${n}, échecs ${failed}`)
