import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, makeTurnWorld } from "./helpers/turn-world.mjs"

// Fiche 153 : le crédit d'une aide lancée sur une entité de mon camp (bouclier, boost de PT, de force ou d'agilité) est multiplié par la part
// qui la sert vraiment, apprise par sorte d'aide et par entité (`AidShare.ts`) ; sans observation, l'a priori mesuré sur J9 et J9.2. Effets aux
// identifiants officiels (table du moteur, `StatEffects.ts`) : ABSOLUTE_SHIELD 6, BUFF_STRENGTH 3, BUFF_TP 8.
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
globalThis.Fight = { turn: 5, getAliveEnemies: () => [] }
const aid = await import("../dist/Classes/Context/AidShare.js")
const { guardCredit, guardDangerOf } = await import("../dist/Classes/Plannification/AllyGuard.js")
const { guardFactsOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { BULB_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")

const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)
const NO_STATS = { wisdom: 0, resistance: 0, science: 0, agility: 0 }
const BULB = objectiveOf(BULB_WEIGHTS)
const care = (fields) => ({ heal: 0, rawHeal: 0, ticks: [], vitality: 0, nova: 0, absolute: 0, rawAbsolute: 0, relative: 0, rawRelative: 0, turns: 0, ...fields })
const helmet = { chip: { id: 21, name: "helmet", features: [{ type: 6, minValue: 15, maxValue: 15, turns: 2 }] }, care: care({ absolute: 15, turns: 2 }), stacks: false, locked: false }
/** Trois coups de 40 sur la case de l'allié (un ennemi, danger 120). */
const threeHits = () => guardDangerOf([{ enemyId: 2, damage: 120, hits: [{ amount: 40, count: 3, shielded: true }] }], undefined)
/** Kassbi (#1), sous le casque d'un de ses bulbes (#9), d'une autre puce que celle qu'on lui relance. */
const kassbi = () => ({ id: 1, name: "Kassbi", life: 300, maxLife: 300, effects: [{ type: 6, value: 15, turns: 1, caster: 9, item: 99 }] })
/** Allié armé (#4) : 30 par tir pour 4 PT, sans limite d'usage : 2 PT de plus lui donnent un 3e tir à 12 PT. */
const gun = { id: 91, name: "gun", cost: 4, minRange: 1, maxRange: 7, needsLos: false, maxUses: -1, features: [{ type: 1, minValue: 30, maxValue: 30 }] }
const ally = (effects = []) => ({ id: 4, name: "Sub", life: 300, maxLife: 300, tp: 10, mp: 3, strength: 100, agility: 0, weapons: [gun], chips: [],
	effects, launchedEffects: [], cell: { id: 1, x: 5, y: 7 } })
const motivation = { id: 31, name: "motivation", features: [{ type: 8, minValue: 2, maxValue: 2, turns: 2 }] }
const protein = { id: 32, name: "protein", features: [{ type: 3, minValue: 80, maxValue: 80, turns: 2 }] }
const tpBoost = [{ chip: motivation, stat: "tp", gain: 2, turns: 2, cost: 4 }]
const LEEK_CASTER = { bulb: false }

function fresh() {
	aid.resetAidShare()
	support.resetAllyTp()
	support.resetPlannedDamage()
	globalThis.Fight = { turn: 5, getAliveEnemies: () => [] }
}

test("prior: without observation, each kind of aid is worth its measured share", () => {
	fresh()
	assert.deepEqual(aid.aidServedOf(null), { guard: aid.GUARD_SHARE, tp: aid.TP_SHARE, damage: aid.DAMAGE_SHARE })
	assert.deepEqual(aid.aidServed(42), { guard: 0.386, tp: 0.338, damage: 0.587 })
	assert.equal(aid.aidRecordOf(42), null)
})

// Échoue avant la fiche 153 : la protection d'un poireau valait toute la perte évitée, quoi qu'il en soit des casques précédents (J9.2 : 65 % des
// casques de bulbe sur un poireau n'ont arrêté aucun coup).
test("fiche 153: five helmets observed with no hit taken: the credit of the next one drops", () => {
	fresh()
	const target = kassbi()
	const full = guardCredit(helmet, { life: target.life, shields: guardFactsOf(target, target, BULB, []).shields }, threeHits(), NO_STATS, BULB, true)
	assert.ok(full > 0)
	const before = guardCredit(helmet, guardFactsOf(target, target, BULB, []), threeHits(), NO_STATS, BULB, true)
	near(before, full * aid.GUARD_SHARE, "prior: the measured share of a guard")
	for (let i = 0; i < 5; i++) aid.observeAidPhase(target, 0)
	assert.deepEqual({ ...aid.aidRecordOf(1) }, { guardPhases: 5, guardHits: 0, damageTurns: 0, damageDealt: 0, tpTurns: 0, tpGiven: 0, tpSpent: 0 })
	const after = guardCredit(helmet, guardFactsOf(target, target, BULB, []), threeHits(), NO_STATS, BULB, true)
	assert.ok(after < before, `${after} < ${before}`)
	// Part touchée apprise : (8 x 0,222 + 0) / (8 + 5) au lieu de 0,222 : le crédit perd 5 / 13.
	near(after, before * 8 / 13)
})

test("a hit under the shield of another raises the share; my own shield or no shield is not a guard window", () => {
	fresh()
	aid.observeAidPhase({ id: 1, effects: [{ type: 6, value: 15, turns: 1, caster: 1 }] }, 40)
	aid.observeAidPhase({ id: 1, effects: [] }, 40)
	assert.equal(aid.aidRecordOf(1), null, "no shield of another: nothing observed")
	aid.observeAidPhase(kassbi(), 40)
	near(aid.aidServed(1).guard, aid.GUARD_SHARE * (8 * aid.GUARD_HIT_SHARE + 1) / (aid.GUARD_HIT_SHARE * 9))
	assert.ok(aid.aidServed(1).guard > aid.GUARD_SHARE)
})

// Échoue avant la fiche 153 : un boost de PT valait tout le gain de dégâts modélisé (J9.2 : 92 % des PT donnés à Poireautecteur jamais dépensés).
/** Ses deux prochains tours annoncés : 60 de dégâts chacun (2 tirs) ; 2 PT de plus en font 3 (rapport 1,5). */
const announce = () => support.notePlannedDamage(4, [{ damage: 60, strength: 100 }, { damage: 60, strength: 100 }], true)

test("fiche 153: a PT boost given to an ally who does not spend its PT: its credit drops", () => {
	fresh()
	announce()
	const target = ally()
	const full = support.allyBoostValue(target, tpBoost, LEEK_CASTER)
	near(full, 2 * 60 * 0.5, "2 PT more: a 3rd shot on each of its 2 covered turns")
	near(support.allyBoostValue(target, tpBoost, LEEK_CASTER, aid.aidServed(4)), full * aid.TP_SHARE, "prior")
	// Deux tours sous mon boost, à 12 PT dont 10 puis 9 employés : les 2 PT du boost jamais dépensés.
	const boosted = ally([{ type: 8, value: 2, turns: 2, caster: 1 }])
	aid.observeAidTurn(boosted, 12, 10, 60)
	aid.observeAidTurn(boosted, 12, 9, 60)
	assert.deepEqual({ ...aid.aidRecordOf(4) }, { guardPhases: 0, guardHits: 0, damageTurns: 0, damageDealt: 0, tpTurns: 2, tpGiven: 4, tpSpent: 0 })
	const share = aid.aidServed(4).tp
	near(share, aid.TP_SHARE + 2 * (0 - aid.TP_SHARE) / (aid.TP_WEIGHT + 2))
	near(support.allyBoostValue(target, tpBoost, LEEK_CASTER, aid.aidServed(4)), full * share)
	assert.ok(share < aid.TP_SHARE)
})

test("guard: an ally who spends every PT of the boost never falls under the prior and tends to 1; the full credit leaves the model unchanged", () => {
	fresh()
	announce()
	const boosted = ally([{ type: 8, value: 2, turns: 2, caster: 1 }])
	let last = aid.aidServed(4).tp
	for (let n = 1; n <= 12; n++) {
		aid.observeAidTurn(boosted, 12, 12, 90)
		const share = aid.aidServed(4).tp
		near(share, aid.TP_SHARE + n * (1 - aid.TP_SHARE) / (aid.TP_WEIGHT + n))
		assert.ok(share > last && share < 1, `${n}: ${share}`)
		last = share
	}
	assert.ok(last > 0.9, `${last}`)
	const full = support.allyBoostValue(ally(), tpBoost, LEEK_CASTER)
	assert.ok(full > 0)
	assert.equal(support.allyBoostValue(ally(), tpBoost, LEEK_CASTER, aid.FULL_SERVICE), full, "the model alone: same value, bit for bit")
	near(support.allyBoostValue(ally(), tpBoost, LEEK_CASTER, aid.aidServed(4)), full * last)
})

test("damage boost of another: a covered turn without damage dealt lowers the share, one with damage raises it", () => {
	fresh()
	const target = { id: 1, effects: [{ type: 3, value: 80, turns: 2, caster: 9 }] }
	aid.observeAidTurn(target, 10, 10, 0)
	near(aid.aidServed(1).damage, aid.DAMAGE_SHARE * (8 * aid.DAMAGE_TURN_SHARE) / (aid.DAMAGE_TURN_SHARE * 9))
	aid.observeAidTurn(target, 10, 10, 50)
	aid.observeAidTurn(target, 10, 10, 50)
	near(aid.aidServed(1).damage, aid.DAMAGE_SHARE * (8 * aid.DAMAGE_TURN_SHARE + 2) / (aid.DAMAGE_TURN_SHARE * 11))
	assert.equal(aid.aidRecordOf(1).tpTurns, 0, "no PT boost: no PT window")
})

test("a boost with PT and strength: each part at its own share, exactly (a x b - 1 = (a - 1) + a x (b - 1))", () => {
	fresh()
	const target = ally()
	const both = [{ chip: protein, stat: "tp", gain: 2, turns: 2, cost: 4 }, { chip: protein, stat: "strength", gain: 80, turns: 2, cost: 4 }]
	const served = { guard: 1, tp: 0.25, damage: 0.5 }
	// Dégâts annoncés (deux tours) puis modèle de contact (sans annonce, ennemi au contact).
	const planned = [{ damage: 180, strength: 100 }, { damage: 90, strength: 100 }]
	const fullBoth = support.allyBoostGain(target, both, LEEK_CASTER, planned, true)
	const fullTp = support.allyBoostGain(target, [both[0]], LEEK_CASTER, planned, true)
	assert.ok(fullTp > 0 && fullBoth > fullTp)
	near(support.allyBoostGain(target, both, LEEK_CASTER, planned, true, served), 0.25 * fullTp + 0.5 * (fullBoth - fullTp), "announced turns")
	const enemy = { id: 2, name: "enemy", life: 300, mp: 3, cell: { id: 2, x: 10, y: 5 } }
	globalThis.Fight = { turn: 5, getAliveEnemies: () => [enemy] }
	const contactBoth = support.allyBoostGain(target, both, LEEK_CASTER)
	const contactTp = support.allyBoostGain(target, [both[0]], LEEK_CASTER)
	assert.ok(contactTp > 0 && contactBoth > contactTp)
	near(support.allyBoostGain(target, both, LEEK_CASTER, null, false, served), 0.25 * contactTp + 0.5 * (contactBoth - contactTp), "contact model")
})

test("journal: the aid shows the share applied to its credit", () => {
	fresh()
	assert.equal(aid.aidShareText("protect", helmet.chip, 1, 0.386), " x0.39")
	assert.equal(aid.aidShareText("protect", helmet.chip, 9, undefined), "", "a bulb: its survival value is not scaled")
	const loam = { id: 22, name: "loam", features: [{ type: 12, minValue: 30, maxValue: 30, turns: -1 }] }
	assert.equal(aid.aidShareText("protect", loam, 1, 0.386), "", "max life only: its credit is not scaled")
	assert.equal(aid.aidShareText("boost", protein, 4), " x0.59")
	assert.equal(aid.aidShareText("boost", motivation, 4), " x0.34")
	assert.equal(aid.aidShareText("heal", protein, 4), "")
	assert.equal(aid.aidShareLine(4), null)
	aid.observeAidTurn(ally([{ type: 8, value: 2, turns: 2, caster: 1 }]), 12, 12, 90)
	assert.equal(aid.aidShareLine(4), "[Team] aid share #4: guard 0.39 (0/0), damage 0.59 (0/0), tp 0.56 (2/2)")
})

// Le tour du poireau observe lui-même ce qu'il fait des aides des autres : PT d'un boost de PT d'un autre dépensés (historique de fin de tour),
// puis au tour suivant la phase adverse sous le bouclier d'un autre (PV perdus depuis la fin de mon tour).
test("my turn records the PT of another's boost it spent, then the enemy phase under another's shield", () => {
	fresh()
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi" })
	world.me.tp = 12
	world.me.effects = [{ type: 8, value: 2, turns: 2, caster: 9 }]
	const lines = captureLines(() => playBookTurn(new LeekProfile(), new LeekProfile()))
	const history = lines.map((line) => /^\[History\] T4 TP (\d+)\/(\d+)/.exec(line)).find((match) => match !== null)
	assert.ok(history, lines.join("\n"))
	const [used, available] = [Number(history[1]), Number(history[2])]
	const record = aid.aidRecordOf(1)
	assert.equal(record.tpTurns, 1)
	assert.equal(record.tpGiven, 2)
	assert.equal(record.tpSpent, Math.min(2, Math.max(0, used - (available - 2))))
	globalThis.Fight.turn = 5
	world.me.tp = 10
	world.me.effects = [{ type: 6, value: 15, turns: 1, caster: 9 }]
	world.me.life -= 30
	const next = captureLines(() => playBookTurn(new LeekProfile(), new LeekProfile()))
	assert.equal(aid.aidRecordOf(1).guardPhases, 1)
	assert.equal(aid.aidRecordOf(1).guardHits, 1)
	assert.ok(next.some((line) => line.startsWith("[Team] aid share #1: guard ")), next.join("\n"))
})
