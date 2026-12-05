import assert from "node:assert/strict"
import test from "node:test"

// Valeur MOYENNE d'un bulbe invoqué (`BookSummonValue.ts`) : `N_eff × V̄`, sans jouer le tour du bulbe. Les constantes (survie, taux de
// comportement, horizon) sont des mesures d'archive et un choix de politique, à recalibrer : les attendus sont écrits avec elles.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { BULB_BEHAVIOR, BULB_SURVIVAL, SUMMON_HORIZON, bulbWorthOf, effectiveBulbTurns, livingBulbOf, pebbleNet, summonValue, valueWeights } =
	await import("../dist/Classes/Plannification/BookSummonValue.js")
const { bulbModelOf, chooseSummonCell, summonCells } = await import("../dist/Classes/Plannification/BookSummon.js")
const { isCellInLaunchPattern } = await import("../dist/Classes/Context/LaunchPattern.js")
const { DEFAULT_PLAN_WEIGHTS, OBJECTIVES, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
// Bulbe chétif officiel (puny_bulb), invocateur niveau 49 : bandage 29,72 (25,5 × 1,16 de sagesse × 1,0048 de critique espéré à son agilité 16,
// fiche 142), protéine +90 force sur 2 tours (recharge 3), caillou 20,98.
const kit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })
]
const puny = () => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbChips: kit(), bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] }
})
const model = bulbModelOf(puny(), 49)
const worth = bulbWorthOf(model)
const weights = valueWeights(objectiveOf(DEFAULT_PLAN_WEIGHTS))
// Moi intact, sans exposition, force 160 non boostée (`boosted` : 0 tour, fiche 168), 78 de dégâts par tour à PT pleins, pas de bulbe.
const facts = { missing: 0, taken: 0, force: 160, boosted: 0, damage: 78 }
// Un autre bulbe chétif vivant (fiche 133) : ses recharges (`SimBulb.cooldowns` : caillou, bandage, protéine ; le casque, sur lui seul, n'est
// pas modélisé), protéine prête à son prochain tour par défaut (0).
const living = (protein = 0) => livingBulbOf(worth, [0, 0, protein])
const turns = effectiveBulbTurns()
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ""} ${actual} != ${expected}`)

test("N_eff: sum of the survival of the bulb over R turns = 3.1 with the default constants, and it follows R", () => {
	assert.equal(SUMMON_HORIZON, 4)
	assert.equal(turns.toFixed(1), "3.1", "S = 1, 0.88, 0.63, 0.63")
	assert.equal(effectiveBulbTurns(3).toFixed(1), "2.5")
	assert.equal(effectiveBulbTurns(5).toFixed(1), "3.8")
	assert.ok(effectiveBulbTurns(1) < effectiveBulbTurns(2) && effectiveBulbTurns(2) < turns && turns < effectiveBulbTurns(6))
	assert.equal(effectiveBulbTurns(0), 0)
	assert.equal(effectiveBulbTurns(BULB_SURVIVAL.length + 2).toFixed(2), (BULB_SURVIVAL.reduce((sum, s) => sum + s, 0) + 2 * BULB_SURVIVAL.at(-1)).toFixed(2),
		"beyond the table: the last survival")
})

test("bulb worth: heal, protein (gain, turns covered, cycle) and pebble read from the official model", () => {
	assert.deepEqual([worth.heal.toFixed(2), worth.boost, worth.cover, worth.cycle, worth.pebble.toFixed(2)], ["29.72", 90, 2, 3, "20.98"],
		"bandage 25.5 x 1.16 x 1.0048, protein 90 raw strength over 2 turns (cooldown 3), pebble 18 x 1.16 x 1.0048")
	const noBoost = bulbWorthOf(bulbModelOf({ ...puny(), bulbChips: [kit()[1], kit()[2]] }, 49))
	assert.deepEqual([noBoost.boost, noBoost.cover], [0, 0], "no protein in the kit: no boost value")
})

// Fiche 109, commit 2. Avant : `cycle = max(1, recharge)` : 1 pour une recharge de -1 (une fois par combat) ou de 1 (total 55,95 au lieu
// de 24,36 : une protéine comptée à chaque tour alors qu'elle ne s'empile pas), NaN sans recharge. Le bulbe chétif (recharge 3, durée 2) ne
// change pas (fiche 171 : 20,41 avec le taux de caillou de son modèle, 0,04 au lieu de 0,13).
test("bulb worth: the protein cycle is at least its duration; a negative or unknown cooldown gives one protein over the horizon, never NaN", () => {
	const withProtein = (cooldown) => {
		const kitted = kit().map((item) => item.name === "protein" ? { ...item, cooldown } : item)
		return bulbWorthOf(bulbModelOf({ ...puny(), bulbChips: kitted }, 49))
	}
	const total = (bulb) => summonValue(bulb, weights, facts).total
	assert.deepEqual([worth.cycle, worth.cover, total(worth).toFixed(2)], [3, 2, "20.41"], "the puny bulb: unchanged")
	assert.deepEqual([withProtein(1).cycle, withProtein(1).cover], [2, 2], "cooldown 1, duration 2: no stacking, one protein every 2 turns")
	const once = withProtein(-1)
	assert.equal(once.cycle, SUMMON_HORIZON, "once per fight: one protein over the horizon")
	assert.ok(Number.isFinite(total(once)) && total(once) <= total(worth) + 1e-9, `${total(once)} <= ${total(worth)}`)
	for (const unknown of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
		const read = withProtein(unknown)
		assert.ok(Number.isFinite(total(read)), `cooldown ${unknown}: ${total(read)}`)
		assert.equal(read.cycle, once.cycle, `cooldown ${unknown}: read as once per fight (prudent, like chipUsesOf)`)
	}
})

test("my weights are read once from the objective by unit evaluations", () => {
	// Fiche 124 : le prix d'un PV de perte attendue (`defense`) est lu aussi, pour le leurre (avant : attaque et soin seulement).
	assert.deepEqual(weights, { attack: 1, selfHeal: 0.5, defense: 1 })
	assert.deepEqual(valueWeights(OBJECTIVES.heal), { attack: 0.2, selfHeal: 1, defense: 1 })
	assert.equal(valueWeights(OBJECTIVES.survival).defense, 4)
})

test("value: N_eff x V̄, V̄ = max(((cycle - 1) x (heal + pebble) + protein) / cycle, heal + pebble), in points of my weights", () => {
	const value = summonValue(worth, weights, facts)
	const pebble = weights.attack * worth.pebbleUse * worth.pebble
	const boost = weights.attack * BULB_BEHAVIOR.boost * worth.cover * facts.damage * worth.boost / (100 + facts.force)
	assert.equal(value.heal, 0)
	near(value.pebble, pebble)
	near(value.boost, boost)
	near(value.perTurn, (2 * pebble + boost) / 3, "two turns of pebble and one turn of protein per cycle of 3")
	near(value.total, turns * value.perTurn)
	// Une protéine qui ne vaut rien : V̄ ne descend jamais sous le soin et le caillou.
	const weak = summonValue(worth, weights, { ...facts, damage: 0 })
	near(weak.perTurn, pebble)
	// Mes poids : sans poids d'attaque ni de soin, rien.
	assert.equal(summonValue(worth, { attack: 0, selfHeal: 0 }, { ...facts, missing: 100 }).total, 0)
})

test("protein: it covers 2 of my turns (not 1); the value follows the turns covered", () => {
	assert.equal(worth.cover, 2)
	const alone = { ...worth, pebble: 0, cycle: 3 }
	const at = (cover) => summonValue({ ...alone, cover }, weights, facts).boost
	assert.equal(at(2), 2 * at(1), "the former model (duration - 1 = 1 turn) undervalued it by half")
	near(at(2), BULB_BEHAVIOR.boost * 2 * 78 * 90 / 260)
	// Pas de protéine, ou ma force boostée à tous ses tours de l'horizon (fiche 168 ; avant : boostée tout court) : 0.
	assert.equal(summonValue({ ...worth, boost: 0 }, weights, facts).boost, 0)
	assert.equal(summonValue(worth, weights, { ...facts, boosted: SUMMON_HORIZON }).boost, 0, "my strength is boosted on all its turns: no stacking")
})

// Fiche 124, commit 1 : la protéine vaut les dégâts que je prévois sur les tours qu'elle couvre. Lancée au meilleur des tours du bulbe t = 0
// à 3 (à sa survie S(t)), elle couvre mes tours t + 1 et t + 2 après l'invocation. Un tour que l'enchaînement simule donne son gain relu
// (`planned`) ; un autre suit le modèle de contact de la fiche 109 : 0,33 × D̂ × 90 / (100 + force) à partir de mon premier tour de tir
// (`contact`), 0 avant ; chaque tour au poids que lui donne le faisceau (`discount` : invocation au tour 1, 0,6 puis 0,4). Avant : D̂ sur ses
// 2 tours, même à 25 cases de l'ennemi (combat 55102847, tour 1 : 39,0 de protéine sur 46,6).
test("protein (fiche 124): the turns the chain simulates give their gain, the others the contact model; far from the enemy, a late cast", () => {
	const contactGain = BULB_BEHAVIOR.boost * facts.damage * worth.boost / (100 + facts.force)
	const chain = [0.6, 0.4, 0.4, 0.4, 0.4]
	const boostOf = (extra) => summonValue(worth, weights, { ...facts, ...extra }).boost
	near(boostOf({}), 2 * contactGain, "no first shot turn nor planned gain: a shot on each of my 2 next turns, as before")
	near(boostOf({ contact: 4, discount: chain }), BULB_SURVIVAL[3] * 0.8 * contactGain,
		"first shot on my 4th next turn: cast on the 4th turn of the bulb (survival 0.63), my turns 4 and 5 at 0.4")
	near(boostOf({ planned: [27, 27], discount: chain }), 27, "planned gains on the 2 turns after the summon, at the weights of the chain")
	near(boostOf({ planned: [0, 0], discount: chain }), BULB_SURVIVAL[2] * 0.8 * contactGain,
		"the chain plans no shot on my 2 next turns: the bulb casts it later, on turns beyond the chain (contact model)")
	assert.equal(boostOf({ planned: [0, 0, 0, 0, 0], discount: chain }), 0, "no shot on any turn it could cover: 0")
	assert.equal(summonValue(worth, weights, { ...facts, planned: [27, 27], boosted: SUMMON_HORIZON }).boost, 0, "boosted on all its turns: no stacking")
})

// Fiche 124, commit 2 : le bulbe détourne de moi une part des dégâts ennemis (leurre). Mesuré sur 62 combats de Kassbi seul (7ed890c, J1,
// J2) : 5,8 % des dégâts qui pouvaient tomber sur Kassbi sont allés à nos bulbes (majorant : l'ennemi pouvait le viser en bougeant). Par tour
// de bulbe : `defense` × 0,058 × dégâts que j'encaisse par tour (perte attendue de ma case, au plus son danger) ; premier bulbe seulement.
// Avant : 0 (« le leurre, hypothèse non mesurable »).
test("decoy (fiche 124): a bulb diverts 5.8 % of the damage I take per turn, never more than the danger of my cell", () => {
	const guarded = valueWeights(objectiveOf(DEFAULT_PLAN_WEIGHTS))
	assert.equal(guarded.defense, 1, "my price of a HP I expect to lose")
	const at = (extra) => summonValue(worth, guarded, { ...facts, ...extra })
	// Danger de ma case 200 : perte attendue 0,5 × 200 = 100 par tour.
	const exposed = at({ taken: 100 })
	near(exposed.decoy, 0.058 * 100, "per bulb turn")
	near(exposed.total - summonValue(worth, { attack: 1, selfHeal: 0.5 }, { ...facts, taken: 100 }).total, turns * 0.058 * 100,
		"over the turns of the bulb, on top of the rest of its value")
	assert.ok(exposed.decoy <= 200 && turns * exposed.decoy <= 200, "never more than the danger of my cell")
	assert.equal(at({}).decoy, 0, "nothing exposed: nothing to divert")
	assert.equal(at({ taken: 100, bulbs: [living()] }).decoy, 0, "a bulb already alive: it is already the decoy")
	assert.equal(summonValue(worth, { attack: 1, selfHeal: 0.5 }, { ...facts, taken: 100 }).decoy, 0, "weights without a defense price: 0")
})

// Fiche 124, ajout : les dégâts du caillou retirent d'abord les PV que sa cible a regagnés par soin simulé et que mon tour laisse (`regained`,
// à chacun de ses tours), sans crédit, comme mes tirs (fiche 113). Avant : le caillou entier.
test("pebble net of the enemy heal (fiche 124): the regained HP left after my turn are removed first, without credit", () => {
	const pebbleOf = (regained) => summonValue(worth, weights, { ...facts, ...(regained === undefined ? {} : { regained }) }).pebble
	near(pebbleOf(undefined), worth.pebbleUse * worth.pebble, "no regained HP: the whole pebble")
	near(pebbleOf(10), worth.pebbleUse * (worth.pebble - 10), "10 regained HP: the rest of the pebble")
	assert.equal(pebbleOf(30), 0, "more regained HP than the pebble: nothing")
})

// Fiche 309 : le caillou ne compte qu'à partir du premier tour de bulbe où un ennemi est à sa portée (`bulbContact`, 0 : dès l'invocation).
// 7 bulbes vivants (seul le caillou compte), ennemi hors d'atteinte pendant tout l'horizon (4 tours de bulbe) : 0. Avant : 0,13 × 20,98 =
// 2,73 par tour de bulbe, 8,6 sur l'horizon (combat 55129193 : 8 bulbes, aucun ennemi à portée de toute leur vie, 8,8 chacun).
test("pebble (fiche 309): it counts from the first bulb turn with an enemy in reach; out of reach over the horizon, 0", () => {
	// Un bulbe vivant à protéine prête, au contact : il me couvre (fiche 133), le candidat ne vaut que son caillou.
	const crowd = { ...facts, bulbs: [living()] }
	const pebbleOf = (bulbContact) => summonValue(worth, weights, { ...crowd, ...(bulbContact === undefined ? {} : { bulbContact }) })
	const full = worth.pebbleUse * worth.pebble
	for (const far of [4, 5, Number.POSITIVE_INFINITY]) {
		const value = pebbleOf(far)
		assert.deepEqual([value.pebble, value.total], [0, 0], `first enemy in reach on bulb turn ${far}: nothing within the horizon`)
	}
	near(pebbleOf(3).total, BULB_SURVIVAL[3] * full, "in reach on its 4th turn only: one turn of pebble, at its survival")
	near(pebbleOf(1).total, (BULB_SURVIVAL[1] + BULB_SURVIVAL[2] + BULB_SURVIVAL[3]) * full, "from its 2nd turn")
	// Au contact dès l'invocation : la valeur d'avant (garde).
	near(pebbleOf(0).total, turns * full, "in reach at once: unchanged")
	near(pebbleOf(undefined).total, turns * full, "no contact given: unchanged")
	// Les autres termes gardent leur modèle : soin (PV manquants), protéine (contact de mes tirs), leurre (exposition).
	const alone = { ...facts, missing: 120, taken: 20 }
	const [near0, far0] = [0, Number.POSITIVE_INFINITY].map((bulbContact) => summonValue(worth, weights, { ...alone, bulbContact }))
	assert.deepEqual([far0.heal, far0.boost, far0.decoy], [near0.heal, near0.boost, near0.decoy], "heal, protein and decoy do not read it")
	assert.equal(far0.pebble, 0)
})

test("heal: never beyond what I miss (plus the damage I take): intact, the heal value is 0", () => {
	assert.equal(summonValue(worth, weights, facts).heal, 0, "intact, nothing exposed")
	const heal = (extra) => summonValue(worth, weights, { ...facts, ...extra }).heal
	const each = weights.selfHeal * BULB_BEHAVIOR.heal
	// Un bandage par tour de bulbe au plus : le soin moyen est plafonné à `heal`, quel que soit ce qui manque.
	near(heal({ missing: 1000 }), each * worth.heal)
	// Ce qui manque est partagé sur les tours du bulbe ; les dégâts encaissés par tour s'y ajoutent.
	near(heal({ missing: 30 }), each * 30 / turns)
	near(heal({ taken: 12 }), each * 12, "intact but exposed: the damage to come can be healed")
	for (const missing of [0, 5, 30, 100, 500]) for (const taken of [0, 10, 40]) {
		const total = turns * heal({ missing, taken }) / each
		assert.ok(total <= missing + taken * turns + 1e-9, `missing ${missing}, taken ${taken}: Σ heals <= missing + damage x N_eff`)
	}
	assert.ok(heal({ missing: 10 }) < heal({ missing: 40 }) && heal({ missing: 40 }) <= heal({ missing: 400 }))
})

// Fiche 133 (réécrit : avant, avec un bulbe vivant, soin et protéine valaient 0 et il restait le caillou). Rendements décroissants sans double
// compte : le soin d'un bulbe suivant vaut le besoin que les bulbes vivants laissent, sa protéine les tours que la leur ne couvre pas.
// J4 à J6 (243 invocations, ligne `chosen` et `fight.json`, script hors dépôt) : 55 bulbes suivants prévus à 7,7 points (caillou seul) ont
// soigné Kassbi de 83 PV en moyenne et lancé 0,77 protéine.
test("diminishing returns (fiche 133): the next bulb heals what the living bulbs leave, its protein the turns theirs does not cover", () => {
	const wounded = { ...facts, missing: 120, taken: 20 }
	const first = summonValue(worth, weights, wounded)
	const second = summonValue(worth, weights, { ...wounded, bulbs: [living()] })
	// Besoin par tour de bulbe : 120 / N_eff + 20 = 58,2 ; le bulbe vivant en prend 0,75 × 29,72 = 22,3 ; il en reste 35,9, plus qu'un bandage (171).
	assert.ok(first.heal > 0 && first.boost > 0)
	near(second.heal, first.heal, "the need left is more than a bandage: the same heal")
	assert.equal(second.boost, 0, "the living bulb casts its protein now and on every cycle: my turns 1, 2, 4 and 5 are covered")
	assert.equal(second.decoy, 0, "the living bulb is already the decoy")
	assert.ok(second.total < first.total, "the second candidate is worth less than the first")
	// Petit besoin (30 manquants, rien d'exposé) : 30 / N_eff = 9,55 ; le bulbe vivant en prend 0,75 × 9,55, le suivant 0,75 × le reste.
	const need = 30 / turns
	const small = summonValue(worth, weights, { ...facts, missing: 30, bulbs: [living()] })
	near(small.heal, weights.selfHeal * BULB_BEHAVIOR.heal * (need - BULB_BEHAVIOR.heal * need))
	// Aucun double compte : les soins attendus de tous les bulbes ne dépassent jamais le besoin.
	for (const missing of [0, 30, 120, 500]) for (const taken of [0, 20, 100]) for (const count of [1, 2, 5]) {
		const bulbs = Array.from({ length: count }, () => living())
		let expected = 0
		let left = missing / turns + taken
		for (const _ of bulbs) { const each = BULB_BEHAVIOR.heal * Math.min(worth.heal, left); expected += each; left -= each }
		const next = summonValue(worth, weights, { ...facts, missing, taken, bulbs }).heal / weights.selfHeal
		assert.ok(expected + next <= missing / turns + taken + 1e-9, `missing ${missing}, taken ${taken}, ${count} bulbs: ${expected} + ${next}`)
	}
})

// Fiche 133, étape 4 : Kassbi perd environ 100 PV par tour (perte attendue de sa case), un bulbe vivant : le bulbe suivant a un terme de soin.
// Fiche 171 (soin 0,75 au lieu de 0,48 ; réécrit) : cinq bulbes vivants ne prennent plus chacun un bandage entier, le reste se lit bulbe par
// bulbe (avant : 100 − 5 × 0,48 × 29,72 = 28,7, chacun un bandage entier).
test("next bulb (fiche 133): I lose about 100 HP a turn with a bulb already alive: its heal term is positive", () => {
	const heal = (count) => summonValue(worth, weights, { ...facts, taken: 100, bulbs: Array.from({ length: count }, () => living()) }).heal
	const full = weights.selfHeal * BULB_BEHAVIOR.heal * worth.heal
	near(heal(1), full, "100 - 0.75 x 29.72 = 77.7 left: a whole bandage")
	let left = 100
	for (let i = 0; i < 5; i++) left -= BULB_BEHAVIOR.heal * Math.min(worth.heal, left)
	near(heal(5), weights.selfHeal * BULB_BEHAVIOR.heal * Math.min(worth.heal, left), `five bulbs alive: ${left.toFixed(1)} left`)
	assert.ok(heal(1) > 0 && heal(5) < heal(1))
})

// Fiche 133 : la protéine d'un bulbe vivant me couvre à son premier tour prêt, au plus tôt la veille de mon premier tir, puis à chaque cycle
// (3 tours, durée 2). Le bulbe suivant joue avant lui : il ne lance pas la sienne quand je suis déjà boosté, et un tour couvert ne gagne rien.
test("next bulb protein (fiche 133): nothing on a turn a living bulb covers; on cooldown, the turns before; no protein in its kit, all", () => {
	const shot = BULB_BEHAVIOR.boost * facts.damage * worth.boost / (100 + facts.force)
	const boostOf = (extra) => summonValue(worth, weights, { ...facts, ...extra }).boost
	near(boostOf({}), 2 * shot, "alone: my next 2 turns")
	assert.equal(boostOf({ bulbs: [living(0)] }), 0, "ready: it casts it on the same turn (my turns 1-2, then 4-5)")
	near(boostOf({ bulbs: [living(2)] }), 2 * shot, "ready on its 3rd turn (my turns 3-4): mine covers my turns 1 and 2")
	near(boostOf({ bulbs: [living(1)] }), shot, "ready on its 2nd turn (my turns 2-3): mine gains my turn 1 only")
	// Premier tir à mon 4e tour : le bulbe vivant la lance la veille (son 4e tour, mes tours 4 et 5) ; le suivant n'a plus de tour utile.
	assert.equal(boostOf({ contact: 4, bulbs: [living(0)] }), 0, "far: the living bulb casts it the turn before my first shot")
	const noProtein = bulbWorthOf(bulbModelOf({ ...puny(), bulbChips: [kit()[1], kit()[2]] }, 49))
	near(boostOf({ bulbs: [livingBulbOf(noProtein, [0, 0])] }), 2 * shot, "a living bulb without protein covers nothing")
	assert.equal(boostOf({ boosted: SUMMON_HORIZON, bulbs: [living(2)] }), 0, "my strength boosted on all its turns: no protein, as before")
})

// Fiche 168 : ma propre force boostée (`boosted` : ses tours à compter de celui de l'invocation, le tour courant compris, comme `Buff.turns`).
// Le moteur fait tomber un effet au début du tour de son lanceur (`Entity.startTurn`) et le bulbe joue juste après moi (`Order.addSummon`) :
// ma protéine de durée 2 lancée ce tour me booste à mes tours 0 et 1 et encore à ses tours 0 et 1, où il ne lance pas la sienne
// (`AllySupport.ts`) ; lancée à son 3e tour (survie 0,63), elle couvre mes tours 3 et 4. Avant : 0 dès que ma force était boostée.
test("my own protein (fiche 168): the bulb casts its protein once mine has fallen; covering all the turns of the bulb: 0, as before", () => {
	const shot = BULB_BEHAVIOR.boost * facts.damage * worth.boost / (100 + facts.force)
	const boostOf = (extra) => summonValue(worth, weights, { ...facts, ...extra }).boost
	near(boostOf({ boosted: 2, contact: 3 }), BULB_SURVIVAL[2] * 2 * shot, "my protein of 2 turns cast now, contact on my 3rd turn: its 3rd turn, my turns 3 and 4")
	near(boostOf({ boosted: 2, contact: 3 }), boostOf({ contact: 3 }), "mine falls before the contact: the bulb casts its own on the same turn as without it")
	const chain = [0.6, 0.4, 0.4, 0.4, 0.4]
	near(boostOf({ boosted: 2, contact: 3, discount: chain }), BULB_SURVIVAL[2] * 0.8 * shot, "at the weights of the chain")
	// Au contact : sans ma protéine, son 1er tour (mes tours 1 et 2) ; avec, plus tard et à une survie plus basse.
	near(boostOf({}), 2 * shot, "no boost of mine: its 1st turn")
	near(boostOf({ boosted: 1 }), BULB_SURVIVAL[1] * 2 * shot, "my boost in its last turn: still on me at its 1st turn, its 2nd turn")
	near(boostOf({ boosted: 2 }), BULB_SURVIVAL[2] * 2 * shot, "my protein cast now: its 3rd turn")
	near(boostOf({ boosted: 3 }), BULB_SURVIVAL[3] * 2 * shot, "3 turns: its 4th and last turn of the horizon")
	assert.equal(boostOf({ boosted: SUMMON_HORIZON }), 0, "my boost covers all the turns of the bulb: 0, as before")
	assert.equal(boostOf({ boosted: Number.POSITIVE_INFINITY, contact: 3 }), 0, "for the whole fight: 0")
	// Un bulbe vivant ne la lance pas non plus tant que je suis boosté : protéine une fois par combat (cycle R), prête, il la lance à son 4e tour
	// (mes tours 4 et 5) au lieu du 1er ; le bulbe suivant n'a plus de tour utile. Sans mon boost : son 4e tour gagne mon tour 4.
	const once = livingBulbOf({ ...worth, cycle: SUMMON_HORIZON }, [0, 0, 0])
	near(boostOf({ bulbs: [once] }), BULB_SURVIVAL[3] * shot, "the living bulb covers my turns 1, 2 and 5: the next one gains my turn 4")
	assert.equal(boostOf({ boosted: 3, bulbs: [once] }), 0, "boosted on my turns 0 to 2: the living bulb casts it at its 4th turn, my turns 4 and 5")
})

// Fiche 133, étape 4 : le caillou est net du bouclier de sa cible, comme mes tirs (`itemNet` : jet uniforme × force × critique, puis boucliers
// par coup, plancher 0). J6 : 42 des 45 invocations au caillou seul visaient une cible sous un bouclier absolu d'au moins 21 (BulbiwanKenobi 59).
test("pebble net of the target's shield (fiche 133): one cast like my shots; 0 under an absolute shield of 59", () => {
	near(pebbleNet(model, { relative: 0, absolute: 0 }), worth.pebble, "no shield: the raw pebble")
	assert.equal(worth.pebble.toFixed(2), "20.98", "18 x 1.16 x 1.0048, as before")
	assert.equal(pebbleNet(model, { relative: 0, absolute: 59 }), 0, "its best hit, 34 x 1.16 x 1.3 = 51.3, is under 59")
	const floor = (low, high, shield) => (high - shield) ** 2 / (2 * (high - low))
	const at21 = 0.984 * floor(2 * 1.16, 34 * 1.16, 21) + 0.016 * floor(2 * 1.16 * 1.3, 34 * 1.16 * 1.3, 21)
	near(pebbleNet(model, { relative: 0, absolute: 21 }), at21, "absolute 21: the floor is taken on the roll")
	assert.equal(at21.toFixed(2), "4.66")
	near(pebbleNet(model, { relative: 50, absolute: 0 }), worth.pebble / 2, "relative 50 %")
	// Valeur : le caillou de chacun de ses tours, net du bouclier de sa cible à ce tour (`pebbles`).
	const valueOf = (pebbles) => summonValue(worth, weights, { ...facts, pebbles })
	assert.equal(valueOf([0, 0, 0, 0]).pebble, 0, "a shield of 59 on all its turns: no pebble")
	near(valueOf([at21, at21, at21, at21]).pebble, weights.attack * worth.pebbleUse * at21)
	near(valueOf([0, worth.pebble, worth.pebble, worth.pebble]).pebble,
		weights.attack * worth.pebbleUse * worth.pebble * (BULB_SURVIVAL[1] + BULB_SURVIVAL[2] + BULB_SURVIVAL[3]) / turns, "the shield falls after its 1st turn")
	near(valueOf(undefined).pebble, weights.attack * worth.pebbleUse * worth.pebble, "no target read: the raw pebble")
})

// Fiche 171 : taux d'usage du caillou par modèle de bulbe, mesuré sur l'archive (J9 à la version 20 ; caillou réalisé contre prédit, taux 1) :
// chétif 0,04 (il suit son invocateur, 4 PT : soin, protéine ou casque), rocheux 0,21 ; un modèle que l'archive ne mesure pas garde 0,13.
const rocky = () => chip(76, "rocky_bulb", 10, 5, [feature(14, 4, 4)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbChips: [
		chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }), chip(7, "rock", 5, 1, [feature(1, 38, 39)], { needsLos: true, minRange: 2 }),
		chip(32, "rockfall", 5, 1, [feature(1, 50, 58)], { needsLos: true, minRange: 5, maxRange: 7 }), chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 })
	], bulbStats: { 0: [400, 600], 1: [4, 8], 2: [2, 3], 3: [0, 200], 4: [0, 100], 6: [0, 0], 12: [0, 0], 13: [0, 0] }
})
test("pebble use per bulb model (fiche 171): a puny bulb at contact 0.04, a rocky bulb 0.21, another model 0.13", () => {
	const valueOf = (bulb) => summonValue(bulb, { attack: 1, selfHeal: 0 }, { ...facts, damage: 0, bulbContact: 0 })
	const puny0 = valueOf(worth)
	near(puny0.pebble, 0.04 * worth.pebble, "a puny bulb at contact, no shield: 0.04 x 20.98 = 0.84 per bulb turn (before: 0.13, 2.73)")
	near(puny0.total, turns * 0.04 * worth.pebble, "over N_eff")
	const stone = bulbWorthOf(bulbModelOf(rocky(), 49))
	assert.ok(stone.pebble > worth.pebble, `its best cast, the rockfall: ${stone.pebble}`)
	near(valueOf(stone).pebble, 0.21 * stone.pebble, "a rocky bulb: 0.21 of its best cast")
	const other = bulbWorthOf(bulbModelOf({ ...puny(), id: 74, name: "fire_bulb" }, 49))
	near(valueOf(other).pebble, 0.13 * other.pebble, "a model the archive does not measure: the common rate")
})

// Fiche 171 : taux d'usage du soin, mesuré sur l'archive (J9 à la version 20, 641 invocations du bulbe chétif, 161 combats ; soin du bulbe sur
// son invocateur à ses tours 0 à 3 contre le soin prévu au taux 1, forme de V̄ comprise) : 0,747 [0,687 ; 0,821] ; avant : 0,48.
test("heal use (fiche 171): a bulb heals 0.75 of its bandage on the need, the next bulb 0.75 of what the living bulbs leave", () => {
	const heal = (extra) => summonValue(worth, { attack: 0, selfHeal: 1 }, { ...facts, ...extra }).heal
	near(heal({ missing: 1000 }), 0.75 * worth.heal, "a whole bandage needed: 0.75 x 29.72 = 22.29 per bulb turn (before: 0.48, 14.27)")
	near(heal({ taken: 100, bulbs: [living()] }), 0.75 * worth.heal, "100 - 22.29 = 77.71 left after the living bulb: a whole bandage")
	near(heal({ taken: 30, bulbs: [living()] }), 0.75 * (30 - 0.75 * worth.heal), "30 - 22.29 = 7.71 left after the living bulb")
})

// Fiche 133, garde : sans autre bulbe vivant, la valeur d'avant (relevée sur le build 3f53290 ; fiche 142 : bandage × 1,0048 de critique
// espéré, relevée de nouveau sur les cas où le bulbe soigne ; fiche 171 : caillou du chétif à 0,04 au lieu de 0,13, 3,95 de moins sur les deux
// premiers cas, relevée de nouveau ; soin 0,75 au lieu de 0,48 : +8,40 et +8,77 sur les cas où le bulbe soigne, relevée de nouveau).
test("first bulb (fiche 133, guard): no other bulb alive, the value of before", () => {
	const at = (extra) => summonValue(worth, weights, { ...facts, ...extra })
	assert.equal(at({}).total.toFixed(6), "20.408344")
	assert.equal(at({ missing: 120, taken: 20 }).total.toFixed(6), "47.382502")
	assert.equal(at({ missing: 300, taken: 100, contact: 3, regained: 5, bulbContact: 1, enemyLife: 40 }).total.toFixed(6), "54.577543")
	assert.deepEqual(at({ bulbs: [] }), at({}), "an empty list: the first bulb")
})

// Fiche 108 : le caillou et la protéine ne peuvent pas faire perdre aux ennemis plus de PV qu'il ne leur en reste après mon tour. Avant :
// 24,36 que le dernier ennemi ait 600, 30, 5 ou 0 PV. Le soin, lui, ne lit que mes PV manquants.
test("enemy HP left: the damage terms never exceed what the living enemies can still lose; above it, today's value; the heal is untouched", () => {
	const today = summonValue(worth, weights, facts)
	assert.equal(today.total.toFixed(2), "20.41", "fiche 171: the pebble of the puny bulb at 0.04 (24.36 at 0.13)")
	const at = (enemyLife, extra = {}) => summonValue(worth, weights, { ...facts, ...extra, enemyLife })
	near(at(600).total, today.total, "600 HP: more than the damage of the horizon, the value of today")
	near(at(30).total, today.total, "30 HP: still more than 20.41 HP of damage")
	assert.ok(at(5).total < at(30).total && at(0).total < at(5).total, `${at(30).total} > ${at(5).total} > ${at(0).total}`)
	assert.ok(at(5).total <= 5 + 1e-9, "intact (no heal): at most the 5 HP left, in points of attack 1")
	assert.deepEqual([at(0).pebble, at(0).boost, at(0).total], [0, 0, 0], "0 HP: no damage term")
	// Blessé : le soin est le même aux quatre valeurs ; à 0 PV il ne reste que lui.
	const wounded = { missing: 120, taken: 20 }
	const heals = [600, 30, 5, 0].map((life) => at(life, wounded).heal)
	assert.ok(heals[0] > 0 && heals.every((heal) => heal === heals[0]), heals.join(" "))
	// Fiche 124 : le leurre n'est pas un dégât, il reste aussi (avant : le soin seul).
	near(at(0, wounded).total, turns * (heals[0] + at(0, wounded).decoy), "0 HP: the heal and the decoy alone")
	assert.ok(at(0, wounded).decoy > 0 && at(0, wounded).decoy === at(600, wounded).decoy, "the decoy does not read the enemy HP")
	near(at(600, wounded).total, summonValue(worth, weights, { ...facts, ...wounded }).total)
	// Jamais au-dessus de la valeur d'aujourd'hui, jamais croissante quand les PV ennemis baissent.
	for (const extra of [{}, wounded, { boosted: 2 }, { bulbs: [living()] }]) {
		const free = summonValue(worth, weights, { ...facts, ...extra }).total
		let previous = Infinity
		for (const life of [1000, 100, 30, 24, 20, 12, 8, 5, 2, 1, 0]) {
			const value = at(life, extra)
			assert.ok(value.total <= free + 1e-9 && value.total <= previous + 1e-9, `${JSON.stringify(extra)} ${life} HP: ${value.total}`)
			if (value.heal === 0) assert.ok(value.total <= weights.attack * life + 1e-9, `${life} HP: no heal, the whole value is damage, within the HP left`)
			previous = value.total
		}
	}
})

test("value does not depend on anything but its facts: the same facts give the same value (no turn, no depth)", () => {
	const a = summonValue(worth, weights, { ...facts, missing: 60, taken: 8 })
	const b = summonValue(worth, weights, { ...facts, missing: 60, taken: 8 })
	assert.deepEqual(a, b)
})

// Case d'invocation, sans simuler le bulbe : non mortelle d'abord, puis la plus proche d'un ennemi vivant, puis l'ordre ; la ligne de vue
// n'est demandée que dans cet ordre, jusqu'à la première case visible.
test("summon cell: not lethal first, then nearest to a living enemy, then order; sight asked lazily", () => {
	const model = bulbModelOf(puny(), 49)
	const at = (x, y) => ({ id: y * 100 + x, x, y })
	const cells = [at(0, 0), at(1, 0), at(2, 0), at(3, 0)]
	const foes = [at(9, 0)]
	const asked = []
	const pick = (danger, visible = () => true) => chooseSummonCell(cells, model, foes, danger, (cell) => { asked.push(cell.x); return visible(cell) })
	assert.equal(pick(() => 0).x, 3, "nearest to the enemy")
	assert.deepEqual(asked, [3], "sight asked for the first ranked cell only")
	assert.equal(pick((cell) => cell.x === 3 ? model.life : 0).x, 2, "the nearest cell is lethal (danger >= its HP): the next one")
	assert.equal(pick(() => model.life).x, 3, "all lethal: nearest")
	assert.equal(pick(() => 0, (cell) => cell.x !== 3).x, 2, "the nearest is out of sight")
	assert.equal(pick(() => 0, () => false), null, "no visible cell")
	assert.equal(chooseSummonCell(cells, model, [], () => 0, () => true).x, 0, "no enemy: the first cell")
})

// Fiche 161 (coordonnées, portées et motif lus une fois) : avec deux ennemis, la distance d'une case est celle du plus proche, égalité à
// l'ordre ; cases d'invocation : portées minimale et maximale, motif de lancer (ligne), case existante et libre, dans l'ordre dx puis dy.
test("summon cell: with two enemies, nearest to either (ties: order); summon cells follow ranges, launch pattern and order", () => {
	const model = bulbModelOf(puny(), 49)
	const at = (x, y) => ({ id: y * 100 + x, x, y })
	const cells = [at(0, 0), at(4, 0), at(8, 0)]
	assert.equal(chooseSummonCell(cells, model, [at(0, 5), at(9, 0)], () => 0, () => true).x, 8, "1 from the second enemy")
	assert.equal(chooseSummonCell(cells, model, [at(0, 1), at(9, 0)], () => 0, () => true).x, 0, "1 from either enemy: the first in order")
	const line = chip(74, "line bulb", 6, 4, [], { minRange: 2, maxRange: 3, launchType: 1 })
	const found = summonCells(line, at(5, 5), (x, y) => x === 5 && y === 2 ? null : at(x, y), (cell) => cell.x !== 7)
	assert.deepEqual(found.map((cell) => [cell.x, cell.y]), [[2, 5], [3, 5], [5, 3], [5, 7], [5, 8], [8, 5]])
})

// Équivalence (fiche 161) : sur 200 mondes aléatoires (portées, motif, cases libres, 0 à 3 ennemis, cases mortelles ou cachées), mêmes
// cases et même choix que les formules d'avant (portées et coordonnées relues à chaque case, distance relue par paire case-ennemi).
test("summon cell (fiche 161): same cells and same choice as the pairwise formulas on 200 random worlds", () => {
	const model = bulbModelOf(puny(), 49)
	let seed = 161
	const next = (n) => { seed = (seed * 16807) % 2147483647; return seed % n }
	const at = (x, y) => ({ id: y * 100 + x, x, y })
	const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	for (let world = 0; world < 200; world++) {
		const item = chip(75, "bulb", 6, 4, [], { minRange: next(3), maxRange: 1 + next(5), launchType: 1 + next(7) })
		const from = at(next(18), next(18))
		const wall = next(4)
		const cellAt = (x, y) => x < 0 || y < 0 || x > 17 || y > 17 ? null : at(x, y)
		const free = (cell) => (cell.x + cell.y) % 4 !== wall
		const expected = []
		for (let dx = -item.maxRange; dx <= item.maxRange; dx++) for (let dy = -item.maxRange; dy <= item.maxRange; dy++) {
			const range = Math.abs(dx) + Math.abs(dy)
			if (range < item.minRange || range > item.maxRange || !isCellInLaunchPattern(item.launchType, dx, dy)) continue
			const cell = cellAt(from.x + dx, from.y + dy)
			if (cell !== null && free(cell)) expected.push(cell)
		}
		const cells = summonCells(item, from, cellAt, free)
		assert.deepEqual(cells.map((cell) => cell.id), expected.map((cell) => cell.id), `world ${world}: summon cells`)
		const foes = Array.from({ length: next(4) }, () => at(next(18), next(18)))
		const danger = (cell) => ((cell.x * 7 + cell.y * 3) % 5) * model.life / 3
		const visible = (cell) => cell.y % 3 !== 0
		const ranked = cells.map((cell, order) => ({
			cell, order, lethal: danger(cell) >= model.life, reach: foes.reduce((best, foe) => Math.min(best, distance(cell, foe)), Number.POSITIVE_INFINITY)
		})).sort((a, b) => Number(a.lethal) - Number(b.lethal) || a.reach - b.reach || a.order - b.order)
		assert.equal(chooseSummonCell(cells, model, foes, danger, visible), ranked.find((entry) => visible(entry.cell))?.cell ?? null, `world ${world}: chosen cell`)
	}
})
