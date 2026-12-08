import assert from "node:assert/strict"
import test from "node:test"
import { selectTop } from "../dist/Classes/Plannification/BeamRank.js"
import { BookBudget, BookCut } from "../dist/Classes/Plannification/BookBudget.js"
import { WalkField, WalkGrid } from "../dist/Classes/Plannification/BookWalk.js"

// Garde de budget du livre (fiche 135) : les travaux du faisceau qui passaient sans contrôle du budget. Le contrôle à chaque unité et la
// marge de fin sont testés avec les autres plafonds (`search-reserve.test.mjs`), la coupure pendant l'état suivant avec le faisceau
// (`combat-book-beam.test.mjs`).

// `selectTop` triait tout le puits du niveau 1 (jusqu'à 652 étapes, 185 108 opérations modélisées sans contrôle du budget,
// combat 55167566 tour 18). Elle choisit maintenant en un passage, sans trier ni réordonner `items` ; le résultat doit rester celui du tri
// stable suivi des deux passes (meilleur de chaque groupe, puis suivants de clés distinctes). Précondition des appelants : même clé, même
// groupe (étape : clé = cases + groupe ; nœud : chemin de ses clés).

/** Ancienne `selectTop` (avant la fiche 135), référence. */
function reference(items, width, compare) {
	const sorted = [...items].sort(compare)
	const seen = new Set()
	const groups = new Set()
	const top = []
	for (const item of sorted) {
		if (top.length >= width) break
		if (groups.has(item.group) || seen.has(item.key)) continue
		groups.add(item.group)
		seen.add(item.key)
		top.push(item)
	}
	for (const item of sorted) {
		if (top.length >= width) break
		if (seen.has(item.key)) continue
		seen.add(item.key)
		top.push(item)
	}
	return top.sort(compare)
}

/** Générateur pseudo-aléatoire reproductible (LCG). */
function random(seed) {
	let state = seed >>> 0
	return (n) => { state = (state * 1664525 + 1013904223) >>> 0; return state % n }
}

/** Éléments : groupe parmi `groups`, clé = case + groupe (doublons de clé possibles), score et danger à petites valeurs (égalités). */
function itemsOf(next, count, groups, cells) {
	const items = []
	for (let i = 0; i < count; i++) {
		const group = `g${next(groups)}`
		items.push({ id: i, group, key: `${next(cells)}:${group}`, score: next(6), danger: next(3) })
	}
	return items
}

const compare = (a, b) => b.score - a.score || a.danger - b.danger

test("selectTop (fiche 135): same picks and order as the full stable sort, on 3 000 random sinks with ties and duplicate keys", () => {
	const next = random(135)
	for (let trial = 0; trial < 3000; trial++) {
		const items = itemsOf(next, next(80), 1 + next(12), 1 + next(10))
		const width = 1 + next(7)
		const before = [...items]
		const expected = reference(items, width, compare).map((item) => item.id)
		assert.deepEqual(selectTop(items, width, compare).map((item) => item.id), expected, `trial ${trial}`)
		assert.deepEqual(items, before, "items are not reordered")
	}
})

test("selectTop (fiche 135): about one comparison per item on a large sink, not n log n", () => {
	const next = random(7)
	const items = itemsOf(next, 650, 120, 30)
	let calls = 0
	const counted = (a, b) => { calls++; return compare(a, b) }
	const picked = selectTop(items, 5, counted)
	assert.deepEqual(picked.map((item) => item.id), reference(items, 5, compare).map((item) => item.id))
	assert.ok(calls <= 2 * items.length, `${calls} comparisons for ${items.length} items (a full sort: about ${Math.round(items.length * Math.log2(items.length))})`)
})

// La marche du livre (`walkOf`, progrès) parcourait la carte en largeur sans contrôle : jusqu'à 107 770 opérations modélisées au premier
// progrès lu d'un état (combat 55167574, tour 1). La grille contrôle le budget (garde sans unité de travail) avant chaque lecture de case et
// à chaque case du parcours ; une coupure au milieu laisse le parcours cohérent.
test("walk: the grid guards the budget at each cell read and each cell of the walk; a cut mid-walk leaves it consistent", () => {
	const cells = new Map()
	for (let x = 0; x < 30; x++) cells.set(x, { id: x, x, y: 0, obstacle: false, entity: null })
	const field = globalThis.Field
	globalThis.Field = { cellFromXY: (x, y) => (y === 0 ? cells.get(x) ?? null : null) }
	try {
		let guards = 0
		let cutAt = Infinity
		const budget = { guard() { if (++guards === cutAt) throw new BookCut("operations reserve (global cap)") } }
		const walkOf = () => {
			const grid = new WalkGrid(99, null, budget)
			return { walk: new WalkField(grid, [grid.cellAt(0, 0)]), far: grid.cellAt(29, 0) }
		}
		let { walk, far } = walkOf()
		guards = 0
		assert.equal(walk.distanceOf(far), 29)
		assert.ok(guards >= 29 + 28, `${guards} guards: one per cell of the walk and one per cell read`)
		;({ walk, far } = walkOf())
		guards = 0
		cutAt = 12
		assert.throws(() => walk.distanceOf(far), (error) => error instanceof BookCut)
		cutAt = Infinity
		assert.equal(walk.distanceOf(far), 29, "resumed after the cut")
		assert.equal(walk.distanceOf(cells.get(7)), 7)
	} finally { globalThis.Field = field }
})

// Fiche 194 : `tick` ne relit plus le travail du livre lié (une addition avant la garde) ; `work` le lit quand on le demande. Le travail des
// tables construites après la dernière unité compte donc dès sa lecture, et un nouveau `link` garde celui du livre lié avant (avant : perdu).
test("budget work (fiche 194): own units plus the linked book's work up to the read, kept across a new link", () => {
	const budget = new BookBudget()
	const first = { work: 40 }
	budget.tick(3)
	budget.link(first)
	first.work += 5
	budget.tick(2)
	assert.equal(budget.work, 10)
	first.work += 4
	assert.equal(budget.work, 14, "tables built after the last unit count at the read")
	const second = { work: 100 }
	budget.link(second)
	second.work += 1
	budget.tick()
	assert.equal(budget.work, 16, "the first book's work stays counted")
	const capped = new BookBudget(6)
	capped.link(second)
	second.work += 6
	assert.throws(() => capped.tick(), (error) => error instanceof BookCut && error.message === "work limit")
})
