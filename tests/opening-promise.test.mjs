import assert from "node:assert/strict"
import test from "node:test"

// Fiche 174 : promesse d'ouverture. Avant mon premier dégât du combat, mes dégâts promis au tour simulé 2 (k = 1) sans puce de saut prête à ce
// tour tenaient 0,357 de leur valeur, au lieu de 0,6 (`TURN_WEIGHTS[1]`) : l'étape compte ses termes attack et kill à `OPENING_SHOT_SHARE`
// (0,595 = 0,357 / 0,6). Saut prêt (recharge 0), autre tour simulé, ou après le premier dégât : rien ne change.
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BeamTypes.js")
const { OPENING_SHOT_SHARE, openingShareOf } = await import("../dist/Classes/Plannification/BeamFacts.js")
const { DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ActionHistory, HISTORY_TURNS } = await import("../dist/Classes/Context/StagnationTracker.js")

const jump = { id: 144, name: "jump" }
const bandage = { id: 3, name: "bandage" }
/** Catalogue réduit à ce que lit `openingShareOf` : le saut (indice 1 des recharges) et une autre puce. */
const env = { catalog: { leaps: [{ chip: jump }], chipIndex: new Map([[bandage, 0], [jump, 1]]) } }
const state = (jumpCooldown, opening = true) => ({ cooldowns: [0, jumpCooldown], ...(opening ? { opening } : {}) })

test("opening promise: share of the simulated turn 2 before my first damage, only without a ready leap", () => {
	assert.equal(OPENING_SHOT_SHARE, 0.595)
	assert.equal(TURN_WEIGHTS[1], 0.6, "the measured share 0.357 is 0.6 x 0.595")
	// Saut lancé au tour 1 (recharge 3, 2 au tour simulé 2) : la promesse compte à sa part tenue.
	assert.equal(openingShareOf(env, state(2), 1), OPENING_SHOT_SHARE)
	// Saut prêt : la marche est plus souple, la promesse tient (mesure : 1,07 [0,80 ; 1,36]).
	assert.equal(openingShareOf(env, state(0), 1), 1)
	// Après mon premier dégât (réel ou simulé), au tour 1 et au tour simulé 3 : entière.
	assert.equal(openingShareOf(env, state(2, false), 1), 1)
	assert.equal(openingShareOf(env, state(2), 0), 1)
	assert.equal(openingShareOf(env, state(2), 2), 1)
	// Sans puce de saut dans l'équipement : sa part tenue.
	assert.equal(openingShareOf({ catalog: { leaps: [], chipIndex: new Map() } }, state(0), 1), OPENING_SHOT_SHARE)
})

test("opening promise: the step score counts attack and kill at the share, the rest unchanged, and is exact without it", () => {
	const objective = objectiveOf(DEFAULT_PLAN_WEIGHTS)
	const w = DEFAULT_PLAN_WEIGHTS
	const outcome = { damage: 289.1, regained: 0, heal: 12, shield: 0, exposed: 455.7, progress: 3, shotProgress: 1, kills: false, won: false,
		tpSpent: 7, boostsCast: 1 }
	const whole = objective.score(outcome)
	assert.equal(objective.score({ ...outcome, share: 1 }), whole, "share 1: same bits")
	const opening = objective.score({ ...outcome, share: OPENING_SHOT_SHARE })
	assert.ok(Math.abs(whole - opening - w.attack * (1 - OPENING_SHOT_SHARE) * 289.1) < 1e-9, `${whole} -> ${opening}`)
	const killing = { ...outcome, kills: true, killed: 200 }
	const lost = objective.score(killing) - objective.score({ ...killing, share: OPENING_SHOT_SHARE })
	assert.ok(Math.abs(lost - (1 - OPENING_SHOT_SHARE) * (w.attack * 289.1 + w.kill * 200)) < 1e-9, `${lost}`)
})

test("opening promise: my history remembers the first damage dealt, beyond the turns it keeps", () => {
	const history = new ActionHistory()
	const me = { id: 1, tp: 10, mp: 4 }, enemy = { id: 2, life: 100 }
	const shot = (damage) => history.track(me, { name: "pistol" }, enemy, () => { me.tp -= 3; enemy.life -= damage; return 1 })
	history.begin(1, me, 0, 0)
	history.track(me, "move", null, () => { me.mp -= 2; return 2 })
	shot(0)
	assert.equal(history.struck, false, "a move or an absorbed shot is no damage")
	history.begin(2, me, 0, 0)
	shot(30)
	assert.equal(history.struck, true)
	for (let turn = 3; turn <= 3 + HISTORY_TURNS; turn++) history.begin(turn, me, 0, 0)
	assert.ok(history.records.every((record) => record.dealt === 0), "the damaging turn left the kept history")
	assert.equal(history.struck, true)
})
