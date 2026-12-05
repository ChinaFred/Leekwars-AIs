import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Combat 55133582 (J5.1, ad5441b, Kassbi seul contre Albanitoo), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit de
// `fight.json` archivé, vrai `turn()` de Kassbi et tour de son bulbe, module partagé) avec le build testé (`dist/`). Table des items du
// combat : `data/items-55133582.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 30 novembre 2026). Tour 2 : Kassbi invoque le bulbe #2 (bulbe chétif, 100 PV) en 447 ; le bulbe joue
// juste après lui. Toute case d'où sa protéine atteint Kassbi est sous un danger de 104,4, au-dessus de ses PV. Avant (fiche 129), le rang
// « non mortel d'abord » du livre ne lui laissait que des tours 1 non mortels : il lançait un casque sur lui (combat réel), la protéine
// sur Kassbi (gain estimé 66,2, étape 100,6) était écartée. Depuis, la mort coûte `survival` × (1 000 + excès) au score : le profil des
// bulbes (survie 0) n'y perd rien, un soutien de Kassbi l'emporte. Fiche 146 (réécrit ; avant : la protéine) : le casque peut aller sur Kassbi
// (cibles 30) ; la perte attendue qu'il lui évite (danger 104,4 sur sa case, 3 coups, absolu 15 × 1,2 de résistance : 51,9 exposés au lieu de
// 104,4, × 0,5, sur 2 phases pesées 1 et 0,88 par la survie du bulbe lanceur) vaut 102,1 au poids `allyHeal` 2, plus que la protéine (66,2).
// Fiche 153 (réécrit ; avant : le casque) : chaque aide vaut son crédit à la part servie mesurée de sa sorte, rien d'observé dans ce rejeu : le
// casque 102,1 x 0,386 = 39,4 ; la protéine 66,2 x 0,587 = 38,9 dégâts au poids `allyBoost` 1,5, 58,4 : la protéine sur Kassbi. Fiche 321
// (réécrit) : au faisceau, la 2e phase du casque et le 2e tour de la protéine au poids de leur tour relatif au lancer (0,6) : la protéine
// 55,2 x 0,587 = 32,4, toujours sur Kassbi.
const fight = readFight("55133582")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const BULB = 2

test("fight 55133582, turn 2, bulb #2 (survival 0): a support of Kassbi (his protein) under a danger above its HP, no helmet on itself", async () => {
	const real = fight.turns.find((turn) => turn.entity === BULB && turn.round === 2)
	assert.match(real.lines.find((line) => line.startsWith("[Book] chosen")), /support:helmet/, "the fight cast the helmet")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")),
		tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55133582.json", import.meta.url), "utf8"))))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= 2; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined) continue
		const causes = causesOf(replay.state)
		const life = replay.state.entities.get(now.entity).life
		lines = []
		world.play(now.entity, ai)
		if (now.entity === BULB && now.round === 2) played = { causes, life, lines: [...lines] }
	}
	assert.ok(played !== null, "Kassbi summoned the bulb as in the fight: it plays turn 2")
	assert.deepEqual(played.causes, [], "turn 2 of the bulb starts from a certain state")
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen"))
	assert.ok(chosen !== undefined, "the bulb plays its book")
	assert.match(chosen, / ally boost:protein>#0 32\.4 x0\.59 /, `the protein on Kassbi: ${chosen}`)
	assert.doesNotMatch(chosen, /support:helmet/, "no helmet on itself")
	const danger = Number(/ danger ([\d.]+) /.exec(chosen)[1])
	assert.ok(danger >= played.life, `its final cell is lethal for it (${danger} >= ${played.life} HP): its profile pays nothing for it`)
})
