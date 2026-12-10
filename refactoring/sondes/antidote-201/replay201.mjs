// Rejoue un tour d'un combat avec un build (dist) et affiche les effets sur le poireau et les lignes du livre.
// usage : node replay196.mjs <repo> <dist> <fightDir> <fightId> <name> <entry> <round> [grep]
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const [repo, dist, dir, id, name, entry, roundText, grep] = process.argv.slice(2)
const round = Number(roundText)
const { tablesFrom } = await import(pathToFileURL(`${repo}/scripts/bench/items.mjs`).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(`${repo}/scripts/bench/replay-state.mjs`).href)
const { installWorld } = await import(pathToFileURL(`${repo}/scripts/bench/world.mjs`).href)
const items = tablesFrom(JSON.parse(readFileSync(`${repo}/node_modules/.cache/kassbi/bench/items.json`, "utf8")))
const raw = JSON.parse(readFileSync(`${dir}/${id}/fight.json`, "utf8"))
const replay = createReplay(raw, items)
const leeks = raw.data?.leeks ?? raw.leeks
const leek = leeks.find((l) => l.name === name)
const out = (...a) => process.stdout.write(a.join(" ") + "\n")
let lines = []
const world = installWorld(replay, (t) => lines.push(t), null)
const { turn } = await import(pathToFileURL(`${dist}/Main/${entry}.js`).href)
for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	const causes = causesOf(replay.state)
	if (now.entity === leek.id && now.round === round) {
		const me = replay.state.entities.get(leek.id)
		out("life", me.life, "causes", JSON.stringify(causes))
		for (const e of replay.state.effects.values()) if (e.target === leek.id) out("effect", JSON.stringify(e))
	}
	lines = []
	world.play(now.entity, ai)
	if (now.entity === leek.id && now.round === round) {
		const re = grep ? new RegExp(grep) : /^\[Book\] (chosen|beam|danger)/
		for (const l of lines) if (re.test(l)) out(l.slice(0, 600))
	}
}
