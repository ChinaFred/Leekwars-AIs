import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 130. Combat 55133604 (J5.1, ad5441b, combat d'éleveur : Kassbi et Poireautecteur), rejoué par le banc du dépôt (`scripts/bench/`, état
// reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et tours de ses bulbes, module partagé) avec le build testé (`dist/`). Table des
// items : `data/items-55133604.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 30 novembre 2026). `fight.json` ne garde pas les messages d'équipe : l'annonce de Poireautecteur (#1) est posée
// dans la boîte de Kassbi au tour 4. Au combat, Kassbi lance une protéine sur Poireautecteur (gain estimé 45,1 par le modèle de contact) et
// écarte trois étincelles (116,9) ; Poireautecteur ne tire pas de ses deux tours suivants. Avec une annonce sans dégâts prévus, la protéine
// sur lui vaut 0 : elle n'est plus une option.
const fight = readFight("55133604")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const POIREAUTECTEUR = fight.leeks.find((entry) => entry.name === "Poireautecteur").id
/** Poids de Poireautecteur (`Main/Poireautecteur_Book.ts`), puis ses dégâts prévus : rien à ses deux tours suivants (force 20). */
const ANNOUNCEMENT = ["kassbi-profile-1", 1, 0.5, 1, 0, 2, 2, 0.5, 1.25, 1, [0, 20, 0, 20]]

test("fight 55133604, turn 4 of Kassbi: Poireautecteur announces no damage, the protein on it is worth nothing (fiche 130)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 4)
	assert.match(real.lines.find((line) => line.startsWith("[Book] chosen")), /ally boost:protein>#1 /, "the fight boosted Poireautecteur")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")),
		tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55133604.json", import.meta.url), "utf8"))))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	// Le simulacre du banc n'expose pas l'éleveur d'une entité (`Entity.farmerID`, que `fight.json` donne) : sans lui, Poireautecteur n'est pas
	// « à nous » (`TeamRoles.isOurs`) et son annonce n'est pas lue. Posé ici sur la classe des entités du monde (`Bulb` en hérite).
	Object.defineProperty(Object.getPrototypeOf(globalThis.Bulb.prototype), "farmerID", {
		configurable: true, get() { return replay.state.entities.get(this.id)?.farmer ?? null }
	})
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= 4; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined) continue
		const fourth = now.entity === leek.id && now.round === 4
		globalThis.Network.getMessages = () => fourth ? [{ author: { id: POIREAUTECTEUR }, type: 13, params: ANNOUNCEMENT }] : []
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (fourth) played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null, "Kassbi plays turn 4")
	assert.deepEqual(played.causes, [], "turn 4 starts from a certain state")
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen"))
	assert.doesNotMatch(chosen, /ally boost:[a-z_]+>#1 /, `no boost on Poireautecteur: ${chosen}`)
	assert.ok(Number(/ dmg ([\d.]+) /.exec(chosen)[1]) > 0, `Kassbi fires instead: ${chosen}`)
})
