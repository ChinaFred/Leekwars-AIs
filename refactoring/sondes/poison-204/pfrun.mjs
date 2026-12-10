// Fiche 204 (hors dépôt) : rejoue un tour de poireau avec une copie comptée par fichier (pf204.py) et écrit, par fichier, les événements
// JavaScript de ce tour. node pfrun.mjs <dépôt> <dist compté> <dossier des combats> <combat> <poireau> <entrée> <tour>
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const [repo, dist, dir, id, name, entry, roundText] = process.argv.slice(2)
const round = Number(roundText)
const { tablesFrom } = await import(pathToFileURL(`${repo}/scripts/bench/items.mjs`).href)
const { createReplay, nextTurn } = await import(pathToFileURL(`${repo}/scripts/bench/replay-state.mjs`).href)
const { installWorld } = await import(pathToFileURL(`${repo}/scripts/bench/world.mjs`).href)
const items = tablesFrom(JSON.parse(readFileSync(`${repo}/node_modules/.cache/kassbi/bench/items.json`, "utf8")))
const raw = JSON.parse(readFileSync(`${dir}/${id}/fight.json`, "utf8"))
const replay = createReplay(raw, items)
const leeks = raw.data?.leeks ?? raw.leeks
const leek = leeks.find((l) => l.name === name)
const world = installWorld(replay, () => {}, null)
const { turn } = await import(pathToFileURL(`${dist}/Main/${entry}.js`).href)
let result = null
for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	const target = now.entity === leek.id && now.round === round
	const before = target ? { ...globalThis.__J.f } : null
	world.play(now.entity, ai)
	if (target) {
		result = {}
		for (const [file, v] of Object.entries(globalThis.__J.f)) {
			const d = v - (before[file] ?? 0)
			if (d !== 0) result[file] = d
		}
	}
}
process.stdout.write(JSON.stringify(result) + "\n")
