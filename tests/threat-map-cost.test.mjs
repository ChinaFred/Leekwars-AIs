import assert from "node:assert/strict"
import test from "node:test"

// Fiche 219 : coût de la carte de danger. Les réductions de coût de `buildThreatMap` sont exactes : sur des mondes aléatoires (graines
// fixes : obstacles, plusieurs ennemis, armes et puces de zone, lasers, motifs de lancer, boosts de force, de PT et de PM, sauts, attractions,
// corps de mon camp qu'un ennemi peut tuer, entités qui bouchent la vue), chaque carte est la même case par case (danger, coût en PM, parts
// par ennemi avec tous leurs champs, `truncated`), et ses relectures aussi (`withoutBodies`, `withFewerMp`, `withFewerTp`, `reachOf`,
// `collateralAt`) : une empreinte changée veut dire une carte changée. Les paires examinées et les appels à `Field.lineOfSight` sont comptés à
// part : ils ne baissent que si la recherche du meilleur tir lit moins de cases de tir.
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
// Identifiants officiels (`Effect.java`) ; saut (10) et attraction (46) sont lus par leurs constantes (`Movement.ts`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }

const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap, GeometricShotCells } = await import("../dist/Classes/Context/ThreatMap.js")
const { prepareOptions } = await import("../dist/Classes/Context/ThreatOptions.js")
const { pairOutcome, topOf } = await import("../dist/Classes/Context/ThreatOutcome.js")
const { planShots } = await import("../dist/Classes/Context/ShotPlan.js")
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

/**
 * Grille `width` × `height`. Ligne de vue : le segment échantillonné ne traverse ni obstacle ni entité (hors départ, arrivée, entité #1 qui
 * appelle et entités `ignored`, comme `Field.lineOfSight(from, to, ids)` du moteur). Chaque lecture de `cell.obstacle` est comptée.
 */
function makeGrid(width, height, isObstacle) {
	const cells = new Map()
	const blockedAt = new Set()
	const stats = { lineOfSight: 0, obstacle: 0 }
	for (let x = 0; x < width; x++) {
		for (let y = 0; y < height; y++) {
			const blocked = isObstacle(x, y)
			const cell = {
				id: y * width + x, x, y, entity: null,
				get obstacle() { stats.obstacle++; return blocked },
				get empty() { return !blocked && this.entity === null }
			}
			cells.set(`${x},${y}`, cell)
			if (blocked) blockedAt.add(cell)
		}
	}
	globalThis.Field = {
		cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null,
		lineOfSight(from, to, ignored = []) {
			stats.lineOfSight++
			const steps = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y))
			for (let i = 1; i < steps; i++) {
				const x = Math.round(from.x + ((to.x - from.x) * i) / steps)
				const y = Math.round(from.y + ((to.y - from.y) * i) / steps)
				if ((x === from.x && y === from.y) || (x === to.x && y === to.y)) continue
				const cell = cells.get(`${x},${y}`)
				if (cell === undefined) continue
				if (blockedAt.has(cell) || (cell.entity !== null && cell.entity.id !== 1 && !ignored.includes(cell.entity.id))) return false
			}
			return true
		}
	}
	return { cells, stats, free: () => [...cells.values()].filter((cell) => !blockedAt.has(cell) && cell.entity === null) }
}

let nextId = 1000
const AREAS = [1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12]
const damage = (r, low, high) => ({ type: 1, minValue: low + Math.floor(r() * 20), maxValue: high + Math.floor(r() * 40), turns: 0, targets: 31, modifiers: 0 })
const item = (r, chip) => {
	const minRange = chip ? Math.floor(r() * 3) : 1 + Math.floor(r() * 3)
	return {
		id: nextId++, name: chip ? "c" : "w", cost: 1 + Math.floor(r() * 6), minRange, maxRange: minRange + Math.floor(r() * 8),
		needsLos: r() < 0.6, launchType: r() < 0.5 ? 7 : 1 + Math.floor(r() * 7), area: AREAS[Math.floor(r() * AREAS.length)],
		maxUses: r() < 0.3 ? 1 + Math.floor(r() * 3) : -1, ...(chip ? { cooldown: 0 } : {}), features: [damage(r, 10, 40)]
	}
}
const boost = (type, cost, gain) => ({
	id: nextId++, name: "b", cost, minRange: 0, maxRange: 0, needsLos: false, cooldown: 0, launchType: 7, area: 1, maxUses: -1,
	features: [{ type, minValue: gain, maxValue: gain, turns: 2, targets: 31, modifiers: 0 }]
})
const jump = () => ({ id: nextId++, name: "jump", cost: 4, cooldown: 3, minRange: 1, maxRange: 3, launchType: 7, needsLos: false, area: 1, maxUses: -1,
	features: [{ type: 10, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }] })
const grapple = () => ({ id: nextId++, name: "grapple", cost: 3, cooldown: 0, minRange: 1, maxRange: 8, launchType: 1, needsLos: true, area: 13, maxUses: 4,
	features: [{ type: 46, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }] })

/** Monde de la graine : ma case et mes PM, 1 à 3 ennemis armés, 0 à 2 corps de mon camp. `simple` : sans boost de PM, saut ni attraction. */
function scenario(seed, { simple = false } = {}) {
	const r = seeded(seed)
	nextId = 1000 + 100 * seed
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const width = int(12, 18)
	const height = int(12, 18)
	const density = r() * 0.2
	const grid = makeGrid(width, height, () => r() < density)
	const free = grid.free()
	const place = (entity) => {
		const cell = free.splice(int(0, free.length - 1), 1)[0]
		cell.entity = entity
		entity.cell = cell
		return entity
	}
	const me = place({ id: 1, name: "me", summoned: false })
	const bodies = Array.from({ length: int(0, 3) }, (_, i) => {
		const body = place({ id: 10 + i })
		return { id: body.id, x: body.cell.x, y: body.cell.y, cell: body.cell, life: int(5, 150), summoned: r() < 0.5,
			absoluteShield: r() < 0.3 ? int(5, 40) : 0, relativeShield: r() < 0.3 ? int(5, 40) : 0 }
	})
	const enemies = Array.from({ length: int(1, 3) }, (_, i) => {
		const entity = place({ id: 2 + i })
		const weapons = Array.from({ length: int(0, 3) }, () => item(r, false))
		const boosts = []
		if (r() < 0.4) boosts.push(boost(3, int(1, 4), int(20, 120)))
		if (r() < 0.3) boosts.push(boost(8, int(1, 3), int(1, 3)))
		if (!simple && r() < 0.35) boosts.push(boost(7, int(1, 3), int(1, 3)))
		return {
			entity, mp: r() < 0.15 ? 0 : int(1, 5),
			input: {
				id: entity.id, name: `e${entity.id}`, strength: r() < 0.3 ? 0 : int(0, 250), tp: int(4, 16), weapon: weapons[0] ?? null,
				otherWeapons: weapons.slice(1), chips: Array.from({ length: int(0, 5) }, () => item(r, true)), boosts,
				...(!simple && r() < 0.3 ? { leaps: [jump()] } : {}), ...(!simple && r() < 0.2 ? { pulls: [grapple()] } : {}),
				science: 0, magic: 0, power: 0, wisdom: 0, life: int(100, 900), summoned: false
			}
		}
	})
	const inputs = enemies.map(({ entity, mp, input }) => ({ ...input, reachable: computeReachableCells(entity, mp, 1, { ignoreEntityId: me.id }) }))
	return { grid, me, myReach: computeReachableCells(me, int(0, 4), 1), inputs, bodies }
}

/** Texte stable d'une valeur de la carte : une case par ses coordonnées, un item par son id, nombres à pleine précision. */
function stable(value) {
	return JSON.stringify(value, (key, field) => {
		if (field !== null && typeof field === "object" && "features" in field) return `item#${field.id}`
		if (field !== null && typeof field === "object" && "entity" in field && "x" in field) return `cell(${field.x},${field.y})`
		if (field instanceof Map) return [...field]
		return field
	})
}

/** FNV-1a 32 bits. */
function fnv(text) {
	let hash = 0x811c9dc5
	for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0
	return hash.toString(16).padStart(8, "0")
}

/** Carte de la graine et ses relectures, en texte stable ; compteurs de variété du jeu d'essai. */
function footprint(seed, counts) {
	const { grid, me, myReach, inputs, bodies } = scenario(seed)
	const map = buildThreatMap(me, myReach, inputs, 1, { bodies })
	const cells = [...map.entries()]
	const rows = cells.map((entry) => [entry.cell, entry.mpCost, entry.danger, entry.breakdown])
	const rereads = cells.slice(0, 4).map((entry) => [
		map.withoutBodies(entry.cell, inputs.slice(0, 1).map((input) => ({ id: input.id, x: input.reachable.startCell.x, y: input.reachable.startCell.y }))),
		inputs.map((input) => map.withFewerMp(entry.cell, input.id, 1)),
		entry.breakdown.map((part) => map.withFewerTp(part, 2)),
		map.collateralAt(entry.cell)
	])
	const reach = inputs.map((input) => [1, 3, 6, 9].map((distance) => map.reachOf(input.id)?.(distance, 1) ?? null))
	counts.cells += cells.length
	for (const entry of cells) {
		if (entry.danger > 0) counts.threatened++
		for (const part of entry.breakdown) {
			if (part.killed !== undefined) counts.killed++
			if (part.mpGain !== undefined) counts.mpGain++
			if (part.leap !== undefined) counts.leap++
			if (part.pull !== undefined) counts.pull++
		}
	}
	counts.lineOfSight += grid.stats.lineOfSight
	counts.pairs += map.pairsEvaluated
	counts.sights += map.lineOfSightCalls
	return stable([map.truncated, rows, rereads, reach])
}

test("fiche 219: on random worlds the danger map and its rereads are identical case by case to the map before the cost reductions", () => {
	const counts = { cells: 0, threatened: 0, killed: 0, mpGain: 0, leap: 0, pull: 0, lineOfSight: 0, pairs: 0, sights: 0 }
	let text = ""
	for (let seed = 1; seed <= 160; seed++) text += footprint(seed, counts) + "\n"
	// Le jeu d'essai exerce réellement ce que la carte sait lire (sinon l'égalité ne prouverait rien).
	assert.ok(counts.cells > 1500 && counts.threatened > 800, JSON.stringify(counts))
	assert.ok(counts.killed > 10 && counts.mpGain > 100 && counts.leap > 100 && counts.pull > 5 && counts.lineOfSight > 5000, JSON.stringify(counts))
	// Saut combiné à un boost de PM (Bottes, marche, saut, tir ; défaites contre Padamm du 23 décembre 2026) : empreinte refaite.
	assert.equal(fnv(text), "6a112e33", JSON.stringify(counts))
	// Arrêt dès qu'une paire atteint le plus grand plan de l'option (`bestThreat`) : 9 348 paires et 6 964 lignes de vue sans lui, même carte.
	assert.deepEqual([counts.pairs, counts.sights], [9013, 6723])
})

// Préparations gardées d'une carte à l'autre du tour (`ThreatMapOptions.prepared`, tenu par `EnemyMemory`) : la carte d'une zone plus large
// (boost de PM, saut) reprend les options des ennemis de la carte du tour, zones de saut et à PM gagnés comprises, au lieu de les refaire ;
// seules les cases de tir d'une option de saut sont relues pour la nouvelle zone. Même carte et mêmes relectures que sans elles.
test("prepared options kept from the turn map: the map of a wider zone is the same, and the enemies' zones are not walked again", () => {
	let kept = 0
	let fresh = 0
	let leaps = 0
	for (let seed = 1; seed <= 160; seed++) {
		const { grid, me, myReach, inputs, bodies } = scenario(seed)
		const wide = computeReachableCells(me, myReach.mp + 3, 1)
		const text = (map) => {
			const cells = [...map.entries()]
			return stable([map.truncated, cells.map((entry) => [entry.cell, entry.mpCost, entry.danger, entry.breakdown]),
				cells.slice(0, 4).map((entry) => [
					inputs.map((input) => map.withFewerMp(entry.cell, input.id, 1)), entry.breakdown.map((part) => map.withFewerTp(part, 2)),
					map.collateralAt(entry.cell)
				]), inputs.map((input) => [1, 3, 6, 9].map((distance) => map.reachOf(input.id)?.(distance, 1) ?? null))])
		}
		const prepared = { owner: me.id, entries: new Map() }
		const turn = buildThreatMap(me, myReach, inputs, 1, { bodies, prepared })
		let before = grid.stats.obstacle
		const reused = buildThreatMap(me, wide, inputs, 1, { bodies, known: turn, prepared })
		kept += grid.stats.obstacle - before
		const alone = buildThreatMap(me, myReach, inputs, 1, { bodies })
		before = grid.stats.obstacle
		const rebuilt = buildThreatMap(me, wide, inputs, 1, { bodies, known: alone })
		fresh += grid.stats.obstacle - before
		assert.equal(text(reused), text(rebuilt), `seed ${seed}`)
		for (const entry of reused.entries()) for (const part of entry.breakdown) if (part.leap !== undefined) leaps++
		// Une préparation gardée pour une autre entité n'est pas lue.
		if (seed <= 20) assert.equal(text(buildThreatMap(me, wide, inputs, 1, { bodies, known: alone, prepared: { owner: 99, entries: prepared.entries } })), text(rebuilt))
	}
	assert.ok(leaps > 100, `${leaps} parts through a leap`)
	// Lectures de `cell.obstacle` pendant la carte de la zone large : 11 437 avec les préparations gardées, 20 862 sans.
	assert.ok(kept < 0.6 * fresh, `${kept} reads with kept options, ${fresh} without`)
})

// En combat, `cell.obstacle` est un accesseur facturé (10 opérations, `isObstacle`). La recherche des cases visées par l'éclaboussure le lisait
// pour chaque case visée de chaque paire (case de tir, case de la carte) ; mondes sans boost de PM, saut, attraction ni corps (aucune zone
// refaite pendant la carte) : chaque case n'est plus lue qu'une fois par carte.
test("fiche 219: building a danger map reads each cell's obstacle flag at most once", () => {
	let reads = 0
	let worst = 0
	for (let seed = 1; seed <= 60; seed++) {
		const { grid, me, myReach, inputs } = scenario(seed, { simple: true })
		const before = grid.stats.obstacle
		buildThreatMap(me, myReach, inputs, 1)
		const used = grid.stats.obstacle - before
		reads += used
		worst = Math.max(worst, used / grid.cells.size)
	}
	assert.ok(reads > 500, `reads ${reads}`)
	assert.ok(worst <= 1, `reads ${reads}, worst ${worst.toFixed(2)} per cell`)
})

// Règle « qui me vise » lue case par case (`ThreatMapOptions.aims`, tournoi d'IA en équipe et en guerre) : sur une case, un ennemi qui ne m'y
// vise pas ne pèse rien ; les autres parts sont celles de la carte complète. Un ennemi qui ne me vise sur aucune case n'est pas préparé.
test("aims per cell: the map keeps exactly the parts of the enemies that aim at me on the cell, and never prepares an enemy that aims nowhere", () => {
	let kept = 0
	let dropped = 0
	let unprepared = 0
	for (let seed = 1; seed <= 120; seed++) {
		const { grid, me, myReach, inputs, bodies } = scenario(seed)
		const full = buildThreatMap(me, myReach, inputs, 1, { bodies })
		// Chaque ennemi me vise à au plus `limit` cases de lui ; le premier, une graine sur trois, nulle part.
		const limit = 3 + (seed % 6)
		const nowhere = seed % 3 === 0 ? inputs[0].id : -1
		const start = new Map(inputs.map((input) => [input.id, input.reachable.startCell]))
		const aims = (id, x, y) => id !== nowhere && Math.abs(start.get(id).x - x) + Math.abs(start.get(id).y - y) <= limit
		const before = grid.stats.obstacle
		const map = buildThreatMap(me, myReach, inputs, 1, { bodies, aims })
		const reads = grid.stats.obstacle - before
		for (const entry of full.entries()) {
			const parts = entry.breakdown.filter((part) => aims(part.enemyId, entry.cell.x, entry.cell.y))
			kept += parts.length
			dropped += entry.breakdown.length - parts.length
			const mine = map.entryAt(entry.cell)
			assert.equal(stable(mine.breakdown), stable(parts), `seed ${seed} cell ${entry.cell.x},${entry.cell.y}`)
			assert.equal(mine.danger, parts.reduce((sum, part) => sum + part.damage, 0), `seed ${seed}`)
			for (const input of inputs) {
				if (!aims(input.id, entry.cell.x, entry.cell.y)) assert.equal(map.withFewerMp(entry.cell, input.id, 1) ?? null, null, `seed ${seed}`)
			}
		}
		if (nowhere >= 0) {
			unprepared++
			assert.equal(map.reachOf(nowhere), null, `seed ${seed}: an enemy that aims nowhere has no prepared option`)
			if (inputs.length === 1) assert.equal(reads, 0, `seed ${seed}: nothing read for the only enemy`)
		}
	}
	assert.ok(kept > 300 && dropped > 300 && unprepared >= 40, `${kept} parts kept, ${dropped} dropped, ${unprepared} enemies aiming nowhere`)
})

// Carte coupée et règle « qui me vise » lue case par case (manche Battle royale du tournoi d'IA, 26 décembre 2026) : la carte lisait les cases
// par coût croissant et s'arrêtait à son plafond avant les cases loin de tous, celles où personne ne me vise. Elles sont lues quand même, sans
// aucune paire, à la valeur de la carte complète ; `aimersAt` dit quels ennemis préparés visent une case, lue ou non.
test("aims per cell, cut map: the cells no enemy aims at are still read; aimersAt lists the enemies that aim at a cell", () => {
	let cut = 0
	let free = 0
	let unread = 0
	for (let seed = 1; seed <= 120; seed++) {
		const { me, myReach, inputs, bodies } = scenario(seed)
		const limit = 2 + (seed % 4)
		const start = new Map(inputs.map((input) => [input.id, input.reachable.startCell]))
		const aims = (id, x, y) => Math.abs(start.get(id).x - x) + Math.abs(start.get(id).y - y) <= limit
		const full = buildThreatMap(me, myReach, inputs, 1, { bodies, aims })
		const map = buildThreatMap(me, myReach, inputs, 1, { bodies, aims, maxPairs: 1 })
		assert.equal(buildThreatMap(me, myReach, inputs, 1, { bodies }).aimersAt(myReach.startCell), null, "no per-cell rule: no list")
		if (full.truncated || !map.truncated) continue
		cut++
		for (const entry of full.entries()) {
			const aimers = map.aimersAt(entry.cell)
			assert.ok(aimers.every((id) => aims(id, entry.cell.x, entry.cell.y)), `seed ${seed}`)
			assert.ok(entry.breakdown.every((part) => aimers.includes(part.enemyId)), `seed ${seed}: every part comes from an aimer`)
			const mine = map.entryAt(entry.cell)
			if (aimers.length === 0) {
				free++
				assert.ok(mine !== null, `seed ${seed} cell ${entry.cell.x},${entry.cell.y}: read although the map is cut`)
				assert.deepEqual([mine.danger, mine.breakdown.length], [entry.danger, 0], `seed ${seed}`)
			} else if (mine === null) unread++
			else assert.equal(stable(mine.breakdown), stable(entry.breakdown), `seed ${seed}: a cell read before the cut`)
		}
	}
	assert.ok(cut >= 40 && free > 300 && unread > 300, `${cut} cut maps, ${free} cells without an aimer, ${unread} unread cells`)
})

/** Options préparées de chaque ennemi de la graine (comme `buildThreatMap` : zone de saut gardée entière, corps de mon camp). */
function preparedOf(seed) {
	const { me, inputs, bodies } = scenario(seed)
	return inputs.map((input) => prepareOptions(input, { weapons: 0, boosts: 0 }, false, me.id, true, bodies, new GeometricShotCells()))
}

// Fiche 199 : le plus grand plan d'une option (`topOf`, tous ses items directs touchent) n'est lu que pour écarter une option ou une case de tir
// (`optionsThreat`, relectures, collatéral) ; un ennemi hors de portée de mes cases n'en a jamais besoin. 55580286 T2 (tournoi, 5 ennemis) : 502 k
// opérations de `topOf` sur 1,19 M, tour coupé par le jeu. La préparation ne calcule plus aucun plan ; la valeur lue à la demande est la même.
test("fiche 199: preparing an enemy's options computes no plan, and its largest plan read on demand is the all-items plan", () => {
	let options = 0
	let plans = 0
	let positive = 0
	for (let seed = 1; seed <= 60; seed++) {
		for (const prepared of preparedOf(seed)) {
			for (const option of prepared) {
				options++
				plans += option.plans.size
				const top = topOf(option)
				for (let i = 0; i < option.hits.length; i++) option.hits[i] = i < option.items.length
				assert.equal(top, pairOutcome(option)?.plan.damage ?? 0, `seed ${seed}`)
				assert.equal(topOf(option), top, `seed ${seed}: read twice`)
				if (top > 0) positive++
			}
		}
	}
	assert.ok(options > 150 && positive > 100, `${options} options, ${positive} with damage`)
	assert.equal(plans, 0, `${plans} plans computed while preparing ${options} options`)
})

/**
 * `pairOutcome` sans élagage : chaque (configuration, arme qui touche, masque des puces qui touchent) et les puces seules, le premier plan
 * strictement meilleur gardé ; `keys` reçoit chaque combinaison calculée (sans élagage, chacune est un plan gardé dans `PreparedEnemy.plans`).
 */
function exhaustive(option, less, keys) {
	let best = null
	option.variants.forEach((variant, v) => {
		let mask = 0
		const usable = []
		variant.chips.forEach((chip, c) => { if (option.hits[chip.index]) { mask |= 1 << c; usable.push(chip.candidate) } })
		const consider = (w, plan, swap) => {
			keys.add(`${v}:${w}:${mask}`)
			if (plan.damage > (best?.plan.damage ?? 0)) best = { plan, swap, variant: v }
		}
		variant.weapons.forEach((weapon, w) => {
			if (option.hits[weapon.index]) consider(w, planShots(variant.tpLeft - less - weapon.swapTp, weapon.candidate, usable), weapon.swapTp)
		})
		if (mask !== 0) consider(-1, planShots(variant.tpLeft - less, null, usable), 0)
	})
	return best
}

// Fiche 199 : le meilleur plan d'une paire (`pairOutcome`) essayait chaque configuration de boosts et chaque arme (sac à dos `planShots`, 10 à 12 %
// des opérations de Poireautecteur en équipe). Un plan dont le majorant (PT partagés au mieux par dégâts par PT, lancers bornés) ne dépasse pas
// le meilleur déjà trouvé n'est plus calculé : même plan, même configuration, même changement d'arme, moins de plans.
test("fiche 199: an enemy pair's best plan skips the plans whose bound cannot beat the best found, same outcome as trying them all", () => {
	let pairs = 0
	let plans = 0
	const tried = { all: 0 }
	for (let seed = 1; seed <= 60; seed++) {
		const r = seeded(9000 + seed)
		for (const prepared of preparedOf(seed)) {
			for (const option of prepared) {
				const keys = new Set()
				for (let draw = 0; draw < 12; draw++) {
					const less = draw % 4 === 3 ? 1 + Math.floor(r() * 3) : 0
					for (let i = 0; i < option.hits.length; i++) option.hits[i] = draw === 0 || r() < 0.6
					const got = pairOutcome(option, less)
					const expected = exhaustive(option, less, less === 0 ? keys : new Set())
					assert.deepStrictEqual(got, expected, `seed ${seed}, draw ${draw}, less ${less}`)
					pairs++
				}
				plans += option.plans.size
				tried.all += keys.size
			}
		}
	}
	assert.ok(pairs > 3000 && tried.all > 3000, `${pairs} pairs, ${tried.all} plans without pruning`)
	assert.ok(plans < tried.all * 0.8, `${plans} plans computed, ${tried.all} without pruning`)
})
