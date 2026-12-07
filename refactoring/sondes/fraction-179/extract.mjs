// Fiche 179 : pour chaque tour d'un de nos bulbes, ce que son livre annonçait (ligne `[Book] chosen` : case, danger, chance de mort) et ce
// que le combat a fait ensuite jusqu'au début de son tour suivant (coups reçus par attaquant, mort, mort de son invocateur, boucliers).
// Repris de l'extracteur de la fiche 176 (`f176/extract_bulbs.mjs`).
// node extract.mjs <dossier des combats> <repo> > rows.jsonl
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [fightsDir, repo] = process.argv.slice(2)
const { tablesFrom } = await import(pathToFileURL(join(repo, "scripts/bench/items.mjs")).href)
const { createReplay, step } = await import(pathToFileURL(join(repo, "scripts/bench/replay-state.mjs")).href)
const tables = tablesFrom(JSON.parse(readFileSync(join(repo, "node_modules/.cache/kassbi/bench/items.json"), "utf8")))
const OURS = new Set(["Kassbi", "Poireautecteur", "GrosPoivreau", "AIcoleek", "PsyKeDiLeek"])
const DAMAGE = new Set([101, 108, 109, 110, 111])
const VERSION = /Version : (\d+) \((\w+)\)/
const out = (o) => process.stdout.write(JSON.stringify(o) + "\n")
for (const fold of readdirSync(fightsDir).sort()) {
	if (fold.includes("--")) continue
	const dir = join(fightsDir, fold)
	if (!existsSync(join(dir, "logs.json"))) continue
	let fight, logs, meta
	try {
		fight = JSON.parse(readFileSync(join(dir, "fight.json"), "utf8"))
		logs = JSON.parse(readFileSync(join(dir, "logs.json"), "utf8"))
		meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"))
	} catch { continue }
	const farmer = Number(meta.farmer_id)
	const journal = logs[String(farmer)]
	if (journal === undefined || journal === null) continue
	let version = null, commit = null
	for (const entries of Object.values(journal)) {
		for (const entry of entries) { const m = VERSION.exec(String(entry[2] ?? "")); if (m) { version = Number(m[1]); commit = m[2]; break } }
		if (version !== null) break
	}
	if (version === null) continue
	const leeks = fight.data.leeks
	const mine = leeks.filter((leek) => leek.farmer === farmer && leek.summon !== true)
	if (mine.length === 0) continue
	const team = mine[0].team
	const allies = leeks.filter((leek) => leek.team === team && leek.summon !== true)
	const foes = leeks.filter((leek) => leek.team !== team && leek.summon !== true)
	if (foes.some((leek) => OURS.has(leek.name))) continue // combat interne
	let replay
	try { replay = createReplay(fight, tables) } catch (error) { process.stderr.write(`${fold}: ${error.message}\n`); continue }
	const actions = fight.data.actions
	const ourLeekIds = new Set(mine.map((leek) => leek.id))
	const isMyBulb = (entity) => entity !== undefined && entity.summon === true && ourLeekIds.has(entity.owner)
	const pending = new Map()
	let current = null
	let round = 1
	while (replay.index < actions.length) {
		const index = replay.index
		const action = actions[index]
		const applied = step(replay)
		const state = replay.state
		if (action[0] === 6) round = action[1]
		const hit = new Set()
		const dead = []
		let leekLoss = 0
		for (const done of applied) if (DAMAGE.has(done[0]) && done[0] !== 110 && ourLeekIds.has(done[1])) leekLoss += done[2]
		for (const done of applied) {
			if (DAMAGE.has(done[0]) && pending.has(done[1])) {
				const open = pending.get(done[1])
				const attacker = state.current
				const who = state.entities.get(attacker)
				const kind = attacker === done[1] ? "self" : who === undefined ? "?" : who.team === team ? "ally" : who.summon ? "enemySummon" : "enemyLeek"
				open.G += done[2]
				if (done[0] === 110) open.poisonTicks += done[2]
				open.by[kind] = (open.by[kind] ?? 0) + done[2]
				if (kind === "enemyLeek" || kind === "enemySummon") open.byId[attacker] = (open.byId[attacker] ?? 0) + done[2]
				// Éclaboussure : le même coup (même action jouée) touche aussi un de nos poireaux.
				if ((kind === "enemyLeek" || kind === "enemySummon") && done[0] !== 110) hit.add(open)
			}
			if ((done[0] === 103 || done[0] === 104) && pending.has(done[1])) pending.get(done[1]).H += done[2]
			if (done[0] === 5 && pending.has(done[1])) {
				const open = pending.get(done[1])
				const owner = state.entities.get(open.owner)
				open.died = true; open.ownerDied = owner === undefined || !owner.alive; open.Lnext = 0
				open.killer = state.current
				dead.push(done[1])
			}
		}
		for (const open of hit) open.splash += leekLoss
		for (const id of dead) { out(pending.get(id)); pending.delete(id) }
		if (action[0] === 7 && isMyBulb(state.entities.get(action[1]))) {
			const me = state.entities.get(action[1])
			const open = pending.get(action[1])
			if (open !== undefined) {
				open.Lnext = me.life; open.maxNext = me.maxLife; open.nextRound = round
				out(open); pending.delete(action[1])
			}
			let end = index + 1
			while (end < actions.length && actions[end][0] !== 7) end++
			const lines = []
			for (let i = index; i < end; i++) for (const entry of journal[i] ?? []) if (entry[0] === me.owner) lines.push(String(entry[2] ?? ""))
			const chosen = lines.find((line) => line.startsWith("[Book] chosen")) ?? null
			const cm = chosen === null ? null : /^\[Book\] chosen: \[(\d+)>(\d+) (.*?) danger ([\d.]+) s (-?[\d.]+)( won)?( lethal ([\d.]+))?/.exec(chosen)
			const objective = lines.find((line) => line.startsWith("[Team] objective")) ?? null
			const owner = state.entities.get(me.owner)
			current = {
				fold, version, commit, test: meta.test === true, solo: allies.length === 1, allies: allies.length, foes: foes.length,
				kind: me.name, id: me.id, owner: me.owner, ownerName: owner?.name ?? null, round, Lstart: me.life, maxLife: me.maxLife,
				alliesAlive: allies.filter((leek) => state.entities.get(leek.id)?.alive).length,
				foesAlive: leeks.filter((e) => e.team !== team && state.entities.get(e.id)?.alive).length,
				foeLeeksAlive: foes.filter((e) => state.entities.get(e.id)?.alive).length,
				planCell: cm === null ? null : Number(cm[2]), E: cm === null ? null : Number(cm[4]), p: cm === null || cm[8] === undefined ? null : Number(cm[8]),
				acts: cm === null ? null : cm[3], objective, causes: [...state.causes], chosen: chosen === null ? null : chosen.slice(0, 300)
			}
		}
		if (action[0] === 8 && current !== null && action[1] === current.id) {
			const me = state.entities.get(action[1])
			let oldPoison = 0, abs = 0, rel = 0
			for (const effect of state.effects.values()) {
				if (effect.target !== me.id) continue
				if (effect.type === 13) oldPoison += effect.value
				if (effect.type === 6 || effect.type === 37) abs += effect.value
				if (effect.type === 27) abs -= effect.value
				if (effect.type === 5 || effect.type === 54) rel += effect.value
				if (effect.type === 26) rel -= effect.value
			}
			pending.set(me.id, {
				...current, Lend: me.life, maxEnd: me.maxLife, cellEnd: me.cell, oldPoison, abs, rel,
				G: 0, poisonTicks: 0, H: 0, by: {}, byId: {}, splash: 0, died: false, ownerDied: false, Lnext: null
			})
			current = null
		}
	}
	for (const open of pending.values()) out({ ...open, ended: true })
}
