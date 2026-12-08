import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { depthsOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")

// Fiche 190, tour réel. Combat 55487810 (GrosPoivreau #0, AIcoleek #1, PsyKeDiLeek #2 et leurs bulbes contre Plouar #3, FLeekEnHerbe #5,
// Fairinor #4 et leurs bulbes), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`), table des items
// `data/items-55487810.json`, profil de GrosPoivreau à ce combat, horizon de chaque recherche imposé par le journal (comme le banc).
// Manche 5 : le combat (v34) lance glace + éboulement depuis la case 504, qui tuent FLeekEnHerbe #5 à coup sûr. La version 40 préfère la
// case 487 (plus de dégâts, chance 0,96 de le tuer) : son enchaînement continue dans le monde raté, où les tours 2 et 3 comptaient en entier
// les dégâts sur #5 qui n'y vit plus qu'à 0,04 (écart des enchaînements +59,7). Fiche 190 : ces gains pèsent sa chance de vie (attaque
// −87,9), la mise à mort sûre reprend la tête (−28,2). Au banc de la v40 (ops modélisées, recherche coupée), les deux jouent la case 487.
// Fiche 193 : la prime de #5 (poireau qui n'est pas le dernier) prend la base mesurée, 434 + 0,19 × 114 (sa part du danger de nos cases) =
// 455,7 au lieu de ses 512 PV : même choix, score de l'étape 1 760,6 → 1 704,3.
// Part devant (8 décembre 2026, `LossShare.ts`) : même choix (enchaînement 2 499,4 contre 2 467,2) ; la perte attendue en 556, devant ses alliés,
// coûte plus : score de l'étape 1 704,3 → 1 682,7.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55487810.json", import.meta.url), "utf8")))
const PROFILE = "attack offensif, kill fort, defense normal, shield inclus, selfHeal accessoire, allyHeal indifferent, allyBoost indifferent, " +
	"progress presse, survival important"
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
const ROUND = 5
/** Ligne du combat (v34, celle du rejeu de la fiche 190), puis celle du rejeu (fiche 193 : même choix, prime de #5 sur la base mesurée ; part devant : 1 682,7). */
const PLAYED = "[Book] chosen: [504>556 iceberg*+rockfall* dmg 1017.0 heal 15.4 danger 438.22 s 1760.6]"
const CHOSEN = "[Book] chosen: [504>556 iceberg*+rockfall* dmg 1017.0 heal 15.4 danger 438.22 s 1682.7]"

test("fight 55487810, turn 5 of GrosPoivreau: the sure kill from cell 504 beats a 0.96 try whose missed world counted #5 alive", () => {
	const fight = readFight("55487810")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	assert.ok(turns[0].lines.includes(`Profil GrosPoivreau_Book : ${PROFILE}`), "the profile of the fight")
	assert.ok(turns.find((turn) => turn.round === ROUND).lines.includes(PLAYED), "the fight plays the sure kill from cell 504")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	const deepenOk = BookBudget.prototype.deepenOk
	if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	let played = null
	try {
		for (let now = nextTurn(replay); now !== null && played === null && now.round <= ROUND; now = nextTurn(replay)) {
			const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
			if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
			lines = []
			searches = 0
			horizon = depths[now.start] ?? []
			const causes = causesOf(replay.state)
			const { calls } = world.play(now.entity, ai)
			if (now.entity === leek.id && now.round === ROUND) played = { causes, lines, calls }
		}
	} finally {
		if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = deepenOk
	}
	assert.ok(played !== null, "GrosPoivreau's turn 5 is replayed")
	assert.deepEqual(played.causes, [], "state without known doubt")
	const chosen = played.lines.findLast((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(played.lines.join("\n"))
	assert.equal(chosen, CHOSEN)
	assert.ok(played.calls.includes("move>504"), `iceberg and rockfall from cell 504: ${played.calls.join(" ")}`)
})
