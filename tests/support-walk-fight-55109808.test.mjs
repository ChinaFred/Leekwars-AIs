import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { turnStates } from "../scripts/bench/replay-state.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"
import { engineLineOfSight } from "./helpers/engine-sight.mjs"

// Fiche 126. Combat 55109808 (J2, 37e41a9, combat d'éleveur, Kassbi + Poireautecteur), rejoué par le banc du dépôt (`scripts/bench/`, état
// reconstruit de `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items du combat :
// `data/items-55109808.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`).
// Tour 4 de Poireautecteur (408 PV, 4 PM, bandage portée 0 à 6 avec vue) : Kassbi a 625 PV sur 676, à 17 cases, à 12 pas de la portée de
// bandage ; la zone de tir est plus loin. Avant (b33b04c) : sa marche ne visait que la zone de tir, il allait en 234 (16 pas de la portée de
// bandage, danger 84,7) pour se soigner lui-même au tour suivant. Après : la zone de soutien est la plus proche, il va vers Kassbi.
const fight = readFight("55109808")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const chef = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55109808.json", import.meta.url))

/** Pas de marche de chaque case libre à la portée de bandage de Kassbi au début du tour (portée, vue du moteur, entités bloquantes). */
function bandageWalk(round) {
	const tables = tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8")))
	const { grid, turns } = turnStates(JSON.parse(readFileSync(fight.file, "utf8")), tables, (entity) => entity.id === leek.id)
	const state = turns.find((turn) => turn.round === round).state
	const me = state.entities.get(leek.id)
	const target = grid.cells[state.entities.get(chef.id).cell]
	const occupant = (cell) => { const entity = state.entities.get(state.occupants.get(cell.id)); return entity?.alive ? entity : null }
	const bandage = tables.chipById.get(3)
	const reaches = (cell) => {
		const range = Math.abs(cell.x - target.x) + Math.abs(cell.y - target.y)
		if (range < bandage.minRange || range > bandage.maxRange) return false
		// Vue depuis `cell`, le lanceur ignoré (moteur : le poireau qui appelle) : sa case réelle ne bloque pas.
		const cellAt = (x, y) => {
			const found = grid.at(x, y)
			if (found === null) return null
			const entity = occupant(found)
			return { x: found.x, y: found.y, obstacle: found.obstacle, entity: entity === null || entity.id === me.id ? null : entity }
		}
		return engineLineOfSight(cellAt, () => cell)(cell, target)
	}
	const free = (cell) => !cell.obstacle && (occupant(cell) === null || occupant(cell).id === me.id)
	const walk = new Map()
	const queue = []
	for (const cell of grid.cells) if (free(cell) && reaches(cell)) { walk.set(cell.id, 0); queue.push(cell) }
	for (let head = 0; head < queue.length; head++) {
		const cell = queue[head]
		for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			const next = grid.at(cell.x + dx, cell.y + dy)
			if (next === null || walk.has(next.id) || !free(next)) continue
			walk.set(next.id, walk.get(cell.id) + 1)
			queue.push(next)
		}
	}
	return { walk, start: me.cell }
}

test("fight 55109808, turn 4 of Poireautecteur: Kassbi wounded, the walk goes toward the bandage range of Kassbi (fiche 126)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 4)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const fourth = run.turns.find((turn) => turn.round === 4)
	assert.deepEqual(fourth.causes, [], "turn 4 starts from a certain state")
	const chosen = fourth.lines.find((line) => line.startsWith("[Book] chosen:"))
	const final = Number(/^\[Book\] chosen: \[\d+>(\d+) /.exec(chosen)?.[1])
	const { walk, start } = bandageWalk(4)
	assert.equal(walk.get(start), 12, "12 steps from the bandage range of Kassbi at the start")
	assert.ok(walk.get(final) < walk.get(start), `the step retained gets closer to the bandage range (before: 234, ${walk.get(234)} steps): ${chosen}`)
	assert.match(chosen, / danger 0 /, "and stays out of the danger (before: 84.7)")
	assert.ok(fourth.lines.includes("[Book] support walk: Kassbi #0 missing 51"), "the journal names the ally the walk supports")
})
