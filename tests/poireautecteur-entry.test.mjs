import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const poireautecteur = await import("../dist/Main/Poireautecteur_Book.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const alcoleek = await import("../dist/Main/Alcoleek_Book.js")
const psykedeleek = await import("../dist/Main/Psykedeleek_Book.js")
const grosPoivreau = await import("../dist/Main/GrosPoivreau_Book.js")
const poireaujectile = await import("../dist/Main/Poireaujectile_Book.js")
const opioleek = await import("../dist/Main/Opioleek_Book.js")
const poireaudige = await import("../dist/Main/Poireaudige_Book.js")
const {
	SPEECH_GREETINGS, SPEECH_LEEK_LIFE, SPEECH_POIREAUTECTEUR_LIFE, SPEECH_ALCOLEEK_LIFE, SPEECH_PSYKEDELEEK_LIFE, SPEECH_GROSPOIVREAU_LIFE,
	SPEECH_POIREAUJECTILE_LIFE, SPEECH_OPIOLEEK_LIFE, SPEECH_POIREAUDIGE_LIFE,
	lifeLinesOf
} = await import("../dist/Toolbox/Speeches.js")
const orders = await import("../dist/Team/TeamOrders.js")

// Tour complet : 2 tirs de 4 PT sur 10, il reste 2 PT pour le récit (2 `say` au plus par tour).
const play = (entry, turnNumber, meName) => {
	const said = []
	const world = makeTurnWorld({ turnNumber, meName, say: (message) => { said.push(message) } })
	captureLines(entry.turn)
	return { said, actions: world.actions }
}

test("Poireautecteur tells his own story, in order across turns, and Kassbi keeps his own story and cursor", () => {
	// Premier tour du processus : salutation (état de module partagé), puis la première ligne de son récit.
	const first = play(poireautecteur, 1, "Poireautecteur")
	assert.deepEqual(first.actions, ["shoot", "shoot"])
	assert.equal(first.said.length, 2)
	assert.ok(SPEECH_GREETINGS.includes(first.said[0]))
	assert.equal(first.said[1], SPEECH_POIREAUTECTEUR_LIFE[0])

	assert.deepEqual(play(poireautecteur, 2, "Poireautecteur").said, SPEECH_POIREAUTECTEUR_LIFE.slice(1, 2))
	// Kassbi commence son propre récit : les tours de Poireautecteur n'ont pas avancé son curseur.
	assert.deepEqual(play(kassbi, 3, "Kassbi").said, SPEECH_LEEK_LIFE.slice(0, 1))
	// Et le tour de Kassbi n'a pas avancé celui de Poireautecteur.
	assert.deepEqual(play(poireautecteur, 4, "Poireautecteur").said, SPEECH_POIREAUTECTEUR_LIFE.slice(2, 3))
})

// Combat test 55085719 : le poireau Kassbi jouait l'IA `Poireautecteur_Book` et disait le récit de Poireautecteur. Le récit suit
// le NOM du poireau, quel que soit le fichier d'IA qui le joue (échoue si le récit revient au fichier).
test("the story follows the leek's name, whichever AI file plays it", () => {
	assert.deepEqual(play(poireautecteur, 5, "Kassbi").said, SPEECH_LEEK_LIFE.slice(0, 1))
	assert.deepEqual(play(kassbi, 6, "Poireautecteur").said, SPEECH_POIREAUTECTEUR_LIFE.slice(0, 1))
	// Un nom inconnu (subalterne) dit le récit de Kassbi.
	assert.deepEqual(play(kassbi, 7, "Subalterne").said, SPEECH_LEEK_LIFE.slice(0, 1))
})

// Récits d'Alcoleek, de Psykedeleek et de GrosPoivreau (demande de l'éleveur) : chacun dit le sien, sous son IA ou une autre, quelle que
// soit la casse du nom ; un nom qui est aussi une propriété héritée d'un objet (`constructor`) reste un nom inconnu.
test("Alcoleek, Psykedeleek and GrosPoivreau tell their own stories, whatever the case of their name", () => {
	assert.deepEqual(play(alcoleek, 8, "Alcoleek").said, SPEECH_ALCOLEEK_LIFE.slice(0, 1))
	assert.deepEqual(play(psykedeleek, 9, "Psykedeleek").said, SPEECH_PSYKEDELEEK_LIFE.slice(0, 1))
	assert.deepEqual(play(grosPoivreau, 10, "GrosPoivreau").said, SPEECH_GROSPOIVREAU_LIFE.slice(0, 1))
	assert.deepEqual(play(kassbi, 11, "Grospoivreau").said, SPEECH_GROSPOIVREAU_LIFE.slice(0, 1))
	assert.equal(lifeLinesOf("ALCOLEEK"), SPEECH_ALCOLEEK_LIFE)
	assert.equal(lifeLinesOf("constructor"), SPEECH_LEEK_LIFE)
	// Longueur libre (tickets « répliques » de HQ) : au moins 24 lignes, toutes distinctes et non vides.
	for (const lines of [SPEECH_ALCOLEEK_LIFE, SPEECH_PSYKEDELEEK_LIFE, SPEECH_GROSPOIVREAU_LIFE]) {
		assert.ok(lines.length >= 24, `${lines.length} lignes`)
		assert.equal(new Set(lines).size, lines.length)
		for (const line of lines) assert.ok(typeof line === "string" && line.trim().length > 0)
	}
})

// Noms réels des poireaux sur le site (combats archivés) : « AIcoleek » et « PsyKeDiLeek », pas Alcoleek / Psykedeleek. Échoue si
// l'un de ces noms retombe sur le récit de Kassbi.
test("the real site names AIcoleek and PsyKeDiLeek tell their own stories", () => {
	assert.equal(lifeLinesOf("AIcoleek"), SPEECH_ALCOLEEK_LIFE)
	assert.equal(lifeLinesOf("PsyKeDiLeek"), SPEECH_PSYKEDELEEK_LIFE)
	assert.deepEqual(play(alcoleek, 12, "AIcoleek").said, SPEECH_ALCOLEEK_LIFE.slice(0, 1))
	assert.deepEqual(play(psykedeleek, 13, "PsyKeDiLeek").said, SPEECH_PSYKEDELEEK_LIFE.slice(0, 1))
})

// Poireaujectile (demande de l'éleveur, 11 décembre 2026) : son IA joue le tour et il dit son récit de tireur, sous son IA ou une autre.
// Échoue si son nom retombe sur le récit de Kassbi.
test("Poireaujectile plays his turn and tells his own story, whichever AI file plays him", () => {
	const turn = play(poireaujectile, 14, "Poireaujectile")
	assert.deepEqual(turn.actions, ["shoot", "shoot"])
	assert.deepEqual(turn.said, SPEECH_POIREAUJECTILE_LIFE.slice(0, 1))
	assert.deepEqual(play(kassbi, 15, "poireauJectile").said, SPEECH_POIREAUJECTILE_LIFE.slice(0, 1))
	assert.ok(SPEECH_POIREAUJECTILE_LIFE.length >= 24, `${SPEECH_POIREAUJECTILE_LIFE.length} lignes`)
	assert.equal(new Set(SPEECH_POIREAUJECTILE_LIFE).size, SPEECH_POIREAUJECTILE_LIFE.length)
	for (const line of SPEECH_POIREAUJECTILE_LIFE) assert.ok(line.trim().length > 0 && line.length <= 200)
})

// Opioleek (demande de l'éleveur, 13 décembre 2026) : son IA joue le tour et il dit son récit du pavot, sous son IA ou une autre.
// Échoue si son nom retombe sur le récit de Kassbi.
test("Opioleek plays his turn and tells his own story, whichever AI file plays him", () => {
	const turn = play(opioleek, 16, "Opioleek")
	assert.deepEqual(turn.actions, ["shoot", "shoot"])
	assert.deepEqual(turn.said, SPEECH_OPIOLEEK_LIFE.slice(0, 1))
	assert.deepEqual(play(kassbi, 17, "opioLeek").said, SPEECH_OPIOLEEK_LIFE.slice(0, 1))
	assert.ok(SPEECH_OPIOLEEK_LIFE.length >= 24, `${SPEECH_OPIOLEEK_LIFE.length} lignes`)
	assert.equal(new Set(SPEECH_OPIOLEEK_LIFE).size, SPEECH_OPIOLEEK_LIFE.length)
	for (const line of SPEECH_OPIOLEEK_LIFE) assert.ok(line.trim().length > 0 && line.length <= 200)
})

// Poireaudige (demande de l'éleveur, 20 décembre 2026) : son IA joue le tour et il dit son récit d'enfant prodige, sous son IA ou une autre.
// Échoue si son nom retombe sur le récit de Kassbi.
test("Poireaudige plays his turn and tells his own story, whichever AI file plays him", () => {
	const turn = play(poireaudige, 18, "Poireaudige")
	assert.deepEqual(turn.actions, ["shoot", "shoot"])
	assert.deepEqual(turn.said, SPEECH_POIREAUDIGE_LIFE.slice(0, 1))
	assert.deepEqual(play(kassbi, 19, "poireauDige").said, SPEECH_POIREAUDIGE_LIFE.slice(0, 1))
	assert.ok(SPEECH_POIREAUDIGE_LIFE.length >= 24, `${SPEECH_POIREAUDIGE_LIFE.length} lignes`)
	assert.equal(new Set(SPEECH_POIREAUDIGE_LIFE).size, SPEECH_POIREAUDIGE_LIFE.length)
	for (const line of SPEECH_POIREAUDIGE_LIFE) assert.ok(line.trim().length > 0 && line.length <= 200)
})

const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Puce de soin (effet HEAL = 2) : 25 à 35 PV (30 en moyenne), 3 PT, portée 0 à 4 ; `useChip` rend 30 PV (action `heal:#id`). */
function giveHeal(world) {
	const me = world.me
	me.chips = [{
		id: 300, name: "bandage", cost: 3, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
		features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }]
	}]
	me.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= me.tp &&
		distance(me.cell, target.cell) >= chip.minRange && distance(me.cell, target.cell) <= chip.maxRange
	me.useChip = (chip, target) => {
		world.actions.push(`heal:${target.id}`)
		me.tp -= chip.cost
		chip.currentCooldown = chip.cooldown
		target.life = Math.min(target.maxLife, target.life + 30)
		return 1
	}
}

// Poireautecteur soigneur, par ses seuls poids (allyHeal 2, selfHeal 1 depuis le 14 décembre 2026, avant 2 : 30 + 22,5 = 52,5 > 45, il se
// soigne encore ici ; Kassbi : 0,5). 10 PT : deux tirs (2 x 4 PT, 22,5 de
// dégâts moyens chacun) ou le soin (3 PT, 30 PV ; 200 PV manquants : crédit non plafonné) + un tir. Kassbi : 2 tirs = 45 >
// 0,5 x 30 + 22,5 = 37,5, il tire deux fois ; Poireautecteur : 2 x 30 + 22,5 = 82,5 > 45, il soigne puis tire (bascule à un poids
// de soin > 22,5 / 30 = 0,75). Pas de Kassbi parmi les alliés : chacun est chef (plus petit id) et planifie lui-même.
// Part de la perte selon l'écart (8 décembre 2026, `LossShare.ts`, réécrit) : avec l'allié en (5,7), à 7 cases de l'ennemi, moi en (5,5) à 5
// cases, les deux poireaux font d'abord un pas en (4,5) (portée 6 de l'arme, 3 cases de l'allié : mêmes lancers, même exposition de 3 PV, écart
// −1 au lieu de −2, perte attendue 0,8 au lieu de 1,1) ; seul (`self heal`), aucun pas, comme avant.
// Part devant seule (même jour, réécrit) : même pas (facteur 1 à l'écart −1, 1,064 à −2 : perte 1,1 au lieu de 1,2).
test("Poireautecteur heals himself or a wounded allied leek where Kassbi, same world, fires both shots", () => {
	const cases = [
		{ name: "self heal", options: {}, wound: (world) => { world.me.life = 100 }, patient: 1, step: [] },
		{
			name: "ally heal", wound: () => {}, patient: 4, step: ["move"],
			options: { ally: { id: 4, name: "Sub", life: 100, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] }, allyAt: [5, 7] }
		}
	]
	for (const { name, options, wound, patient, step } of cases) {
		for (const [entry, expected] of [[kassbi, ["shoot", "shoot"]], [poireautecteur, [`heal:${patient}`, "shoot"]]]) {
			orders.resetTeamOrders()
			const world = makeTurnWorld({ turnNumber: 4, ...options })
			wound(world)
			giveHeal(world)
			captureLines(entry.turn)
			assert.deepEqual(world.actions, [...step, ...expected], `${name}, ${entry === kassbi ? "Kassbi" : "Poireautecteur"}`)
		}
	}
})

// 14 décembre 2026 : en solo, un combat sur trois finissait en nul depuis la v53 (soin de soi à 2 points le PV, préféré au tir). Le soin de soi
// passe à normal (1), le soin d'allié reste prioritaire (2) : poids lus dans la source de l'entrée.
test("Poireautecteur profile: selfHeal normal, allyHeal prioritaire", async () => {
	const { readFile } = await import("node:fs/promises")
	const source = await readFile(new URL("../src/Main/Poireautecteur_Book.ts", import.meta.url), "utf8")
	assert.match(source, /selfHeal: SELF_HEAL\.normal,/)
	assert.match(source, /allyHeal: ALLY_HEAL\.prioritaire,/)
})

// Fiche 301, test E (sonde `v4-election.mjs`). Poireautecteur seul des nôtres, avec un poireau d'un autre éleveur d'`id` inférieur (#0).
// A (300 PV, bouclier absolu 30 : chaque tir de 20 à 25 y fait 0) est l'ennemi le plus proche de l'étranger ; B (40 PV) est tuable.
// Avant : l'étranger était élu chef, `follow leader #0: focus #2 (local rule), in reach: book targets it only`, 0 dégât. Maintenant :
// le chef est élu parmi nos poireaux, Poireautecteur est son propre chef et son livre choisit librement.
test("Poireautecteur alone of ours with a leek of another farmer: no stranger leads him, his book kills the weak enemy", () => {
	orders.resetTeamOrders()
	const stranger = { id: 0, name: "Zombizou", farmerID: 512, level: 300, life: 3000, maxLife: 3000, mp: 6, tp: 20, strength: 0, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: false, weapons: [], weapon: null }
	const world = makeTurnWorld({ turnNumber: 3, meName: "Poireautecteur", ally: stranger, allyAt: [9, 2], enemyAt: [10, 3], enemyName: "A" })
	const b = { id: 3, name: "B", level: 10, life: 40, maxLife: 300, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0, magic: 0,
		weapon: world.enemy.weapon, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const at = world.cell(8, 7)
	at.entity = b; at.empty = false; b.cell = at
	Object.assign(world.enemy, { absoluteShield: 30, effects: [{ type: 3, value: 30, turns: 3 }] })
	const foes = [world.enemy, b]
	Object.assign(globalThis.Fight, { getAliveEnemies: () => foes.filter((e) => e.life > 0), getEnemies: () => foes })
	world.me.useWeapon = function (target) {
		this.tp -= this.weapon.cost
		target.life -= Math.max(0, 22 - (target.absoluteShield ?? 0))
		world.actions.push(`shoot:${target.name}`)
		return 1
	}
	const lines = captureLines(poireautecteur.turn)
	const team = lines.filter((text) => text.startsWith("[Team]")).join("\n")
	assert.ok(lines.includes("[Team] role: leader (#1), leader #1"), team)
	assert.ok(!lines.some((text) => text.startsWith("[Team] follow leader")), team)
	assert.ok(b.life <= 0, `B killed: ${world.actions.join(",")}\n${team}`)
	assert.equal(world.enemy.life, 300, "no shot wasted on the shielded enemy")
})

// Tourelles d'équipe : leur nom en combat est celui du jeu (« turret »), pas le nôtre. Le récit est imposé par le fichier d'IA
// (`LeekProfile.tells`) : échoue si le récit revient au nom (elles diraient celui de Kassbi).
test("each turret tells the story of its own AI file, whatever the entity's name", async () => {
	const kassbiTurret = await import("../dist/Main/Tourelle_Kassbi.js")
	const kassbinetteTurret = await import("../dist/Main/Tourelle_Kassbinette.js")
	const speeches = await import("../dist/Toolbox/Speeches.js")
	assert.deepEqual(play(kassbiTurret, 40, "turret").said, speeches.SPEECH_TOURELLE_KASSBI_LIFE.slice(0, 1))
	assert.deepEqual(play(kassbinetteTurret, 41, "turret").said, speeches.SPEECH_TOURELLE_KASSBINETTE_LIFE.slice(0, 1))
	// Même sous le nom d'un de nos poireaux, et le curseur de chacune avance seul.
	assert.deepEqual(play(kassbiTurret, 42, "Opioleek").said, speeches.SPEECH_TOURELLE_KASSBI_LIFE.slice(1, 2))
	assert.notDeepEqual(speeches.SPEECH_TOURELLE_KASSBI_LIFE, speeches.SPEECH_TOURELLE_KASSBINETTE_LIFE)
})
