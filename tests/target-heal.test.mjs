import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { tablesFrom } from "../scripts/bench/items.mjs"

// Fiche 142 : un tir qui soigne la cible qu'il frappe (b_laser : DAMAGE 50-60 puis HEAL 50-60, cibles 31, moteur `Attack.applyOnCell` puis
// `EffectHeal`) vaut ses dégâts nets moins min(soin, PV manquants de la cible après le coup), rien si le tir la tue ; mes alliés sur sa ligne
// en sont soignés, et le b_laser ennemi me soigne aussi. GrosPoivreau (J8, 00680a7) : force 426, sagesse 30 ; 14 tirs non mortels sur 14
// suivis d'un soin de la cible (mesuré) ; 55183444 T3 : 197 de dégâts puis 71 de soin, 126 nets.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { CombatBook, SHAPE } = await import("../dist/Classes/Plannification/CombatBook.js")
const { castsNet } = await import("../dist/Classes/Plannification/BookDamage.js")
const { blowOf } = await import("../dist/Classes/Plannification/BeamFacts.js")
const { planShots, threatCandidate } = await import("../dist/Classes/Context/ShotPlan.js")

const raw = JSON.parse(readFileSync(new URL("./data/items-55183452.json", import.meta.url), "utf8"))
const tables = tablesFrom(raw)
const def = [...tables.weaponById.values()].find((weapon) => weapon.name === "b_laser")
const bLaser = { ...def, needsLos: def.los }
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} (expected ${expected})`)

/** Combo de b_laser (`shots` tirs, 5 PT chacun, en main) de GrosPoivreau sur une cible au bouclier absolu `absolute`, et ce qu'il lui retire. */
function blow(shots, { life = 1000, maxLife = life, absolute = 89 } = {}) {
	const item = bookItemOf(bLaser, false)
	const book = new CombatBook([item], 15)
	const combo = book.at({ strength: 426, magic: 0, critical: 0, wisdom: 30 }, { relative: 0, absolute })
		.read({ distance: 5, los: true, shape: SHAPE.LINE, tp: 5 * shots, mask: 1, held: 0 })
	assert.equal(combo.items.length, shots, "the combo fires the b_laser")
	const enemy = { enemy: { id: 2, maxLife }, cell: { id: 0 }, life }
	return { combo, blow: blowOf(enemy, combo, combo.total) }
}

// Un tir : 55 x (1 + 426 / 100) = 289,3 brut, - 89 de bouclier = 200,3 ; soin 55 x 1,3 = 71,5.
const HIT = 55 * 5.26 - 89
const HEAL = 55 * 1.3

test("b_laser on 1000/1000 HP behind an absolute shield of 89: about 128 net, not 200 (measured 126 in 55183444 T3)", () => {
	const { combo, blow: one } = blow(1)
	near(one.damage, HIT - HEAL, "net of a shot")
	near(combo.heal, HEAL, "heal returned to the target")
	near(one.now, HIT - HEAL, "life it loses this turn")
	assert.ok(one.damage > 125 && one.damage < 130)
})

test("b_laser: two shots heal twice; the heal never gives back more than the target misses after the hit", () => {
	near(blow(2).blow.damage, 2 * HIT - 2 * HEAL, "1000 HP: both heals")
	// Bouclier 250 : 39,3 par coup, moins que le soin : la table ne tire pas (le tir rend plus qu'il ne prend).
	const book = new CombatBook([bookItemOf(bLaser, false)], 15)
	assert.equal(book.at({ strength: 426, magic: 0, critical: 0, wisdom: 30 }, { relative: 0, absolute: 250 })
		.read({ distance: 5, los: true, shape: SHAPE.LINE, tp: 5, mask: 1, held: 0 }).items.length, 0, "no shot that heals more than it hurts")
	// Plafond (`blowOf`) : 39,3 de dégâts, 71,5 de soin. À PV pleins, il ne rend que ce que le coup a pris : 0 net. Blessée de 100, le soin
	// entier reviendrait (39,3 + 100 manquants > 71,5) : sa vie ne remonte pas dans le plan (net borné à 0).
	const combo = { items: [0], total: 39.3 - HEAL, heal: HEAL, healLast: HEAL, raw: { strength: 0, magic: 0, fixed: 0 }, hitCount: 1, tp: 5, weaponShots: 1 }
	near(blowOf({ enemy: { id: 2, maxLife: 1000 }, cell: { id: 0 }, life: 1000 }, combo, combo.total).damage, 0, "full life")
	near(blowOf({ enemy: { id: 2, maxLife: 1000 }, cell: { id: 0 }, life: 900 }, combo, combo.total).now, 0, "wounded: clamped at 0")
	// Sans bouclier (289,3 de dégâts), blessée de 20 : le soin entier revient, 217,8 nets.
	const open = { ...combo, total: 289.3 - HEAL }
	near(blowOf({ enemy: { id: 2, maxLife: 1000 }, cell: { id: 0 }, life: 980 }, open, open.total).damage, 289.3 - HEAL, "wounded of 20: full heal")
})

test("b_laser: no heal when the shot kills; the earlier shots' heals still count against the kill", () => {
	near(blow(1, { life: 150 }).blow.damage, 150, "one shot kills 150 HP: the heal never comes")
	assert.ok(blow(1, { life: 150 }).blow.before >= 150, "a kill")
	// 300 PV : 200,3, +71,5 = 171,2 restants, le 2e tir (200,3) tue : 2 x 200,3 − 71,5 ≥ 300.
	const twice = blow(2, { life: 300 }).blow
	assert.ok(twice.before >= 300, `killed by the second shot: ${twice.before}`)
	near(twice.damage, 300, "capped at its life")
	// 340 PV : 2 x 200,3 − 71,5 = 329,1 < 340 : il survit, les deux soins comptent (plafonnés aux PV manquants).
	const survives = blow(2, { life: 340 }).blow
	assert.ok(survives.before < 340)
	near(survives.damage, 2 * HIT - 2 * HEAL, "survives: both heals")
})

test("b_laser on my ally of its line: its heal lowers the friendly-fire loss (castsNet)", () => {
	const allied = bookItemOf(bLaser, false, 0, false, true)
	near(castsNet([allied], [0], { strength: 426, magic: 0, critical: 0, wisdom: 30 }, { relative: 0, absolute: 0 }, () => undefined), 55 * 5.26 - HEAL,
		"hit 289.3, heal 71.5")
})

test("enemy b_laser on me: its heal lowers the danger, except after the shot that may kill me (threatCandidate, planShots)", () => {
	// Ennemi GrosPoivreau : 2 tirs (10 PT) sur moi ; avant : 2 x 289,3 = 578,6 de danger.
	const candidate = threatCandidate(bLaser, false, 426, false, 0, 0, 0, 1, 30)
	near(candidate.heal, HEAL, "heal per cast")
	near(candidate.damage, 55 * 5.26 - HEAL, "damage per cast, net of its heal")
	const plan = planShots(10, candidate, [])
	assert.equal(plan.weaponShots, 2)
	near(plan.damage, 2 * 55 * 5.26 - HEAL, "the last shot's heal never comes")
	assert.deepEqual(plan.hits.map((hit) => [Math.round(hit.amount * 10) / 10, hit.count, Math.round((hit.absolute ?? 0) * 10) / 10]),
		[[289.3, 1, -71.5], [289.3, 1, 0]], "one shot with the heal as a shield of its last hit, the last one without")
	// Garde : sans sagesse ni soin, l'arme sans HEAL est inchangée.
	const plain = threatCandidate({ ...bLaser, features: bLaser.features.filter((feature) => feature.type === 1) }, false, 426, false)
	assert.equal(plain.heal, undefined)
	near(planShots(10, plain, []).damage, 2 * 55 * 5.26, "no heal: unchanged")
})
