import assert from "node:assert/strict"
import test from "node:test"

import { installGlobals } from "./helpers/turn-world.mjs"

// Demande de l'éleveur (21 décembre 2026) : nouveau mode de combat « Capture du drapeau » (mise à jour 3.07, type 8). Combats 56119235, 56130750,
// 56146573 (GrosPoivreau, 10 contre 10) : trois nuls en 64 tours, aucun drapeau déplacé, le drapeau adverse compté parmi les ennemis.
installGlobals()
const { isCaptureFlag } = await import("../dist/Classes/Context/FightMode.js")
const { aliveEnemies, isFlag, resetFlags } = await import("../dist/Classes/Context/Targets.js")
const { situationsOf, isTeamFight, resetSituationProfiles } = await import("../dist/Classes/SituationProfile.js")
const { bestCast, castsFrom, flagCasts, flagTools, playCaptureFlag, resetFlagAnnounce, stagingCell, zoneDistance } = await import("../dist/Brain/CaptureFlag.js")

// Grille 30 x 9 ; notre zone autour de (2,4), le drapeau adverse part du centre de la sienne, en (27,4).
function grid() {
	const cells = new Map()
	for (let x = 0; x < 30; x++) for (let y = 0; y < 9; y++) cells.set(`${x},${y}`, { id: y * 100 + x, x, y, empty: true, obstacle: false, entity: null })
	const at = (x, y) => cells.get(`${x},${y}`) ?? null
	const zone = [...cells.values()].filter((cell) => Math.abs(cell.x - 2) + Math.abs(cell.y - 4) <= 2)
	const place = (entity, x, y) => {
		if (entity.cell) { entity.cell.entity = null; entity.cell.empty = true }
		const cell = at(x, y)
		cell.entity = entity
		cell.empty = false
		entity.cell = cell
		return entity
	}
	const board = { cellAt: at, walkable: (cell) => !cell.obstacle, free: (cell) => !cell.obstacle && cell.entity === null }
	return { cells, at, zone, place, board }
}

const GRAPPLE = { id: 162, name: "grapple", cost: 3, minRange: 1, maxRange: 8, area: 13, launchType: 1, maxUses: 4, cooldown: 0, currentCooldown: 0, needsLos: true,
	features: [{ type: 46, minValue: 0, maxValue: 0, turns: 0, targets: 31 }] }
const GLOVE = { id: 163, name: "boxing_glove", cost: 3, minRange: 2, maxRange: 8, area: 13, launchType: 1, maxUses: 4, cooldown: 0, currentCooldown: 0, needsLos: true,
	features: [{ type: 51, minValue: 0, maxValue: 0, turns: 0, targets: 31 }] }
const INVERSION = { id: 68, name: "inversion", cost: 4, minRange: 1, maxRange: 14, area: 1, launchType: 1, maxUses: -1, cooldown: 4, currentCooldown: 0, needsLos: true,
	features: [{ type: 11, minValue: 0, maxValue: 0, turns: 0, targets: 31 }] }
const REPOTTING = { id: 157, name: "repotting", cost: 4, minRange: 1, maxRange: 14, area: 1, launchType: 7, maxUses: -1, cooldown: 2, currentCooldown: 0, needsLos: false,
	features: [{ type: 11, minValue: 0, maxValue: 0, turns: 0, targets: 22 }] }

const tool = (chip, kind) => ({ chip, kind, minRange: chip.minRange, maxRange: chip.maxRange, cost: chip.cost, uses: 4 })

test("capture du drapeau : type 8 (et 26, 27) ; les drapeaux ne sont ni ennemis ni poireaux, la situation est equipe puis drapeau", () => {
	const saved = { ...Fight }
	const enemyFlag = { id: 20, name: "flag", life: 1, maxLife: 1, summoned: false }
	const allyFlag = { id: 19, name: "flag", life: 1, maxLife: 1, summoned: false }
	const foe = { id: 5, name: "foe", life: 500, maxLife: 500, summoned: false }
	const me = { id: 1, name: "me", life: 500, maxLife: 500, summoned: false }
	try {
		for (const type of [8, 26, 27]) { Fight.type = type; assert.equal(isCaptureFlag(), true, `type ${type}`) }
		for (const type of [0, 2, 5, 6, undefined]) { Fight.type = type; assert.equal(isCaptureFlag(), false, `type ${type}`) }
		Fight.type = 8
		Fight.getAlliedFlag = () => allyFlag
		Fight.getEnemyFlag = () => enemyFlag
		Fight.getAliveEnemies = () => [foe, enemyFlag]
		Fight.getEnemies = () => [foe, enemyFlag]
		Fight.getAllies = () => [allyFlag]
		resetFlags()
		resetSituationProfiles()
		assert.equal(isFlag(enemyFlag), true)
		assert.equal(isFlag(allyFlag), true)
		assert.equal(isFlag(foe), false)
		assert.deepEqual(aliveEnemies().map((enemy) => enemy.id), [5])
		assert.equal(isTeamFight(), true)
		// Un poireau de chaque côté (le drapeau ne compte pas) : ni surnombre ni infériorité.
		assert.deepEqual(situationsOf(me), ["equipe", "drapeau"])
	} finally {
		for (const key of Object.keys(Fight)) delete Fight[key]
		Object.assign(Fight, saved)
		resetFlags()
		resetSituationProfiles()
	}
})

test("objets du drapeau : Grappin, Gant de boxe et Inversion ; ni le Rempotage (invocations alliées seulement) ni une puce en recharge", () => {
	const me = { chips: [GRAPPLE, GLOVE, INVERSION, REPOTTING, { ...INVERSION, id: 69, currentCooldown: 2 }] }
	assert.deepEqual(flagTools(me).map((found) => `${found.chip.name}:${found.kind}:${found.uses}`),
		["grapple:attract:4", "boxing_glove:push:4", "inversion:swap:1"])
})

test("Grappin : le drapeau glisse jusqu'à la case visée entre lui et moi ; un corps sur la ligne l'empêche", () => {
	const { at, zone, place, board } = grid()
	const flag = place({ id: 20 }, 12, 4)
	const casts = castsFrom(board, at(5, 4), 0, flag.cell, tool(GRAPPLE, "attract"), zone)
	// Cases visées de (6,4) à (11,4) ; la plus proche de notre zone est (6,4), à 2 cases de (4,4).
	assert.deepEqual(casts.map((cast) => cast.landing.x), [6, 7, 8, 9, 10, 11])
	assert.equal(bestCast(casts, zoneDistance(flag.cell, zone)).landing.x, 6)
	place({ id: 7 }, 9, 4)
	assert.deepEqual(castsFrom(board, at(5, 4), 0, flag.cell, tool(GRAPPLE, "attract"), zone), [])
	// Hors de portée (8) : rien.
	assert.deepEqual(castsFrom(board, at(3, 4), 0, flag.cell, tool(GRAPPLE, "attract"), zone), [])
})

test("Gant de boxe : poussée au-delà du drapeau, arrêtée devant un corps ; jamais de poussée qui l'éloigne de notre zone", () => {
	const { at, zone, place, board } = grid()
	const flag = place({ id: 20 }, 10, 4)
	const glove = tool(GLOVE, "push")
	// Moi derrière le drapeau, côté adverse, en (13,4) : cases visées (9,4) à (5,4) (portée 8).
	const casts = castsFrom(board, at(13, 4), 0, flag.cell, glove, zone)
	assert.deepEqual(casts.map((cast) => cast.landing.x), [9, 8, 7, 6, 5])
	place({ id: 7 }, 7, 4)
	const blocked = castsFrom(board, at(13, 4), 0, flag.cell, glove, zone)
	// La case du corps peut être visée (la vue s'arrête sur elle), le drapeau s'arrête juste avant.
	assert.deepEqual(blocked.map((cast) => [cast.target.x, cast.landing.x]), [[9, 9], [8, 8], [7, 8]])
	// Du côté de notre zone, la poussée l'éloigne : aucun lancer retenu.
	assert.equal(bestCast(castsFrom(board, at(6, 4), 0, flag.cell, glove, zone), zoneDistance(flag.cell, zone)), null)
})

test("Inversion depuis notre zone : capture (le drapeau prend ma case)", () => {
	const { at, zone, place, board } = grid()
	const flag = place({ id: 20 }, 16, 4)
	const swap = tool(INVERSION, "swap")
	const casts = flagCasts(board, at(6, 4), 3, 10, flag.cell, [swap], zone)
	const best = bestCast(casts, zoneDistance(flag.cell, zone))
	assert.equal(best.distance, 0)
	assert.equal(best.landing.id, best.from.id)
	assert.ok(best.from.x <= 4 && best.mpCost <= 3)
})

test("case d'appel : alignée avec le drapeau, du côté de notre zone pour le Grappin, la plus proche de moi", () => {
	const { at, zone, place, board } = grid()
	const flag = place({ id: 20 }, 27, 4)
	const goal = stagingCell(board, at(10, 3), flag.cell, [tool(GRAPPLE, "attract")], zone)
	assert.deepEqual([goal.x, goal.y], [19, 4])
	const pushGoal = stagingCell(board, at(10, 3), flag.cell, [tool(GLOVE, "push")], zone)
	// Le Gant se place derrière le drapeau, côté adverse (portée minimale 2).
	assert.deepEqual([pushGoal.x, pushGoal.y], [29, 4])
})

test("tour joué : deux Grappins de suite amènent le drapeau dans notre zone, capture", () => {
	const { at, zone, place } = grid()
	const saved = { ...Fight }
	const savedField = globalThis.Field
	const flag = place({ id: 20, name: "flag", life: 1 }, 18, 4)
	const used = []
	const me = place({
		id: 1, name: "me", mp: 10, tp: 12, chips: [GRAPPLE],
		moveToward(cell, mp) {
			const cost = Math.abs(this.cell.x - cell.x) + Math.abs(this.cell.y - cell.y)
			assert.ok(cost <= Math.min(mp, this.mp))
			place(this, cell.x, cell.y)
			this.mp -= cost
			return cost
		},
		useChipOnCell(chip, target) {
			// Attraction du moteur, ligne libre : le premier corps glisse jusqu'à la case visée.
			const dx = Math.sign(target.x - this.cell.x), dy = Math.sign(target.y - this.cell.y)
			let cell = at(this.cell.x + dx, this.cell.y + dy)
			while (cell.entity === null) cell = at(cell.x + dx, cell.y + dy)
			place(cell.entity, target.x, target.y)
			this.tp -= chip.cost
			used.push(`${chip.name}@${target.x}`)
			return 1
		}
	}, 9, 4)
	try {
		Fight.type = 8
		Fight.getEnemyFlag = () => flag
		Fight.getAlliedFlagZone = () => zone
		globalThis.Field = { cellFromXY: at }
		assert.equal(playCaptureFlag(me), true)
		assert.equal(zoneDistance(flag.cell, zone), 0, `drapeau en (${flag.cell.x},${flag.cell.y})`)
		assert.ok(used.length >= 2 && used.length <= 4, used.join(" "))
	} finally {
		for (const key of Object.keys(Fight)) delete Fight[key]
		Object.assign(Fight, saved)
		globalThis.Field = savedField
	}
})

test("hors Capture du drapeau, ou sans objet qui déplace le drapeau : rien", () => {
	const saved = { ...Fight }
	try {
		Fight.type = 2
		assert.equal(playCaptureFlag({ chips: [GRAPPLE] }), false)
		Fight.type = 8
		Fight.getEnemyFlag = () => ({ id: 20, cell: { id: 1, x: 1, y: 1 } })
		Fight.getAlliedFlagZone = () => [{ id: 2, x: 5, y: 5 }]
		const lines = []
		const savedLog = console.log
		console.log = (...args) => lines.push(args.join(" "))
		try {
			resetFlagAnnounce()
			assert.equal(playCaptureFlag({ chips: [] }), false)
			assert.equal(playCaptureFlag({ chips: [] }), false)
		} finally { console.log = savedLog }
		// Combat 56199297 : mode reconnu mais rien au journal ; une ligne par combat le dit désormais.
		assert.equal(lines.filter((line) => line.includes("[Flag] capture the flag") && line.includes("no grapple")).length, 1, lines.join("\n"))
	} finally {
		for (const key of Object.keys(Fight)) delete Fight[key]
		Object.assign(Fight, saved)
	}
})

// Combat 56477619 : l'adversaire a traîné notre drapeau hors de notre zone pendant six tours avant de le capturer ; au 6e tour j'étais à côté
// avec un Gant de boxe et je ne l'ai pas repoussé chez nous. Notre drapeau sorti de notre zone passe désormais avant le drapeau adverse.
function pusher(at, place, extra) {
	return {
		id: 1, name: "me", mp: 0, tp: 12, chips: [GLOVE],
		moveToward() { assert.fail("aucune marche attendue") },
		useChipOnCell(chip, target) {
			// Poussée du moteur : le premier corps sur la ligne glisse vers la case visée, jusqu'au premier obstacle ou corps.
			const dx = Math.sign(target.x - this.cell.x), dy = Math.sign(target.y - this.cell.y)
			let cell = at(this.cell.x + dx, this.cell.y + dy)
			while (cell.entity === null) cell = at(cell.x + dx, cell.y + dy)
			const body = cell.entity
			let next = at(body.cell.x + dx, body.cell.y + dy)
			while (body.cell.id !== target.id && next !== null && next.entity === null && !next.obstacle) {
				place(body, next.x, next.y)
				next = at(body.cell.x + dx, body.cell.y + dy)
			}
			this.tp -= chip.cost
			return 1
		},
		...extra
	}
}

function withFlagFight(at, zone, enemyFlag, alliedFlag, run) {
	const saved = { ...Fight }
	const savedField = globalThis.Field
	const lines = []
	const savedLog = console.log
	try {
		Fight.type = 8
		Fight.getEnemyFlag = () => enemyFlag
		Fight.getAlliedFlag = () => alliedFlag
		Fight.getAlliedFlagZone = () => zone
		globalThis.Field = { cellFromXY: at }
		resetFlagAnnounce()
		console.log = (...args) => lines.push(args.join(" "))
		run(lines)
	} finally {
		console.log = savedLog
		for (const key of Object.keys(Fight)) delete Fight[key]
		Object.assign(Fight, saved)
		globalThis.Field = savedField
	}
}

test("défense : notre drapeau sorti de notre zone, le Gant le repousse chez nous avant de s'occuper du drapeau adverse", () => {
	const { at, zone, place } = grid()
	const enemyFlag = place({ id: 20, name: "flag", life: 1 }, 27, 4)
	const alliedFlag = place({ id: 19, name: "flag", life: 1 }, 8, 4)
	const me = place(pusher(at, place), 12, 4)
	withFlagFight(at, zone, enemyFlag, alliedFlag, (lines) => {
		assert.equal(playCaptureFlag(me), true)
		assert.equal(zoneDistance(alliedFlag.cell, zone), 0, `notre drapeau en (${alliedFlag.cell.x},${alliedFlag.cell.y})`)
		assert.ok(lines.some((line) => line.includes("OUR flag") && line.includes("4 -> 0")), lines.join("\n"))
	})
})

test("défense : une capture du drapeau adverse passe encore avant notre drapeau à ramener", () => {
	const { at, zone, place } = grid()
	// Drapeau adverse juste devant notre zone, notre drapeau dehors : la poussée qui capture d'abord.
	const enemyFlag = place({ id: 20, name: "flag", life: 1 }, 6, 4)
	const alliedFlag = place({ id: 19, name: "flag", life: 1 }, 2, 8)
	const me = place(pusher(at, place), 9, 4)
	withFlagFight(at, zone, enemyFlag, alliedFlag, (lines) => {
		assert.equal(playCaptureFlag(me), true)
		assert.equal(zoneDistance(enemyFlag.cell, zone), 0)
		assert.ok(lines.some((line) => line.includes("CAPTURED")), lines.join("\n"))
	})
})

test("case d'appel à plus de deux tours de marche : je ne marche pas, le livre joue le tour entier", () => {
	const { at, zone, place } = grid()
	// Combat 56477619 : case d'appel du Gant à 16-23 cases ; la marche vidait mes PM avant le livre.
	const enemyFlag = place({ id: 20, name: "flag", life: 1 }, 27, 4)
	const alliedFlag = place({ id: 19, name: "flag", life: 1 }, 2, 4)
	const me = place(pusher(at, place, { mp: 5 }), 6, 4)
	withFlagFight(at, zone, enemyFlag, alliedFlag, (lines) => {
		assert.equal(playCaptureFlag(me), false)
		assert.equal(me.cell.x, 6)
		assert.ok(lines.some((line) => line.includes("no staging walk")), lines.join("\n"))
	})
})
