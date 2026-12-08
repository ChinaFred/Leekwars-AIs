import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 136, monde de combat. Combat 55167577 (J6.1, 64ad7bd, défaite d'éleveur : Kassbi #0 et Poireautecteur #1, soigneur, bandage de
// portée 6, 4 PM, sagesse 100, contre BulbiwanKenobi #2 et YodAil #3), rejoué comme le banc du dépôt (`scripts/bench/` : état reconstruit
// de `fight.json` archivé, vrai `turn()` de Kassbi et de son bulbe) avec le build testé (`dist/`). Chaque tour de Kassbi reçoit l'annonce de
// profil que Poireautecteur lui envoie (rejeu de Poireautecteur, build 64ad7bd : la même à chaque tour) ; les entités portent leur éleveur.
// Table des items : `data/items-55167577.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 1er décembre 2026). Kassbi finit ses tours 1 à 5 à 15, 17, 16, 14 et 12 cases de Poireautecteur ; au T6 il
// meurt. Avant la fiche 136, le faisceau ne simulait que mes bulbes après mon tour. Depuis : Poireautecteur est lu comme soigneur (bandage
// 25,5 x 2 = 51 PV, × 1,012 de critique espéré à son agilité 40 depuis la fiche 142 : 51,6, depuis sa zone) et son soin entre dans l'état suivant
// de toute étape finie à sa portée.
// Tour 2 (Kassbi à PV pleins, à 11 cases) : la fiche demandait « case finale à 10 cases ou moins, ou crédit visible dans une ligne du
// faisceau » ; aucun des deux (case 200 à 17 cases, tir de 270 dégâts) : à PV pleins rien n'est à soigner au tour joué, et les seules
// étapes du tour 2 simulé finies à sa portée (case 316) ne restent pas dans le faisceau. Tour 4 (588 PV manquants, à 14 cases) : le
// crédit est visible (enchaînements qui reviennent à sa portée en 328), la décision ne change pas.
// Part de la perte selon l'écart aux alliés (8 décembre 2026, `LossShare.ts`, réécrit) : au tour 2, la décision attendue n'est plus celle du
// combat. Kassbi est seul devant, à 17 cases de son soigneur : face à BulbiwanKenobi, sa perte attendue n'est plus partagée (fraction du duel
// ou presque, au lieu de la part moyenne à deux : sur la case 200, 431,1 d'exposition valent 213 PV au lieu de 164,5). Le tir de 270 dégâts en
// 200 (enchaînement 43,6) cède à un tir d'éclair depuis 267 suivi d'un recul en 320 (54 dégâts, exposition 229,9, perte attendue 110,2), dont
// l'enchaînement (72,8) revient au tour 2 simulé à la portée de Poireautecteur (case 428) : son soin y est crédité (48,5), ce que la fiche 136
// demandait pour ce tour. Tour 4 : décision du combat inchangée.
// Part devant seule (8 décembre 2026, `LossShare.ts`, réécrit : facteur 1 à hauteur et derrière, de 1 vers 2^0,4 devant) : même décision au tour
// 2 ; Kassbi, 16 cases devant son soigneur, compte la fraction du duel à 1 % près : perte attendue en 320 de 110,2 -> 114,4, et le soin de
// Poireautecteur crédité sur des PV simulés plus bas, 91,7 -> 97,0. Tour 4 inchangé.
const fight = readFight("55167577")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const PROFILE = ["kassbi-profile-1", 1, 0.5, 1, 0, 2, 2, 0.5, 1.25, 1, [0, 20, 0, 20]]

test("fight 55167577: Poireautecteur is read as an ally healer and its heal is credited to the chains that end within its reach (fiche 136)", async () => {
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")),
		tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55167577.json", import.meta.url), "utf8"))))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	Object.defineProperty(Object.getPrototypeOf(globalThis.Bulb.prototype), "farmerID", {
		configurable: true, get() { return replay.state.entities.get(this.id)?.farmer ?? null }
	})
	let box = []
	globalThis.Network.getMessages = () => box
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(kassbi.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	const played = new Map()
	for (let now = nextTurn(replay); now !== null && now.round <= 4; now = nextTurn(replay)) {
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		box = now.entity === kassbi.id ? [{ author: { id: 1 }, type: 13, params: PROFILE }] : []
		world.play(now.entity, ai)
		if (now.entity === kassbi.id) played.set(now.round, { causes, lines: [...lines] })
	}
	// Décision du combat, sans le score de l'étape : depuis la fiche 314, le repli du tour 4 (tir en 169, retour en 220) regagne aussi des pas
	// vers la zone du soin de Poireautecteur (score 74,9 -> 75,0, même décision).
	const decision = (line) => line?.replace(/ s -?[\d.]+( \(flee no shot -?[\d.]+\))?\]$/, "]")
	for (const round of [2, 4]) {
		const { causes, lines: own } = played.get(round) ?? assert.fail(`turn ${round} of Kassbi is replayed`)
		assert.deepEqual(causes, [], `turn ${round} starts from a certain state`)
		const real = fight.turns.find((entry) => entry.entity === kassbi.id && entry.round === round)
		const chosen = own.find((line) => line.startsWith("[Book] chosen"))
		const fought = decision(real.lines.find((line) => line.startsWith("[Book] chosen")))
		if (round === 2) {
			// Tour 2 : plus la décision du combat (tir en 200), mais le tir d'éclair depuis 267 et le recul en 320 (voir en tête).
			assert.equal(fought, "[Book] chosen: [200>200 double_gun+stalactite dmg 270.3 heal 0.0 danger 431.09999999999997]")
			assert.match(chosen, /^\[Book\] chosen: \[267>320 flash\* dmg 54\.0 heal 0\.0 danger 229\.92\d* s /, "turn 2: alone ahead, a flash and a retreat")
			const loss = own.find((line) => line.startsWith("[Book] danger by enemy at 320:"))
			assert.match(loss ?? "", /BulbiwanKenobi #2 leek 229\.9; danger 229\.9, exposed 229\.9, loss 114\.4$/, "turn 2: the loss ahead is not shared")
		} else assert.equal(decision(chosen), fought, `turn ${round}: the decision of the fight`)
		assert.ok(own.some((line) => /^\[Book\] ally healers \(chance [\d.]+\): Poireautecteur #1 bandage 51\.6 from \d+ cells$/.test(line)),
			own.filter((line) => line.startsWith("[Book]")).join("\n"))
	}
	const beam = played.get(4).lines.filter((line) => line.startsWith("[Book] beam"))
	assert.ok(beam.some((line) => / ally heal 48\.5$/.test(line)), `turn 4: the heal of a bandage (0.94 x 51.6) in the chains: ${beam.join("\n")}`)
	// Tour 2 : l'enchaînement retenu (recul en 320, puis case 428 à la portée de Poireautecteur) porte son soin ; ceux qui restent en 200, non.
	const early = played.get(2).lines.filter((line) => line.startsWith("[Book] beam"))
	// Fusion avec la version 40 (fiche 188) : la mise à mort du tour simulé 2 vaut `kill 0.79` et son étape est le monde raté (danger 105 au lieu
	// de 0) : mes PV simulés y baissent et le soin de Poireautecteur est crédité deux fois (48,5 -> 91,7) ; même décision au tour 2.
	assert.match(early[0] ?? "", /^\[Book\] beam [\d.]+: \[267>320 flash\* .*\] \[428>428 .* kill 0\.79\] .* ally heal 97\.0$/, `turn 2: the kept chain is healed: ${early.join("\n")}`)
	assert.ok(early.filter((line) => /: \[200>200 /.test(line)).length > 0 && early.filter((line) => /: \[200>200 /.test(line)).every((line) => !/ ally heal /.test(line)),
		"turn 2: the chains that stay ahead in 200 are not healed")
})
