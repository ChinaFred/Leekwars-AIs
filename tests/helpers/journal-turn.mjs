// Tour d'un de nos poireaux rejoué sur un combat des fixtures (fiche 181), par le banc du dépôt (`scripts/bench/`) et le build testé (`dist/`) :
// le livre joue avec le profil écrit au journal du combat, pas celui de `Main/` (réglé par l'éleveur, remplacé par un profil de référence
// pendant les tests). Table des items `tests/data/items-<combat>.json` (table publique du jeu, réduite aux puces, armes et invocations du
// combat). Chaque tour d'avant doit redonner le choix du combat : le tour visé part de l'état et de la mémoire du combat. Le choix est la clé
// du banc (`decisionOf` : ligne `[Book] chosen` sans ses valeurs) : la valeur d'une invocation peut changer sans changer le tour (fiche 183,
// contact du bulbe mesuré). Le code garde de la mémoire au niveau des modules : un seul combat par fichier de test.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { readFight } from "./fixture-fights.mjs"
import { decisionOf } from "../../scripts/bench/analysis.mjs"
import { tablesFrom } from "../../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../../scripts/bench/replay-state.mjs"
import { installWorld } from "../../scripts/bench/world.mjs"

const { playBookTurn } = await import("../../dist/Brain/BookTurn.js")
const { LeekProfile } = await import("../../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../../dist/Classes/Plannification/BookObjective.js")
const levels = await import("../../dist/Classes/Plannification/WeightLevels.js")

/** Niveaux de chaque poids, dans l'ordre de la ligne `Profil <IA> : …` du journal. */
const WEIGHTS = { attack: "ATTACK", kill: "KILL", defense: "DEFENSE", shield: "SHIELD", selfHeal: "SELF_HEAL", allyHeal: "ALLY_HEAL",
	allyBoost: "ALLY_BOOST", progress: "PROGRESS", survival: "SURVIVAL" }

/** Profil d'une ligne de journal `Profil <IA> : attack offensif, kill fort, …`. */
function profileOf(line) {
	const weights = {}
	for (const part of line.slice(line.indexOf(" : ") + 3).split(", ")) {
		const [name, level] = part.split(" ")
		weights[name] = levels[WEIGHTS[name]][level]
		assert.ok(weights[name] !== undefined, `level ${part}`)
	}
	assert.deepEqual(Object.keys(weights), Object.keys(WEIGHTS), line)
	return new LeekProfile(weights)
}

/**
 * Lignes du tour `round` de `name` dans le combat `id`, rejoué avec ses bulbes depuis le tour 1. `changed` : clé de décision attendue d'un tour
 * d'avant que le code joue autrement que le combat (fiche 185), par tour ; le tour visé part alors de l'état du combat et de la mémoire de ce
 * choix.
 */
export function journalTurn(id, name, round, changed = {}) {
	const fight = readFight(id)
	const leek = fight.leeks.find((candidate) => candidate.name === name)
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	const line = turns[0].lines.find((text) => text.startsWith(`Profil ${name}_Book : `))
	assert.ok(line !== undefined, `the profile of ${name} in ${id}`)
	const profile = profileOf(line)
	const bulbProfile = new LeekProfile(BULB_WEIGHTS)
	const items = tablesFrom(JSON.parse(readFileSync(new URL(`../data/items-${id}.json`, import.meta.url), "utf8")))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? () => playBookTurn(profile, bulbProfile) : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (now.entity !== leek.id) continue
		const chosen = lines.find((text) => text.startsWith("[Book] chosen: "))
		if (now.round < round) {
			const real = turns.find((turn) => turn.start === now.start).lines.find((text) => text.startsWith("[Book] chosen: "))
			const expected = changed[now.round] ?? choiceOf(real)
			assert.equal(choiceOf(chosen), expected, `turn ${now.round} of ${id} ${changed[now.round] === undefined ? "replays the fight" : "plays its changed choice"}: ${chosen} / ${real}`)
		} else played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null, `${name} plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played.lines
}

/** Choix d'une ligne `[Book] chosen` : sa clé de décision au banc, sans les valeurs (invocation, aide, dégâts, score). */
export const choiceOf = (line) => decisionOf({ lines: line === undefined ? [] : [line], calls: [] }).key

/** Ligne `[Book] chosen` du tour, ou tout le tour si elle manque (message d'échec). */
export const chosenOf = (lines) => lines.find((line) => line.startsWith("[Book] chosen: ")) ?? lines.join("\n")

/** Score total du meilleur enchaînement (première ligne `[Book] beam`). */
export const bestChain = (lines) => Number(/^\[Book\] beam (-?[\d.]+):/.exec(lines.find((line) => line.startsWith("[Book] beam ")))[1])
