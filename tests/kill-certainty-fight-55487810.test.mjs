import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { recordMyTurnEnd } = await import("../dist/Brain/TurnObservation.js")
const { isAllySummon } = await import("../dist/Team/TeamRoles.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")

// Fiche 188. Combat 55487810 (GrosPoivreau #0, AIcoleek #1, PsyKeDiLeek #2 et leurs bulbes contre Plouar #3, FLeekEnHerbe #5, Fairinor #4
// et leurs bulbes), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des items `data/items-55487810.json`
// (table publique du jeu, réduite aux puces, armes et invocations du combat). Tour 11 : destructeur + stalactite tue tout de suite Bulbe
// l'Éponge #11 (le combat en v34 et la v39 jouent ce coup). Avant la fiche 188, une mise à mort sûre comptait autant au tour simulé qu'au
// tour joué : deux coups de hache sur Plouar #3 maintenant, la même mise à mort reportée au tour suivant, passaient devant (enchaînement
// 1 817,7 contre 1 800,9). L'archive v15 à v39 dit qu'une mise à mort prévue au 2e tour n'en vaut que 0,79 et au 3e 0,49 (c_k,
// `KILL_CERTAINTY`) : le report vaut 1 726,1, la mise à mort immédiate reprend la tête (1 799,1).
// Fusion avec la part de la perte selon l'écart aux alliés (8 décembre 2026, `LossShare.ts`) : GrosPoivreau, seul devant, compte une fraction
// plus forte et le build rejoue les tours 9 et 10 en retrait (610 puis 538 au lieu de 434 puis 330, sa case du combat). Sa mémoire annonçait
// alors l'exposition de 538, où Bulbe l'Éponge #11 n'a aucune part : au tour 11, le bulbe n'était plus suspect, restait un bulbe de soutien, et
// sa mise à mort ne valait plus rien (étape −237,2 ; deux coups de hache joués). Le test juge le tour 11 à l'état du combat réel : aux tours
// d'avant, la clôture du tour est refaite sur la case réellement occupée (option `realEnd` de `world.play`, `scripts/bench/world.mjs`).
// Avec cette mémoire, destructeur + stalactite tue toujours #11 de la case 330 (enchaînement 1 797,9 ; le report 1 733,3), puis recule en 399
// au lieu de rester en 330 : derrière ses alliés, la fraction de la case baisse (0,148 contre 0,198 en 330 ; perte attendue 85,7).
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55487810.json", import.meta.url), "utf8")))
const PROFILE = "attack offensif, kill fort, defense normal, shield inclus, selfHeal accessoire, allyHeal indifferent, allyBoost indifferent, " +
	"progress presse, survival important"
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Clôture du tour du poireau sur l'état réel de la fin de son tour (`BookTurn.ts` : mêmes alliés, poireaux seuls). */
const realEnd = () => recordMyTurnEnd(Fight.me, Fight.getAllies().filter((ally) => ally.id !== Fight.me.id && !isAllySummon(ally)))

/** Lignes et appels du tour `round` de `name`, rejoué avec ses bulbes ; le poireau joue `turn` ; mémoire des tours d'avant alignée sur le combat. */
function leekTurn(id, name, turn, round) {
	const fight = readFight(id)
	const leek = fight.leeks.find((candidate) => candidate.name === name)
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		const { calls } = world.play(now.entity, ai, now.entity === leek.id && now.round < round ? { realEnd } : {})
		if (now.entity === leek.id && now.round === round) played = { causes, lines: [...lines], calls }
	}
	assert.ok(played !== null, `${name} plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played
}

test("fight 55487810, turn 11 of GrosPoivreau: the kill now beats a kill planned for the next turn", () => {
	const fight = readFight("55487810")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	assert.ok(turns[0].lines.includes(`Profil GrosPoivreau_Book : ${PROFILE}`), "the profile of the fight")
	assert.equal(turns.find((turn) => turn.round === 11).lines.find((line) => line.startsWith("[Book] chosen: ")),
		"[Book] chosen: [330>330 destroyer+stalactite dmg 493.0 heal 14.8 danger 603.9 s 1015.7]")
	const played = leekTurn("55487810", "GrosPoivreau", () => playBookTurn(leekProfile, bulbProfile), 11)
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(played.lines.join("\n"))
	assert.match(chosen, /^\[Book\] chosen: \[330>399 destroyer\+stalactite dmg 493\.0 /, chosen)
	assert.ok(played.calls.includes("destroyer>#11"), `the destroyer hits Bulbe l'Éponge #11: ${played.calls.join(" ")}`)
	assert.ok(!played.calls.some((call) => call.startsWith("axe>")), `no axe on Plouar: ${played.calls.join(" ")}`)
})
