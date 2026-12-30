import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

// Fiche 165 : coût des ensembles d'aides (soins, boucliers) que le raffinement essaie sur un groupe (`BeamRefine.bestSupport`, `bestSummon`). Réduction
// exacte : sur des mondes aléatoires (graines fixes : puces de soin, de bouclier et de boost aux valeurs officielles de GrosPoivreau, invocation,
// allié blessé ou à protéger, 1 à 3 ennemis tuables ou non, boucliers actifs, duel, fraction de perte apprise, 2 ou 3 tours simulés), le faisceau rend
// le même meilleur enchaînement, le même faisceau (clés, scores, étapes), les mêmes candidats du tour 1 et le même nombre d'unités de travail.
// Empreinte relevée sur le code d'avant la fiche (e99f746) ; une empreinte changée veut dire une étape changée.
globalThis.Effect = {
	DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13, SUMMON: 14,
	RAW_BUFF_RESISTANCE: 42, RAW_BUFF_WISDOM: 44
}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { betterPlayedStep } = await import("../dist/Classes/Plannification/BeamRank.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

function seeded(seed) {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6d2b79f5) >>> 0
		let t = state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

// Effets aux identifiants officiels (`constant/get-all`) ; valeurs de la table officielle (`chip/get-all`) : moyenne = valeur1 + valeur2 / 2.
const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: true, launchType: 7, maxUses: -1, area: 1, features,
	currentCooldownOf: () => 0, ...extra
})
/** Puces de GrosPoivreau (combat 55393481) : soins, protections, boost et attaques ; plus Solidification et Connaissance (boosts de résistance, de sagesse). */
const POOL = {
	cure: () => chip(4, "cure", 4, 2, [feature(2, 38, 46)], { maxRange: 5 }),
	drip: () => chip(10, "drip", 5, 1, [feature(2, 40, 45)], { minRange: 2, maxRange: 6, area: 4 }),
	vaccine: () => chip(11, "vaccine", 6, 4, [feature(2, 38, 42, 3, 30)]),
	helmet: () => chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2, 30)], { maxRange: 4 }),
	armor: () => chip(22, "armor", 6, 5, [feature(6, 25, 25, 4, 30)], { maxRange: 4 }),
	rampart: () => chip(24, "rampart", 5, 2, [feature(5, 9, 10, 3, 22), feature(5, 4, 5, 3, 14)], { minRange: 2, maxRange: 7 }),
	regeneration: () => chip(35, "regeneration", 8, -1, [feature(2, 500, 500)], { maxRange: 3 }),
	loam: () => chip(89, "loam", 4, 2, [feature(12, 43, 48, 0, 22), feature(12, 13, 18, 0, 10)], { minRange: 1, maxRange: 7 }),
	wall: () => chip(23, "wall", 3, 3, [feature(5, 4, 5, 2, 30)], { maxRange: 3 }),
	solidification: () => chip(25, "solidification", 6, 5, [feature(42, 180, 200, 3)]),
	knowledge: () => chip(26, "knowledge", 5, 4, [feature(44, 250, 270, 2)]),
	protein: () => chip(8, "protein", 3, 3, [feature(3, 80, 100, 2, 30)], { maxRange: 4 }),
	spark: () => chip(18, "spark", 3, 0, [feature(1, 8, 16)], { maxRange: 10, needsLos: false }),
	pebble: () => chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { maxRange: 5 }),
	stalactite: () => chip(30, "stalactite", 6, 3, [feature(1, 64, 67)], { minRange: 2, maxRange: 7 }),
	rockfall: () => chip(32, "rockfall", 5, 1, [feature(1, 50, 58)], { minRange: 5, maxRange: 7, area: 4 })
}
const SUPPORTS = ["cure", "drip", "vaccine", "helmet", "armor", "regeneration", "wall"]
/** Bulbe chétif officiel (puny_bulb) et sa trousse, comme `combat-book-beam.test.mjs`. */
const bulbKit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })
]
const punyBulb = () => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, bulbChips: bulbKit(), bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] }
})
const bulbProfile = new LeekProfile({ attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 })
const weaponOf = (id, name, cost, damage, extra = {}) =>
	({ id, name, cost, minRange: 1, maxRange: 7, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, damage, damage + 6)], ...extra })

const WIDTH = 25
const HEIGHT = 11

/**
 * Monde aléatoire : grille 25 x 11 (quelques murs, ligne de vue coupée par eux), moi à gauche (8 à 16 PT, 2 à 5 PM, blessé ou non, force, agilité,
 * sagesse, résistance), une arme et parfois une arme de zone ; de 2 à 6 puces de soin ou de bouclier, des puces d'attaque et de boost, parfois en
 * recharge ; parfois l'invocation ; 1 à 3 ennemis à droite (PV de 60 à 1 200, boucliers) ; parfois un allié blessé. Danger : par ennemi, des coups
 * qui baissent avec la distance (parts connues, coup par coup).
 */
function world(seed) {
	const r = seeded(seed)
	const pick = (list) => list[Math.floor(r() * list.length)]
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < WIDTH; x++) for (let y = 0; y < HEIGHT; y++) cells.set(`${x},${y}`, { id: y * WIDTH + x, x, y, empty: true, obstacle: false, entity: null })
	const walls = []
	for (let i = Math.floor(r() * 5); i > 0; i--) walls.push([8 + Math.floor(r() * 9), Math.floor(r() * HEIGHT)])
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	const sight = (from, to) => {
		const steps = 2 * Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
		for (let i = 1; i < steps; i++) {
			const x = Math.round(from.x + (to.x - from.x) * i / steps)
			const y = Math.round(from.y + (to.y - from.y) * i / steps)
			if (walls.some(([wx, wy]) => wx === x && wy === y)) return false
		}
		return true
	}
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: sight }
	const free = (x0, x1) => {
		for (;;) {
			const cell = cells.get(`${x0 + Math.floor(r() * (x1 - x0))},${Math.floor(r() * HEIGHT)}`)
			if (!cell.obstacle && cell.entity === null) return cell
		}
	}
	const weapons = [weaponOf(1, "gun", 3 + Math.floor(r() * 3), 20 + Math.floor(r() * 30))]
	if (r() < 0.4) weapons.push(weaponOf(2, "blaster", 5, 30 + Math.floor(r() * 20), { maxUses: 2, area: 3, maxRange: 6 }))
	const chips = []
	const supports = SUPPORTS.filter(() => r() < 0.6)
	if (supports.length < 2) supports.push(...SUPPORTS.filter((name) => !supports.includes(name)).slice(0, 2 - supports.length))
	for (const name of supports) chips.push(POOL[name]())
	for (const name of ["protein", "solidification", "knowledge", "spark", "pebble", "stalactite", "rockfall"]) if (r() < 0.35) chips.push(POOL[name]())
	const summons = r() < 0.3
	if (summons) chips.push(punyBulb())
	for (const one of chips) if (r() < 0.15) one.currentCooldown = 1 + Math.floor(r() * 2)
	const maxLife = 500 + Math.floor(r() * 400)
	const effects = []
	if (r() < 0.3) effects.push({ type: 6, value: 10 + Math.floor(r() * 20), turns: 1 + Math.floor(r() * 3), item: 21 })
	if (r() < 0.2) effects.push({ type: 5, value: 5 + Math.floor(r() * 10), turns: 1 + Math.floor(r() * 2), item: 23 })
	if (r() < 0.2) effects.push({ type: 3, value: 50, turns: 2, item: 8 })
	const me = {
		id: 1, name: "me", level: 120, life: Math.floor(maxLife * (0.25 + 0.75 * r())), maxLife, mp: 2 + Math.floor(r() * 4), tp: 8 + Math.floor(r() * 9),
		strength: Math.floor(r() * 300), magic: 0, agility: Math.floor(r() * 150), wisdom: Math.floor(r() * 100), science: 0, resistance: Math.floor(r() * 80),
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0], weapons, chips, effects, launchedEffects: [], cell: free(2, 8),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }
	}
	if (summons) me.summon = () => 1
	me.cell.entity = me
	const foes = []
	for (let i = 1 + Math.floor(r() * 3); i > 0; i--) {
		const life = pick([60, 150, 300, 700, 1200]) + Math.floor(r() * 40)
		const enemy = {
			id: 2 + foes.length, name: `enemy${foes.length}`, life, maxLife: life + Math.floor(r() * 200), mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: r() < 0.3 ? 10 : 0, relativeShield: r() < 0.2 ? 10 : 0, effects: [], launchedEffects: [], cell: free(10, 20)
		}
		enemy.cell.entity = enemy
		foes.push(enemy)
	}
	const friends = []
	if (r() < 0.4) {
		const ally = {
			id: 50, name: "ally", level: 100, life: 200 + Math.floor(r() * 200), maxLife: 500, mp: 3, tp: 10, maxTP: 10, maxMP: 3, strength: 100, agility: 0,
			wisdom: 0, science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [],
			cell: free(1, 9), summoned: false
		}
		ally.cell.entity = ally
		friends.push(ally)
	}
	globalThis.Fight = {
		turn: 2, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me, ...friends]
	}
	const scale = 4 + Math.floor(r() * 10)
	const partsAt = (cell) => foes.flatMap((foe) => {
		const distance = Math.abs(foe.cell.x - cell.x) + Math.abs(foe.cell.y - cell.y)
		if (distance > 10) return []
		const amount = scale * (11 - distance)
		const count = 1 + (foe.id % 2)
		return [{ enemyId: foe.id, name: foe.name, damage: amount * count, hits: [{ amount, count, shielded: true }] }]
	})
	const reachable = computeReachableCells(me, me.mp, 2)
	const threat = new ThreatMap(me.id, 2, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = partsAt(cell)
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const options = {
		deepen: true, depth: r() < 0.5 ? 2 : 3, everyCandidate: seed % 2 === 0, ...(friends.length > 0 ? { allies: friends } : {}),
		...(summons ? { bulbProfile } : {}), ...(r() < 0.3 ? { standoff: { active: true, accept: 2, riskScale: 0.5, beyond: 1 } } : {}),
		...(r() < 0.5 ? { lossRateOf: (id) => 0.4 + 0.05 * (id % 4) } : {})
	}
	return { me, context: { reachable, threat }, profile: new LeekProfile(), options }
}

/**
 * Nombres à 12 chiffres significatifs dans l'empreinte : le dernier chiffre d'un calcul à virgule change d'une version de V8 à l'autre (Node 22
 * et Node 24, même code ; voir `tests/guard-value-cost.test.mjs`) ; une valeur changée par le code change bien avant le 12e chiffre.
 */
const digits = (_key, value) => (typeof value === "number" && !Number.isInteger(value) ? Number(value.toPrecision(12)) : value)
const json = (value) => JSON.stringify(value, digits)
const stepPrint = (step) => json([
	step.key, step.group, step.shotCell.id, step.finalCell.id, step.beforeMp, step.afterMp, step.combo.items, step.net, step.boosts.map((b) => b.chip.name),
	step.supports.map((s) => s.chip.name), step.allyAid === null ? null : [step.allyAid.kind, step.allyAid.chip.name, step.allyAid.ally.entity.id], step.shields,
	step.tpGain, step.tpUsed, step.danger, step.cellDanger, step.outcome, step.restored, step.lifted ?? null, step.vitality ?? null, step.ticks ?? null,
	step.retreat, step.certain, step.lethal, step.death ?? null, step.limit, step.score, step.fleePenalty, step.idleCredit, step.target?.enemy.id ?? null,
	step.target?.life ?? null, step.follow === null ? null : [step.follow.target.enemy.id, step.follow.combo.items, step.follow.net, step.follow.damage],
	step.summon === null ? null : [step.summon.cell.id, step.summon.value.total], step.zone ?? null, step.guardPhases ?? null
])
const sha = (text) => createHash("sha1").update(text).digest("hex").slice(0, 16)
const nodePrint = (node) => `${node.key}=${json(node.score)}:${sha(node.steps.map(stepPrint).join("|"))}`

/** Empreinte d'un monde : profondeur, coupure, travail, meilleur, faisceau, candidats du tour 1 (triés), groupes ; et ce que les étapes lisent. */
function printOf(seed) {
	const w = world(seed)
	const run = planBeam(w.me, w.context, w.profile, w.options)
	const { result, trace } = run
	const candidates = [...trace.candidates].sort(betterPlayedStep)
	const steps = [...candidates, ...result.beam.flatMap((node) => node.steps.slice(1))]
	const counts = {
		supported: steps.filter((step) => step.supports.length > 0).length,
		summoned: steps.filter((step) => step.summon !== null).length,
		aided: steps.filter((step) => step.allyAid !== null).length,
		// Fiche 119 : une mise à mort incertaine porte sa chance (`TurnStep.win`), `outcome` est son monde raté.
		killing: steps.filter((step) => step.supports.length > 0 && (step.outcome.kills || step.win !== undefined)).length
	}
	return {
		text: [
			`depth ${result.depth} cut ${result.cut} work ${run.work}`, `best ${result.best === null ? "-" : nodePrint(result.best)}`,
			...result.beam.map(nodePrint), `candidates ${candidates.length} ${sha(candidates.map(stepPrint).join("|"))}`,
			`groups ${sha(json([...trace.groups].map(([group, g]) => [group, g.stay.key, g.retreat?.key ?? null, g.reachedMp])))}`
		].join("\n"),
		work: run.work, counts
	}
}

test("fiche 165: the beam builds the same steps, scores, beam and plan, with the same work, as before the shared step reading (random worlds)", () => {
	const hash = createHash("sha256")
	let work = 0
	const totals = { supported: 0, summoned: 0, aided: 0, killing: 0 }
	for (let seed = 1; seed <= 80; seed++) {
		const { text, work: units, counts } = printOf(seed)
		hash.update(`${seed}\n${text}\n`)
		work += units
		for (const name of Object.keys(totals)) totals[name] += counts[name]
	}
	// Les mondes essaient des aides : soins et boucliers, invocations, aides d'allié, mises à mort avec une aide.
	// Fiche 168 (protéine du bulbe après la mienne) : 534, 115, 1 767, 52 → 538, 116, 1 766, 54. Fiche 171 (caillou du bulbe chétif) : 540, 116,
	// 1 765, 54 ; (soin du bulbe 0,75) : 538, 116, 1 768, 55. Fiche 176 (PV simulés suivants à la perte attendue) : 538, 116, 1 767, 55.
	// Fiche 180 (une copie finie par tour 1) : 537, 118, 1 770, 49 (les étapes des tours simulés comptées viennent d'autres nœuds du faisceau).
	// Fiche 119 (mise à mort sûre au jet minimal) : 536, 117, 1 770, 49. Fiche 185, commit 1 (chance P d'une mise à mort qui n'est pas la
	// dernière) : 533, 117, 1 770, 68. Commit 2 (crédit d'équipe, protection d'un allié lue sans les ennemis tués) : 533, 117, 1 766, 68.
	// Fiche 188 (mise à mort des tours simulés à c_k × P, sûre comprise, comptée par sa chance) : 540, 118, 1 765, 76.
	// Fiche 190 (chance de vie d'une cible déjà visée) : 540, 118, 1 765, 75 (graine 75 : un nœud à mise à mort aidée sort du faisceau).
	// Fiche 193 (base mesurée de la prime d'un poireau qui n'est pas le dernier) : 546, 120, 1 751, 93.
	// Part de la perte devant mes alliés (8 décembre 2026, `LossShare.ts`), relevée à la fusion avec la version 41 : 545, 119, 1 753, 91
	// (graines 6, 27 et 57). Résistance et sagesse jugées par la simulation seule (`BeamVariants.amplifies`, plus de filtre d'appariement) :
	// 578, 125, 1 843, 92 (plus de candidats à Connaissance ou Solidification). Perfusion jouable sur moi (13 décembre 2026, `BeamAimedCare.ts`) :
	// 595, 128, 1 843, 98. Soin de zone d'allié jamais proposé avec un ennemi dans sa zone (13 décembre 2026, `withoutEnemyHeals`) : 597, 128, 1 840, 98.
	// Duel : une étape sans dégâts garde son danger entier (`duelRiskOf`), relevé à la fusion des deux : 598, 128, 1 839, 98.
	// Arme de zone tirée sur une case voisine de la cible (16 décembre 2026, `withSplashItems` : armes comprises) : 601, 129, 1 837, 98.
	// Régénération seulement à une blessure sérieuse, soin sur la durée seul à PV pleins seulement si un allié est blessé (26 décembre 2026) :
	// 607, 127, 1 776, 98.
	assert.deepEqual(totals, { supported: 607, summoned: 127, aided: 1776, killing: 98 })
	// Fiche 167 (crédit d'un boost sans tir mesuré, `idleShotShare`) : empreinte relevée de nouveau, 21 mondes sur 80 changés par le seul
	// `step.idleCredit` des candidats à protéine (meilleur enchaînement, clés et scores du faisceau inchangés) ; travail 538 640 → 538 647 (graine
	// 69 : le gain est lu aussi quand la part est négative).
	// Fiche 168 (`SummonFacts.boosted` : tours de ma force boostée, la protéine du bulbe vaut les tours d'après au lieu de 0) : relevée de
	// nouveau (aussi sous Node 24), 7 mondes sur 80 changés (graines 8, 13, 39, 41, 46, 62, 77 : valeur des invocations faites boosté) ; le
	// meilleur enchaînement change dans 1 (graine 62 : protéine + invocation au tour 1, puis le tir du tour 2 sans relancer la protéine), les
	// clés du faisceau dans 2 (46, 62) ; travail 538 647 → 538 901 (graine 39 : +358, la correction d'une invocation faite boosté s'ouvre).
	// Fiche 171 (taux d'usage du caillou par modèle de bulbe : chétif 0,04 au lieu de 0,13) : relevée de nouveau (aussi sous Node 24), 24 mondes
	// sur 80 changés (valeur des invocations du bulbe chétif) ; le meilleur enchaînement change dans 2 (graine 17 : une aide au lieu de
	// l'invocation du tour 1 ; graine 48 : l'aide sans l'invocation), les clés du faisceau dans 8 (5, 7, 8, 17, 22, 48, 56, 71) ; travail
	// 538 901 → 538 072 (graines 37 et 48). Fiche 171 (taux d'usage du soin du bulbe 0,48 → 0,75) : relevée de nouveau (aussi sous Node 24), les
	// mêmes 24 mondes changés ; le meilleur enchaînement change dans 4 (graine 5 : une invocation au lieu d'un tir au tour 1 ; 17 et 48 :
	// l'invocation revient ; 79 : invocation sur une autre case), les clés du faisceau dans 11 ; travail 538 072 → 539 226 (graine 48 : +1 117).
	// Fiche 175 (un soutien n'exempte la fuite sans tir que si l'étape le crédite) : relevée de nouveau (aussi sous Node 24), 3 mondes sur 80
	// changés par les seuls candidats du tour 1 (graines 8 et 71 : casque sur une case à danger 0 ; 44 : casque sur une case dont le reste de
	// bouclier actif couvre déjà le danger ; recul sans tir + casque crédité 0, pénalisé comme le recul seul) ; meilleur enchaînement et faisceau
	// inchangés ; travail 539 226 → 539 316 (graine 71 : +90, autres étapes du tour 1 gardées).
	// Fiche 176 (mes PV au tour simulé suivant perdent la perte attendue du score, fraction apprise × exposition, au lieu de 0,8 × exposition) :
	// relevée de nouveau, 24 mondes sur 80 changés (PV et limite létale des tours simulés) ; meilleur enchaînement inchangé partout, clés du
	// faisceau changées dans 1 (graine 27 : au rang 5, l'enchaînement à soin d'allié au tour 2 cède la place à un autre sans aide) ; candidats
	// du tour 1 et travail inchangés.
	// Fiche 180 (un enchaînement fini, sans ennemi vivant, ne garde que la meilleure copie de son tour 1 : `selectNodes`) : relevée de nouveau,
	// 13 mondes sur 80 changés (faisceau : d'autres tours 1, ou d'autres nœuds, à la place des copies finies). Meilleur enchaînement changé
	// dans 2, à un score plus haut : graine 41 (198,02 → 200,93 : invocation au tour 1 au lieu d'un tir, niveau 3 développé sur un autre tour 1)
	// et 49 (même tour 1, 284,80 → 291,08 : le niveau 3 s'ouvre) ; profondeur 2 → 3 dans 2 (11 : copies recopiées sans travail ; 49) ;
	// candidats du tour 1 inchangés ; travail 539 316 → 542 395 (graines 26, 41, 49).
	// Fiche 181 (un tour simulé qui suit une phase adverse juge sa mort sur deux mondes : touché à 0,713 × l'exposition, ou non) : relevée de
	// nouveau, 25 mondes sur 80 changés, hachages des étapes seuls (`step.limit` des tours simulés : celle du monde où il touche). Meilleur
	// enchaînement, clés et scores du faisceau, profondeurs, candidats du tour 1, comptes et travail inchangés partout.
	// Fiche 183 (contact du bulbe mesuré : 0 s'il tire ce tour, sinon 1 tour de retard + l'écart à combler ; invocation à venir sur une case
	// inconnue) : relevée de nouveau (aussi sous Node 24), 24 mondes sur 80 changés (valeur de la prochaine invocation au-delà de l'horizon,
	// valeur des invocations du tour 1 dans 6 : graines 6, 13, 36, 39, 42, 77). Meilleur enchaînement et clés du faisceau inchangés partout,
	// scores un peu plus bas ; profondeurs et comptes inchangés ; travail 542 395 → 543 155 (graines 6 : +143, 29 : +108, 36 : +99).
	// Fiche 119, commit 1 (une mise à mort est sûre quand le jet minimal du combo tue, plus sur 1,1 x PV de la moyenne) : relevée de nouveau,
	// 12 mondes sur 80 changés. Meilleur enchaînement changé dans 1 (graine 30 : 414,19 → 461,09 ; au tour 2, 168,3 de moyenne sur 154 PV,
	// sous la marge, tuent au jet minimal : suite sur l'autre ennemi, niveau 3 ouvert, profondeur 2 → 3) ; même meilleur plus bas dans 1
	// (graine 6 : 425,90 → 407,90 ; 204,6 de moyenne sur 184 PV ne tuent plus à coup sûr, la part de la cible reste dans le danger, 36 → 72) ;
	// clés du faisceau dans 5 (6, 21, 30, 63, 80) ; travail 543 155 → 546 841 (graines 6 : +555, 30 : +2 495, 63 : +753).
	// Fiche 119, commit 2 (mise à mort incertaine du dernier ennemi : P × monde gagné + (1 − P) × monde raté) : relevée (aussi sous Node 24), 13 mondes
	// sur 80 changés, 43 étapes portent une chance. Meilleur enchaînement changé dans 1 (graine 55 : 474,24 → 441,18 ; le tour 1 ne finit plus
	// l'enchaînement, le monde raté joue un tour 2), même meilleur à un autre score dans 3 (6, 14, 23), clés du faisceau dans 6 (16, 30, 34, 36,
	// 63, 74) ; comptes inchangés (les mises à mort incertaines comptées par leur chance) ; travail 546 841 → 549 525 (graines 55 : +1 343, 63 :
	// +1 389).
	// Fiche 185, commit 1 (une mise à mort incertaine d'un ennemi qui n'est pas le dernier vaut P × monde tué + (1 − P) × monde raté, au lieu
	// d'une mise à mort entière sans retirer sa part du danger ; état suivant : le monde raté) : relevée (aussi sous Node 24), 27 mondes sur 80
	// changés. Meilleur enchaînement changé dans 4, plus bas (graines 6 : 407,48 → 391,51, l'attaque sur #2 à 184 PV vaut P 0,73 ; 46 : 771,50 →
	// 735,41, #4 à 307 PV à P 0,74 ; 30 : 461,09 → 414,19, profondeur 3 → 2 ; 7 : 307,01 → 306,87), même meilleur à un autre score dans 3 (3, 9,
	// 40) ; clés du faisceau dans 9 (6, 7, 17, 23, 30, 46, 63, 76, 80), candidats du tour 1 dans 13 ; travail 549 525 → 550 213.
	// Fiche 185, commit 2 (une mise à mort vaut aussi les PV que la cible n'ôtera plus à mes poireaux alliés, `BeamTeam.ts` ; protection d'un
	// allié lue sans les ennemis tués) : relevée (aussi sous Node 24), 20 mondes sur 80 changés. Même meilleur enchaînement à un score plus haut
	// dans 4 (graines 21 : 401,06 → 401,41 ; 46 : 735,41 → 737,23 ; 62 : 392,79 → 394,17 ; 73 : 369,73 → 374,16), clés du faisceau dans 1 (73),
	// candidats du tour 1 dans 3 (27, 46, 73) ; travail 550 213 → 550 823 (lecture des parts par état et tour, protection relue sans les morts).
	// Fiche 185, correctif (à P = 1 à l'arrondi près, le monde raté d'un ennemi qui n'est pas le dernier ôte ses PV, `missedLoss` ; avant : la
	// part constante des dégâts) : relevée (aussi sous Node 24), 2 mondes sur 80 changés (63, 80), dans les seules étapes (dégâts du monde
	// raté) : scores, meilleur enchaînement, clés du faisceau et travail inchangés (le monde raté n'a aucun poids).
	// Fiche 188 (au tour simulé k, une mise à mort vaut c_k × P, une sûre c_k : 0,79 puis 0,49 ; l'étape est le monde raté) : relevée (aussi sous
	// Node 24), 39 mondes sur 80 changés. Tour 1 du meilleur enchaînement inchangé partout ; ses tours simulés changés dans 10 (graines 7, 11,
	// 30, 62, 63, 65, 72, 74, 75, 79), même meilleur plus bas dans 19 autres (36 : 609,52 → 569,09 ; 67 : 1 127,80 → 1 079,95) ; clés du faisceau
	// dans 25 ; candidats du tour 1 et profondeurs inchangés ; travail 550 823 → 553 346 (graines 41 : +1 545, 11 : +1 269).
	// Fiche 190 (une mise à mort incertaine laisse sa cible en vie à a − q, `SimEnemy.alive` ; ses gains ensuite pesés d'autant) : relevée (aussi
	// sous Node 24), 8 mondes sur 80 changés. Meilleur enchaînement inchangé partout, même meilleur plus bas dans 1 (graine 40 : 336,14 →
	// 336,10) ; clés du faisceau dans 3 (6 : un nœud 371,01 → 361,73 ; 46 : 693,80 → 687,57 ; 75 : 205,74 → 205,57, un autre nœud prend sa
	// place), scores dans 3 autres (40, 63, 67) ; candidats du tour 1 et profondeurs inchangés ; travail 553 346 → 553 660 (graine 78 : +330).
	// Fiche 193 (la mort d'un poireau ennemi qui n'est pas le dernier vaut 434 + 0,19 × sa part du danger de nos cases, au lieu des PV ôtés) :
	// relevée (aussi sous Node 24), 34 mondes sur 80 changés. Meilleur enchaînement changé dans 15 (graines 6, 17, 27, 29, 37, 44, 45, 46, 48, 54,
	// 63, 67, 70, 78, 80 ; 63 : 803,01 → 1 045,85), même meilleur à un autre score dans 15 (34 : 434,53 → 575,03) ; profondeur 3 → 2 dans 2 (45
	// et 78 : les mises à mort plus tôt finissent l'enchaînement) ; candidats du tour 1 dans 14 ; travail 553 660 → 538 526 (graines 45 : −7 962,
	// 78 : −3 101, 7 : −2 177, 46 : +1 978).
	// Part de la perte devant mes alliés (8 décembre 2026, `LossShare.ts` : en équipe, la fraction de chaque ennemi monte quand ma case est
	// devant mon allié le plus proche de lui ; à hauteur et derrière : la part moyenne, comme Master), relevée à la fusion avec la version 41
	// (Node 22 seul), monde par monde contre Master (54af362, empreinte dacd0d4ea070c1ea retrouvée) : 12 mondes sur 80 changés, tous parmi les
	// 20 qui ont un allié ET une fraction apprise (`lossRateOf`) : graines 5, 6, 11, 24, 27, 31, 46, 48, 57, 62, 66, 67 (perte attendue des
	// étapes devant, donc scores et PV simulés). Les 68 autres : inchangés. Meilleur enchaînement changé dans 2 (graines 27 et 66) ; clés du
	// faisceau dans 4 (6, 27, 57, 66) ; profondeurs inchangées ; travail 538 526 → 537 058 (graines 27 : −1 473, 66 : +52, 46 : −43, 62 : −6,
	// 57 : +2).
	// Fiche 194 (la zone de tir de la marche ne lit la visée d'éclaboussure que si aucun item direct n'y tire) : relevée de nouveau (aussi sous
	// Node 24). Travail 538 526 → 523 395 dans 17 mondes sur 80 (graines 72 : −2 053, 77 : −1 571, 26 : −1 311 ; tables de visée non
	// construites) ; étapes, scores, faisceau, plan, candidats et groupes inchangés partout (empreinte sans le travail identique).
	// Sur Master seul : 523 395, empreinte 1a6e2600e12a0931.
	// Fusion de la version 42 avec la part de la perte devant (Node 22 seul), monde par monde contre les deux côtés : l'empreinte sans le
	// travail est celle de la branche d'avant fusion (537 058, 2346674a2ffbddf2) dans les 80 mondes ; le travail baisse dans les 17 mondes de la
	// fiche 194, des mêmes écarts que sur Master (−15 131 ; graine 57 : −955 au lieu de −957, la part y coûte +2) : 537 058 → 521 927, soit
	// 523 395 − 1 468 (la part : graines 27, 46, 62, 57, 66). Les deux effets s'ajoutent.
	// Résistance et sagesse jugées par la simulation seule (plus de filtre d'appariement : une variante de Solidification ou de Connaissance
	// dès qu'un de mes objets lit la statistique, `BeamVariants.amplifies`) : relevée de nouveau (Node 22 seul), monde par monde contre 3b7f629 :
	// 33 mondes sur 80 changés. Meilleur enchaînement changé dans 10, toujours à un score plus haut ou égal (graines 4, 11, 14, 15, 36, 37, 39,
	// 62, 74 : Connaissance au tour 1 pour amplifier un soin, une aide de soin ou le vol de vie du tour 2 ; 15 : 105,63 → 145,88, soin du
	// vaccin au tour 2 150,9 → 225,0 ; 74 : 479,36 → 567,89 ; 28 : même score, autre clé), clés du faisceau dans 17 ; profondeurs inchangées ;
	// candidats du tour 1 jusqu'à deux fois plus nombreux (19 mondes) ; travail 521 927 → 554 517 (+6,2 % ; graines 58 : +4 452, 41 : +3 240).
	// Perfusion (puce des mondes, portée 2 à 6, cercle 2) jouable sur moi (13 décembre 2026, `BeamAimedCare.ts` : soutien visé sur une case à 2 dont
	// la zone me couvre à 0,6 et ne couvre aucun ennemi) : relevée de nouveau (Node 22 seul), monde par monde contre d127f18 : 53 mondes sur 80
	// changés. Meilleur enchaînement changé dans 10 : plus haut dans 8 (graines 2, 3, 4 : 90,63 → 147,22, 11, 36, 40, 47 : 43,30 → 79,54, 74), même
	// score dans 1 (43), plus bas dans 1 (41 : 181,90 → 176,09 ; les tours 1 à Perfusion évincent du faisceau celui de l'invocation, largeur fixe) ;
	// clés du faisceau dans 17, candidats du tour 1 dans 20 ; profondeurs inchangées ; travail 554 517 → 568 176 (+2,5 % ; graines 46 : +1 106,
	// 67 : +1 119, 18 : +1 044).
	// Soin de zone d'allié écarté quand sa zone couvre un ennemi (13 décembre 2026, `BeamAllyAids.withoutEnemyHeals`, combat 55786859 T8) : relevée de
	// nouveau ; moins d'aides essayées, travail 568 176 → 567 341.
	// Duel (13 décembre 2026, `BookStandoff.duelRiskOf` : une étape sans dégâts garde son danger entier, au lieu de × `riskScale`) : relevée de
	// nouveau (Node 22 seul), monde par monde contre abf4272b : 10 mondes sur 80 changés, tous parmi les 27 en duel (graines 3, 8, 19, 21, 25, 27,
	// 34, 56, 58, 79) ; les 53 hors duel sont identiques. Candidats du tour 1 changés dans les 10 (scores des étapes sans tir) ; meilleur
	// enchaînement et clés du faisceau changés dans 1 (graine 56 : 401,80 → 408,95, tour 1 sans tir sur une autre case, travail 7 402 → 7 302) ;
	// profondeurs inchangées ; travail 568 176 → 568 076 seul ; à la fusion des deux changements : 567 241.
	// Arme de zone tirée sur une case voisine de la cible (16 décembre 2026) : 567 241 → 593 102 (+4,6 %, items d'éclaboussure des armes de zone).
	// Courbe de mort du poireau recalée (18 décembre 2026, `LEEK_DEATH`) : empreinte relevée de nouveau (scores des tours mortels), comptes et
	// travail inchangés.
	// Cases du tour joué lues celles d'où le plus d'items portent d'abord (20 décembre 2026, `BeamReadOrder.firingFirst`) : empreinte relevée de
	// nouveau, monde par monde contre la version d'avant : seul l'ordre d'apparition des groupes change, dans 3 mondes sur 80 ; meilleur
	// enchaînement, faisceau, candidats, comptes et travail inchangés.
	// Régénération et soin sur la durée seulement quand quelqu'un est blessé (26 décembre 2026) : 593 102 → 596 363, empreinte relevée de nouveau.
	// Visée de zone : un niveau dont aucune case visée n'est à portée n'est pas parcouru (`BookAim.bestCell`) : 596 363 → 579 259 ; empreinte
	// sans le travail identique dans les 80 mondes (bbf052f4aca23fb5).
	assert.equal(work, 579259)
	assert.equal(hash.digest("hex").slice(0, 16), "053b89ce0be8121f")
})
