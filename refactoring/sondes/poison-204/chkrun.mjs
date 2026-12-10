// Fiche 204 (hors dépôt) : rejoue des tours de poireau avec une copie de dist/ contrôlée (`chkfast.py`) et compte, pour chaque candidat noté sans
// étape, l'écart entre sa note et le score de son étape construite (`stepOf`), à part les états où un poison posé est sur moi.
// node chkrun.mjs <dépôt> <dist contrôlé> <dossier des combats> <combat:poireau:tour,...>
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const [repo, dist, dir, list] = process.argv.slice(2)
const { tablesFrom } = await import(pathToFileURL(`${repo}/scripts/bench/items.mjs`).href)
const { createReplay, nextTurn } = await import(pathToFileURL(`${repo}/scripts/bench/replay-state.mjs`).href)
const { installWorld } = await import(pathToFileURL(`${repo}/scripts/bench/world.mjs`).href)
const items = tablesFrom(JSON.parse(readFileSync(`${repo}/node_modules/.cache/kassbi/bench/items.json`, "utf8")))
const out = (...a) => process.stdout.write(a.join(" ") + "\n")
let active = false
const stats = { checked: 0, poisoned: 0, off: 0, offPoisoned: 0, worst: 0, examples: [] }
globalThis.__chk204 = (fast, build, state, k, kind) => {
	if (!active) return
	const step = build()
	const poisoned = state.poison !== undefined
	stats.checked++
	if (poisoned) stats.poisoned++
	const gap = Math.abs(step.score - fast)
	if (gap > 1e-6) {
		stats.off++
		if (poisoned) stats.offPoisoned++
		if (gap > stats.worst) stats.worst = gap
		if (stats.examples.length < 40) stats.examples.push(`${kind} k${k} fast ${fast.toFixed(3)} built ${step.score.toFixed(3)} ${step.key} poisonLoss ${step.poisonLoss ?? 0} death ${step.deathCost.toFixed(1)} lethal ${step.lethal} win ${step.win?.chance ?? "-"} worlds ${state.worlds === undefined ? 0 : 1}`)
	}
}
for (const spec of list.split(",")) {
	const [id, name, roundText] = spec.split(":")
	const round = Number(roundText)
	const raw = JSON.parse(readFileSync(`${dir}/${id}/fight.json`, "utf8"))
	const replay = createReplay(raw, items)
	const leeks = raw.data?.leeks ?? raw.leeks
	const leek = leeks.find((l) => l.name === name)
	const world = installWorld(replay, () => {}, null)
	const { turn } = await import(pathToFileURL(`${dist}/Main/${name}_Book.js`).href)
	for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		active = now.entity === leek.id && now.round === round
		world.play(now.entity, ai)
		active = false
	}
	out(spec, JSON.stringify(stats))
}
