import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

// Fiche 164 : coût du niveau 2 du livre. Depuis la fiche 320, la valeur d'une protection d'allié (`BeamGuard.guardReadOf`) dépend de ma case finale
// par les ennemis avancés vers elle (`enemiesAfter`) ; `guardCredit` était refait à chaque case finale. Deux cases finales qui placent les ennemis
// avancés sur les mêmes cases ont les mêmes dangers de phase, donc la même valeur : elle est lue une fois. Réduction exacte : sur des mondes
// aléatoires (graines fixes : ennemis vivants ou morts, entraves, boucliers de l'allié, poireau ou bulbe, casque, armure, vie max, tours 1 à 3 du
// faisceau, statistiques), chaque lecture rend la même valeur et les mêmes dangers de phase, avec le même nombre d'unités de travail. Empreinte
// relevée sur le code d'avant la fiche (eecadef) ; une empreinte changée veut dire une valeur changée.
const { guardReadOf } = await import("../dist/Classes/Plannification/BeamGuard.js")
const { DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")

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

const WIDTH = 18
const HEIGHT = 14
const care = (fields) => ({ heal: 0, rawHeal: 0, ticks: [], vitality: 0, nova: 0, absolute: 0, rawAbsolute: 0, relative: 0, rawRelative: 0, turns: 0, ...fields })
/** Casque (absolu 15, 2 tours), armure (absolu 25, 4 tours), puce supposée à relatif et vie max (3 tours). */
const CHIPS = [
	{ chip: { id: 21, name: "helmet" }, care: care({ absolute: 15, turns: 2 }), relaunch: { stacks: false, locked: false } },
	{ chip: { id: 22, name: "armor" }, care: care({ absolute: 25, turns: 4 }), relaunch: { stacks: false, locked: true } },
	{ chip: { id: 90, name: "wall" }, care: care({ relative: 12, rawAbsolute: 5, vitality: 40, turns: 3 }), relaunch: { stacks: true, locked: false } }
]

/**
 * Monde aléatoire : grille ouverte, 1 à 4 ennemis (un mort parfois, entraves de PM parfois), un allié poireau ou bulbe sur sa case, ses boucliers.
 * L'ennemi avance vers ma case finale de ses PM (moins ses entraves), en x puis en y, et s'arrête au contact. Le danger d'une case d'allié : par
 * ennemi vivant à 7 cases au plus, des coups qui baissent avec la distance (moins sous une entrave) ; la fraction apprise, une moyenne des
 * distances. `evaluations` : lectures de `GuardFacts.death`, faites une fois par `guardCredit` qui va au-delà de son premier test.
 */
function world(seed) {
	const r = seeded(seed)
	const cells = []
	for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) cells.push({ id: y * WIDTH + x, x, y })
	const at = (x, y) => cells[Math.max(0, Math.min(HEIGHT - 1, y)) * WIDTH + Math.max(0, Math.min(WIDTH - 1, x))]
	const counts = { work: 0, evaluations: 0 }
	const mover = (foe, me) => {
		let x = foe.cell.x
		let y = foe.cell.y
		for (let step = 0; step < foe.mp; step++) {
			const dx = me.x - x
			const dy = me.y - y
			if (Math.abs(dx) + Math.abs(dy) <= 1) break
			if (Math.abs(dx) >= Math.abs(dy)) x += Math.sign(dx)
			else y += Math.sign(dy)
		}
		return at(x, y)
	}
	const weakness = (enemy) => (enemy.shackled ?? []).reduce((sum, mark) => sum + (mark.stat === "mp" ? mark.value : 0), 0)
	const partsAt = (cell, k, enemies) => {
		const parts = []
		for (const enemy of enemies) {
			if (!(enemy.life > 0)) continue
			const distance = Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y)
			if (distance > 7) continue
			const amount = Math.max(1, (8 - distance) * 6 - 3 * weakness(enemy) + k)
			const count = 1 + (enemy.enemy.id % 3)
			parts.push({ enemyId: enemy.enemy.id, damage: amount * count, ...(enemy.enemy.id % 4 === 0 ? {} : { hits: [{ amount, count, shielded: true }] }) })
		}
		return parts
	}
	const lossRateAt = r() < 0.3 ? undefined : (cell, k, enemies) => {
		let sum = 0
		for (const enemy of enemies) if (enemy.life > 0) sum += Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y)
		return 0.3 + (sum % 7) / 20
	}
	const objective = objectiveOf(DEFAULT_PLAN_WEIGHTS)
	const bulbMe = r() < 0.4
	const env = {
		budget: { tick: (count = 1) => { counts.work += count } }, mover, partsAt, ...(lossRateAt === undefined ? {} : { lossRateAt }), objective,
		me: { id: 1, summoned: bulbMe }
	}
	const enemies = []
	const count = 1 + Math.floor(r() * 4)
	for (let i = 0; i < count; i++) {
		const shackled = r() < 0.3 ? [{ stat: "mp", value: 1 + Math.floor(r() * 2), turns: 1 + Math.floor(r() * 2) }] : undefined
		enemies.push({
			enemy: { id: 2 + i, mp: 2 + Math.floor(r() * 4) }, life: r() < 0.15 ? 0 : 100 + Math.floor(r() * 400),
			cell: at(Math.floor(r() * WIDTH), Math.floor(r() * HEIGHT)), ...(shackled === undefined ? {} : { shackled })
		})
	}
	const bulbAlly = r() < 0.4
	const shields = r() < 0.5 ? [] : [{ absolute: 10, relative: 0, turns: 1 + Math.floor(r() * 3), item: r() < 0.5 ? 21 : 7 }]
	const life = bulbAlly ? 60 + Math.floor(r() * 80) : 200 + Math.floor(r() * 300)
	// Faits lus de l'allié : un objet par état du faisceau (fiche 318), donc un par tour k ici.
	const factsOf = () => ({
		life, shields, ...(bulbAlly ? {} : { served: 0.386 }),
		get death() { counts.evaluations++; return bulbAlly ? () => ({ value: 30 + seed % 20 }) : undefined }
	})
	const cell = at(Math.floor(r() * WIDTH), Math.floor(r() * HEIGHT))
	const factor = r() < 0.3 ? { guardFactor: 1.5 } : {}
	const allyAt = () => ({ entity: { id: 50, summoned: bulbAlly }, cell, guard: factsOf(), ...factor })
	const stats = [{ wisdom: 0, resistance: 0, science: 0, agility: 0 }, { wisdom: 40, resistance: 60, science: 0, agility: 30 }]
	// Cases finales : un carré autour de l'allié et des ennemis, dans un ordre mélangé.
	const finals = cells.filter(() => r() < 0.35)
	return { env, enemies, allyAt, stats, finals, counts, mover }
}

/** Lectures d'une protection pour chaque (tour k, puce, statistiques, case finale), deux fois chacune ; empreinte des valeurs et du travail. */
/**
 * Valeur à 12 chiffres significatifs pour l'empreinte : le dernier chiffre d'un calcul à virgule change d'une version de V8 à l'autre (Node 22 :
 * 0.71872141175339, Node 24 : 0.7187214117533901, même code) ; une valeur changée par le code change bien avant le 12e chiffre.
 */
const digits = (value) => Number(value.toPrecision(12))

function readAll(seed) {
	const { env, enemies, allyAt, stats, finals, counts } = world(seed)
	const rows = []
	for (const k of [0, 1, 2]) {
		const ally = allyAt()
		for (const { chip, care: base, relaunch } of CHIPS) {
			for (const own of stats) {
				for (const to of finals) {
					const read = guardReadOf(env, enemies, chip, base, relaunch, ally, own, k, to)
					rows.push(`${k}:${chip.id}:${own.resistance}:${to.id}=${digits(read.value)}|${read.phases?.map(digits).join(",") ?? ""}`)
				}
				// Relecture des mêmes cases : mémoïsée.
				for (const to of finals) guardReadOf(env, enemies, chip, base, relaunch, ally, own, k, to)
			}
		}
	}
	return { rows, counts }
}

test("fiche 164: an ally protection reads the same value and phases, with the same work, as before the shared memo (random worlds)", () => {
	const hash = createHash("sha256")
	let work = 0
	let reads = 0
	for (let seed = 1; seed <= 40; seed++) {
		const { rows, counts } = readAll(seed)
		for (const row of rows) hash.update(`${row}\n`)
		work += counts.work
		reads += rows.length
	}
	assert.equal(reads, 64170)
	assert.equal(work, 10815)
	assert.equal(hash.digest("hex").slice(0, 16), "410bded27d4d5e0f")
})

/** Cases des ennemis avancés de chaque phase suivante lue (même règle que `enemiesAfter` : PM moins les entraves, entraves un tour de moins). */
function advancedKey(enemies, mover, to, reads) {
	let list = enemies
	let key = ""
	for (let j = 1; j <= reads; j++) {
		list = list.map((enemy) => {
			if (!(enemy.life > 0)) return enemy
			const less = (enemy.shackled ?? []).reduce((sum, mark) => sum + (mark.stat === "mp" ? mark.value : 0), 0)
			const cell = mover({ cell: enemy.cell, mp: Math.max(0, enemy.enemy.mp - less), id: enemy.enemy.id }, to)
			const left = enemy.shackled?.map((mark) => ({ ...mark, turns: mark.turns - 1 })).filter((mark) => mark.turns > 0)
			return { ...enemy, cell, shackled: left === undefined || left.length === 0 ? undefined : left }
		})
		key += `${list.map((enemy) => enemy.cell.id).join(",")}|`
	}
	return key
}

test("fiche 164: guardCredit is evaluated once per (turn, chip, stats, cells of the advanced enemies), not once per final cell", () => {
	let evaluations = 0
	let shared = 0
	let finalsRead = 0
	for (let seed = 1; seed <= 40; seed++) {
		const { enemies, stats, finals, mover } = world(seed)
		evaluations += readAll(seed).counts.evaluations
		for (const k of [0, 1, 2]) {
			for (const { care: base } of CHIPS) {
				const phases = Math.max(base.turns, base.vitality > 0 ? 3 : 0)
				const reads = Math.max(0, Math.min(phases - 1, 2 - k))
				const keys = new Set(finals.map((to) => advancedKey(enemies, mover, to, reads)))
				shared += stats.length * keys.size
				finalsRead += stats.length * (reads > 0 ? finals.length : 1)
			}
		}
	}
	// Au plus une évaluation par clé partagée (moins : une protection sans danger à aucune phase s'arrête avant) ; avant : une par case finale.
	assert.ok(shared < finalsRead, `the worlds share advanced cells: ${shared} keys for ${finalsRead} final cells`)
	assert.ok(evaluations <= shared, `${evaluations} evaluations for ${shared} distinct keys (${finalsRead} final cells read)`)
})
