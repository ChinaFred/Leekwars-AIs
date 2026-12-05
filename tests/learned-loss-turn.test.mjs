import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const { turn } = await import("../dist/Main/Kassbi_Book.js")
const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
const { LOSS_FIRE_SHARE, LOSS_FIRE_WEIGHT, LOSS_HIT_SHARE, LOSS_HIT_WEIGHT } = await import("../dist/Classes/Context/EnemyProfile.js")

// Fiche 116, passe 2 : le tour de Kassbi apprend la perte attendue de chaque ennemi pendant le combat. À la fin du tour 1, l'ennemi (pistolet
// de portée 0 à 6, 1 dégât, 3 PT : 3 coups) annonce 3 PV sur ma case finale ; au début du tour 2, j'en ai perdu 3 : sa phase est comptée, un
// tir à toute son exposition, et sa fraction quitte l'a priori du duel (0,5). Le livre du tour 2 la lit : la ligne `[Book] danger by enemy`
// donne la perte attendue de la case finale à cette fraction.
test("turn: the loss of the enemy phase is learned at my next turn start and read by the book", () => {
	const first = makeTurnWorld({ turnNumber: 1 })
	const before = captureLines(turn)
	const announced = enemyMemory.getProfile(first.enemy.id).announced
	assert.ok(announced > 0, before.join("\n"))
	const second = makeTurnWorld({ turnNumber: 2 })
	second.me.life = first.me.life - announced
	const lines = captureLines(turn)
	const profile = enemyMemory.getProfile(second.enemy.id)
	assert.deepEqual([profile.lossPhases, profile.lossHits, profile.lossTaken, profile.lossExposed], [1, 1, announced, announced])
	const fraction = (LOSS_FIRE_SHARE + (1 - LOSS_FIRE_SHARE) / (LOSS_FIRE_WEIGHT + 1)) * (LOSS_HIT_SHARE + (1 - LOSS_HIT_SHARE) / (LOSS_HIT_WEIGHT + 1))
	assert.ok(Math.abs(enemyMemory.lossFraction(second.enemy.id, 1) - fraction) < 1e-12)
	const losses = lines.find((line) => line.startsWith("[EnemyMemory] losses since my turn:"))
	assert.equal(losses, `[EnemyMemory] losses since my turn: ${announced} HP (old poison 0); enemy #2 announced ${announced.toFixed(1)} share ` +
		`${announced.toFixed(1)} fraction ${fraction.toFixed(3)}`)
	const danger = lines.find((line) => line.startsWith("[Book] danger by enemy"))
	const read = /exposed ([\d.]+), loss ([\d.]+)$/.exec(danger)
	assert.ok(read !== null, danger)
	assert.ok(Number(read[1]) > 0 && Math.abs(Number(read[2]) - fraction * Number(read[1])) <= 0.06, danger)
})

// Fiche 221, piste 1, sur des tours joués : mon bulbe joue juste après moi, dans mon module ; à la fin de son tour il note mes PV
// (`EnemyMemory.afterBulbTurn`). Ici je finis le tour 1 à 200 / 300 PV, mon bulbe me rend 40 (posé dans le monde de son tour), puis l'ennemi
// (#7) me retire son annonce : PV nets perdus max(0, annonce − 40) = 0, mais sa part est son annonce entière (perte d'avant le soin du bulbe).
test("turn: my bulb's heal on me during its turn is added back to the loss of the enemy phase (fiche 221)", async () => {
	const { playBulbTurn } = await import("../dist/Team/BulbTurn.js")
	const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
	const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
	const first = makeTurnWorld({ turnNumber: 1, enemyId: 7 })
	first.me.life = 200
	captureLines(turn)
	const announced = enemyMemory.getProfile(7).announced
	assert.ok(announced > 0 && announced < 40, `announced ${announced}`)
	const kassbi = { id: 1, name: "me", life: 240, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const bulb = makeTurnWorld({ turnNumber: 1, meName: "bulb", enemyId: 7, ally: kassbi, allyAt: [5, 6] })
	bulb.me.id = 9
	bulb.me.summoned = true
	captureLines(() => playBulbTurn(new LeekProfile(BULB_WEIGHTS)))
	const second = makeTurnWorld({ turnNumber: 2, enemyId: 7 })
	second.me.life = 240 - announced
	const lines = captureLines(turn)
	const losses = lines.find((line) => line.startsWith("[EnemyMemory] losses since my turn:"))
	assert.ok(losses !== undefined, lines.join("\n"))
	assert.ok(losses.startsWith(`[EnemyMemory] losses since my turn: 0 HP (old poison 0, healed 40); enemy #7 announced ${announced.toFixed(1)} ` +
		`share ${announced.toFixed(1)} fraction `), losses)
	assert.equal(enemyMemory.getProfile(7).lossTaken, announced)
})
