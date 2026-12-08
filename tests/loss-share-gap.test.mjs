import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// Part de la perte selon l'écart aux alliés (8 décembre 2026, `Classes/Context/LossShare.ts`). En équipe, la fraction de perte d'un ennemi ne
// dépendait que du nombre de poireaux (`n^-0,4`) : sur l'archive, subi / prévu 1,33 devant ses alliés et 0,25 derrière. Elle suit maintenant
// l'écart = ma distance à l'ennemi − celle de mon poireau allié le plus proche de lui : `lossShare(écart)`, 1 loin devant (le duel), 0 loin
// derrière. Le même facteur multiplie l'exposition annoncée à l'apprentissage. Sans allié poireau vivant : rien ne change.
installGlobals()
const { turn } = await import("../dist/Main/Kassbi_Book.js")
const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
const { resetTeamOrders } = await import("../dist/Team/TeamOrders.js")
const { LOSS_FIRE_SHARE, LOSS_HIT_SHARE, LOSS_TEAM_EXPONENT } = await import("../dist/Classes/Context/EnemyProfile.js")
const { LOSS_GAP_CENTER, LOSS_GAP_WIDTH, cellShareOf, lossShare, teamShareOf } = await import("../dist/Classes/Context/LossShare.js")

const DUEL = LOSS_FIRE_SHARE * LOSS_HIT_SHARE
const leek = (life = 300) => ({ id: 4, name: "Sub", life, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] })
/** Arme de l'ennemi : 20 dégâts, 3 PT (3 tirs à ses 10 PT), portée 0 à 6 : 60 PV d'exposition sur ma case, à 5 cases de lui. */
const enemyWeapon = { id: 91, name: "enemy rifle", cost: 3, minRange: 0, maxRange: 6, needsLos: false, features: [{ type: 1, minValue: 20, maxValue: 20 }] }

/**
 * Kassbi (#1) en (5,5), sans PM (sa case finale est sa case), l'ennemi `enemyId` en (10,5), à 5 cases ; `allyAt` : case de l'allié `ally`.
 * Rend l'exposition et la perte attendue de la ligne `[Book] danger by enemy` du tour, et l'annonce de fin de tour.
 */
function play({ enemyId, ally = null, allyAt = [5, 7], turnNumber = 1, life = 300 }) {
	resetTeamOrders()
	const world = makeTurnWorld({ turnNumber, meName: "Kassbi", enemyId, enemyWeapon, ally, allyAt })
	world.me.mp = 0
	world.me.life = life
	const lines = captureLines(turn)
	const read = /danger ([\d.]+), exposed ([\d.]+), loss ([\d.]+)$/.exec(lines.find((line) => line.startsWith("[Book] danger by enemy")) ?? "")
	assert.ok(read !== null, lines.join("\n"))
	assert.deepEqual([world.me.cell.x, world.me.cell.y], [5, 5], "no MP: the final cell is my cell")
	return { world, lines, exposed: Number(read[2]), loss: Number(read[3]), announced: enemyMemory.getProfile(enemyId).announced }
}

test("lossShare: smooth, decreasing in the gap, 1 far ahead (the duel), 0 far behind, a half at its centre", () => {
	assert.equal(lossShare(LOSS_GAP_CENTER), 0.5)
	for (let gap = -30; gap < 30; gap++) {
		assert.ok(lossShare(gap + 1) < lossShare(gap), `gap ${gap}`)
		assert.ok(lossShare(gap) > 0 && lossShare(gap) < 1, `gap ${gap}`)
		// Lisse : aucune marche d'une case à l'autre (pente maximale au centre : 1 / (2 × largeur) par case).
		assert.ok(lossShare(gap) - lossShare(gap + 1) <= 1 / (2 * LOSS_GAP_WIDTH) + 1e-12, `gap ${gap}`)
	}
	assert.ok(lossShare(-30) > 0.98 && lossShare(30) < 0.02)
})

test("teamShareOf: no living allied leek, no factor; otherwise the share of the gap over the mean share of a leek among n", () => {
	assert.equal(teamShareOf([]), null)
	assert.equal(teamShareOf([{ id: 4, life: 0, cell: { id: 1, x: 0, y: 0 } }]), null, "a dead ally: the sole survivor plays the duel")
	const near = { id: 4, life: 100, cell: { id: 1, x: 8, y: 5 } }
	const far = { id: 5, life: 100, cell: { id: 2, x: 0, y: 5 } }
	const share = teamShareOf([near, far])
	// Ennemi en (10,5) : l'allié le plus proche de lui est à 2 cases. Moi en (5,5), à 5 cases : écart 3 ; en (9,5) : écart −1.
	assert.ok(Math.abs(share(5, 5, 10, 5) - lossShare(3) * 3 ** LOSS_TEAM_EXPONENT) < 1e-12)
	assert.ok(Math.abs(share(9, 5, 10, 5) - lossShare(-1) * 3 ** LOSS_TEAM_EXPONENT) < 1e-12)
	// Par ennemi : face à un ennemi en (-3,5), l'allié le plus proche est l'autre (3 cases) ; moi en (5,5), à 8 cases : écart 5.
	assert.ok(Math.abs(share(5, 5, -3, 5) - lossShare(5) * 3 ** LOSS_TEAM_EXPONENT) < 1e-12)
})

test("cellShareOf: the enemy is read at its cell of the state, else at its real cell; an ally's cell keeps the mean share", () => {
	assert.equal(cellShareOf([], () => undefined), null)
	const ally = { id: 4, life: 100, cell: { id: 77, x: 8, y: 5 } }
	const at = cellShareOf([ally], (id) => id === 3 ? { x: 10, y: 5 } : undefined)
	const mine = { id: 5, x: 5, y: 5 }
	const scale = 2 ** LOSS_TEAM_EXPONENT
	assert.ok(Math.abs(at(mine, 3, []) - lossShare(3) * scale) < 1e-12, "real cell")
	// L'état l'a déplacé en (6,5) : à 1 case de moi, à 2 de l'allié : écart −1.
	assert.ok(Math.abs(at(mine, 3, [{ enemy: { id: 3 }, cell: { x: 6, y: 5 } }]) - lossShare(-1) * scale) < 1e-12, "cell of the state")
	assert.equal(at(mine, 9, []), 1, "unknown enemy: the mean share")
	assert.equal(at(ally.cell, 3, []), 1, "the danger an ally runs on its own cell (fiche 146) keeps the mean share")
})

test("same exposure, the expected loss is lower behind an allied leek than ahead of it", () => {
	const solo = play({ enemyId: 21 })
	// Allié en (8,5), à 2 cases de l'ennemi : je suis 3 cases derrière. Allié en (0,5), à 10 cases : je suis 5 cases devant.
	const behind = play({ enemyId: 22, ally: leek(), allyAt: [8, 5] })
	const ahead = play({ enemyId: 23, ally: leek(), allyAt: [0, 5] })
	assert.equal(solo.exposed, 60)
	assert.deepEqual([behind.exposed, ahead.exposed], [60, 60], "same cell, same enemy: same exposure")
	const mean = DUEL * 2 ** -LOSS_TEAM_EXPONENT
	assert.ok(Math.abs(behind.loss - 60 * mean * lossShare(3) * 2 ** LOSS_TEAM_EXPONENT) <= 0.05, `behind: ${behind.loss}`)
	assert.ok(Math.abs(ahead.loss - 60 * mean * lossShare(-5) * 2 ** LOSS_TEAM_EXPONENT) <= 0.05, `ahead: ${ahead.loss}`)
	// Avant : 60 × 0,381 = 22,9 dans les deux mondes.
	assert.ok(behind.loss < 60 * mean - 5 && ahead.loss > 60 * mean + 2, `behind ${behind.loss}, ahead ${ahead.loss}, mean share ${(60 * mean).toFixed(1)}`)
	assert.ok(ahead.loss < solo.loss, "ahead of my ally, never more than alone")
})

test("alone, or the sole survivor of my team: the fraction of the duel, the announcement and the loss of before", () => {
	const solo = play({ enemyId: 31 })
	assert.equal(solo.announced, 60)
	assert.equal(solo.loss, Number((60 * DUEL).toFixed(1)))
	assert.equal(enemyMemory.lossFraction(31, 1), DUEL, "to the bit")
	// Phase adverse apprise : annonce et fraction comme avant (rapport en PV, fiche 221).
	const next = play({ enemyId: 31, turnNumber: 2, life: 300 - 45 })
	const profile = enemyMemory.getProfile(31)
	assert.deepEqual([profile.lossTaken, profile.lossAnnounced], [45, 60])
	assert.equal(enemyMemory.lossFraction(31, 1), (45 + 1000 * DUEL) / (60 + 1000))
	assert.equal(next.loss, Number((60 * (45 + 1000 * DUEL) / 1060).toFixed(1)))
	const survivor = play({ enemyId: 32, ally: leek(0), allyAt: [8, 5] })
	assert.equal(survivor.announced, 60, "a dead ally changes nothing")
	assert.equal(survivor.loss, solo.loss)
})

test("learning follows the share applied: an enemy that takes exactly what the book expected keeps its fraction, behind as ahead", () => {
	const mean = DUEL * 2 ** -LOSS_TEAM_EXPONENT
	for (const [enemyId, allyAt, gap] of [[41, [8, 5], 3], [42, [0, 5], -5]]) {
		const factor = lossShare(gap) * 2 ** LOSS_TEAM_EXPONENT
		const first = play({ enemyId, ally: leek(), allyAt })
		// L'annonce porte le facteur de ma part : 60 PV d'exposition comptent pour 60 × facteur.
		assert.ok(Math.abs(first.announced - 60 * factor) < 1e-9, `gap ${gap}: announced ${first.announced}`)
		// Il me prend exactement la perte prévue (fraction moyenne × facteur × exposition).
		const expected = 60 * mean * factor
		play({ enemyId, ally: leek(), allyAt, turnNumber: 2, life: 300 - expected })
		const profile = enemyMemory.getProfile(enemyId)
		assert.ok(Math.abs(profile.lossTaken - expected) < 1e-9 && Math.abs(profile.lossAnnounced - 60 * factor) < 1e-9)
		// Sans le facteur dans l'annonce (60 PV annoncés), la fraction apprise dériverait : vers le bas derrière, vers le haut devant.
		assert.ok(Math.abs(enemyMemory.lossFraction(enemyId, 2) - mean) < 1e-12, `gap ${gap}: ${enemyMemory.lossFraction(enemyId, 2)} against ${mean}`)
	}
})
