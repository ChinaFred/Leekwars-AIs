import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { decisionOf } from "../scripts/bench/analysis.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { selectNodes } = await import("../dist/Classes/Plannification/BeamRank.js")
const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")

// Fiche 180. Un enchaînement fini (aucun ennemi vivant après son dernier tour) n'est plus développé (`runBeam`) : son score est final. Deux
// copies finies d'un même tour 1 ne diffèrent que par leurs tours simulés ; la moins bonne ne peut ni passer devant l'autre ni donner un
// autre plan (même tour 1). `selectNodes` n'en garde que la meilleure : la place va à un autre enchaînement, d'un autre tour 1 souvent.
// Avant, des copies gagnantes du même tour 1 remplissaient le faisceau et le niveau suivant n'était pas ouvert (« unanimous turn 1 »).

/** Nœud minimal lu par `selectNodes` : tour 1 `first`, état fini (`alive` 0) ou non, score total. */
function node(first, second, score, alive) {
	const step = (key) => ({ key, group: key, score: 0, danger: 0, tpUsed: 0, lethal: false, outcome: { won: false } })
	return {
		state: { enemies: [{ life: alive }] }, score, steps: [step(first), step(second)], key: `${first}/${second}`, group: `${first}/${second}`
	}
}

test("selectNodes (fiche 180): one finished copy per turn 1, the best; unfinished copies and other turns 1 keep their places", () => {
	const nodes = [
		node("X", "a", 701.7, 0), node("X", "b", 701.7, 0), node("X", "c", 701.7, 0), node("X", "d", 690, 0),
		node("X", "e", 685.4, 120), node("X", "f", 660, 80), node("Y", "a", 650, 90), node("Z", "a", 600, 40), node("Y", "b", 590, 0)
	]
	const kept = selectNodes(nodes, 5)
	assert.deepEqual(kept.map((entry) => entry.key), ["X/a", "X/e", "X/f", "Y/a", "Z/a"])
	assert.equal(new Set(kept.map((entry) => entry.steps[0].key)).size, 3, "three distinct turns 1")
	// Sans copie finie en double, rien ne change : le meilleur de chaque groupe, puis les suivants par score.
	const plain = [node("X", "a", 701.7, 0), node("X", "e", 685.4, 120), node("X", "f", 660, 80), node("X", "g", 655, 10), node("X", "h", 652, 10), node("Y", "a", 650, 90)]
	assert.deepEqual(selectNodes(plain, 5).map((entry) => entry.key), ["X/a", "X/e", "X/f", "X/g", "X/h"])
})

// Combat 55452070 (classé, version 33, 151eb40, GrosPoivreau et ses bulbes contre SpaceGame), rejoué par le banc du dépôt avec le build
// testé ; table des items `data/items-55452070.json`. Tour 4 : quatre copies de destroyer × 2 (359>359) gagnent au tour simulé 2 (701,7) et
// la cinquième place va à une autre copie du même tour 1 : faisceau unanime, niveau 3 jamais ouvert, destroyer × 2 joué. Une copie finie par
// tour 1 : rockfall* + régénération (272 depuis 256, le coup du combat) est développé au tour 3 et passe devant (807,7). Les tours 1 à 3 du
// rejeu redonnent ceux du combat.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55452070.json", import.meta.url), "utf8")))
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

test("fight 55452070, turn 4 of GrosPoivreau: winning copies of one turn 1 no longer fill the beam, level 3 opens, rockfall* + regeneration is played (fiche 180)", () => {
	const fight = readFight("55452070")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= 4; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (now.entity !== leek.id) continue
		const chosen = lines.find((line) => line.startsWith("[Book] chosen: "))
		if (now.round < 4) {
			const real = fight.turns.find((turn) => turn.start === now.start).lines.find((line) => line.startsWith("[Book] chosen: "))
			// Même choix que le combat (clé du banc, sans les valeurs : la fiche 183 change la valeur de l'invocation du tour 1, pas le tour).
			const key = (line) => decisionOf({ lines: line === undefined ? [] : [line], calls: [] }).key
			assert.equal(key(chosen), key(real), `turn ${now.round} replays the fight: ${chosen} / ${real}`)
		} else played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null)
	assert.deepEqual(played.causes, [], "turn 4 starts from a certain state")
	const profile = played.lines.find((line) => line.startsWith("[Book] profile"))
	assert.match(profile, /depth 3,/, profile)
	assert.doesNotMatch(profile, /unanimous/, profile)
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen: "))
	assert.match(chosen, /\[256>272 rockfall\* support:regeneration dmg /, chosen)
	const best = Number(/^\[Book\] beam (-?[\d.]+):/.exec(played.lines.find((line) => line.startsWith("[Book] beam ")))[1])
	// Fiche 183 : 807,7 → 787,3, seule la prochaine invocation au-delà de l'horizon change (64,1 → 43,7 : contact du bulbe à venir mesuré) ;
	// mêmes étapes, même ordre du faisceau (destroyer × 2 : 787,4 → 767,0), même choix. Fiche 188 : la victoire prévue au tour simulé 3 ne
	// compte plus qu'à c_2 = 0,49 : 787,5 → 696,7 (destroyer × 2 : 767,0 → 686,7), même choix.
	assert.ok(best > 690, `best chain ${best}`)
})
