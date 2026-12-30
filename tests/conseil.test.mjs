import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { readCatalogue } from "../scripts/compat/catalogue.mjs"
import { comparer, controler, indexObjets, trouver, usage } from "../scripts/compat/conseil.mjs"

// Contrôle d'un conseil d'équipement (`scripts/compat/conseil.mjs`) sur des données figées : catalogue du jeu suivi par Git, table de
// compatibilité, et un extrait de `item/get-all` relevé le 30 déc. 2026 (Shuriken : puce de boss, ni achetable ni fabricable).

const ITEMS = {
	15: { id: 15, name: "chip_motivation", type: 2, price: 3560, level: 14, buyable: true },
	16: { id: 16, name: "chip_adrenaline", type: 2, price: 180900, level: 156, buyable: true },
	17: { id: 17, name: "chip_rage", type: 2, price: 569210, level: 226, buyable: true },
	411: { id: 411, name: "chip_shuriken", type: 2, price: null, level: 50, buyable: false },
	2: { id: 2, name: "chip_ice", type: 2, price: 1830, level: 9, buyable: true },
	84: { id: 84, name: "chip_resurrection", type: 2, price: 500000, level: 120, buyable: true }
}
const FR = { chip: { motivation: "Motivation", adrenaline: "Adrénaline", rage: "Rage", shuriken: "Shuriken", ice: "Glaçon", resurrection: "Résurrection" } }
const objets = indexObjets(ITEMS, readCatalogue(), FR)
const compat = JSON.parse(readFileSync(new URL("../data/compatibilite.json", import.meta.url), "utf8"))

function leek({ chips = [2], max = 16, level = 220, science = 60 } = {}) {
	return { id: 20259, name: "GrosPoivreau", level, farmer: { name: "Kassbinette" }, total_science: science, total_ram: max, max_chips: max,
		max_weapons: 4, chips: chips.map((template) => ({ template })), weapons: [], components: [] }
}
const ctx = (extra = {}) => ({ objets, compat, stock: new Map(), autreStock: new Map(), habs: 5_000_000, recettes: new Set(), fights: [], ...extra })
const pick = (name) => trouver(objets, name)

test("une puce de boss (Shuriken) est refusée : ni achetable, ni fabricable, ni en stock", () => {
	const r = controler(leek(), pick("shuriken"), null, ctx())
	assert.ok(r.refus.some((x) => x.startsWith("Shuriken ne peut pas s'obtenir")))
})

test("un objet en stock ou fabricable est obtenable ; le stock de l'autre compte ne suffit pas", () => {
	assert.equal(controler(leek(), pick("shuriken"), null, ctx({ stock: new Map([[411, 1]]) })).refus.length, 0)
	assert.equal(controler(leek(), pick("shuriken"), null, ctx({ recettes: new Set([411]) })).refus.length, 0)
	const r = controler(leek(), pick("shuriken"), null, ctx({ autreStock: new Map([[411, 1]]), autreNom: "Kassbi" }))
	assert.ok(r.refus[0].includes("seulement dans le stock de Kassbi"))
})

test("Motivation est comparée à l'Adrénaline : gain net de PT par tour de recharge", () => {
	const rows = comparer(pick("Motivation"), leek(), ctx())
	const adr = rows.find((r) => r.nom === "Adrénaline")
	const mot = rows.find((r) => r.nom === "Motivation")
	assert.deepEqual([adr.gainNet, adr.cycle, adr.netParTour], [4, 7, 0.57])
	assert.deepEqual([mot.gainNet, mot.cycle, mot.netParTour], [2, 6, 0.33])
	assert.ok(adr.meilleur && !mot.meilleur)
	assert.equal(rows.find((r) => r.nom === "Rage"), undefined, "Rage demande le niveau 226 : hors du tableau")
	const r = controler(leek(), pick("Motivation"), null, ctx())
	assert.ok(r.notes.some((n) => n.includes("meilleur gain")))
})

test("place libre : refus de retirer ; aucune place : il faut dire ce qu'on retire", () => {
	const plein = leek({ chips: [2, ...Array.from({ length: 15 }, (_, i) => 100 + i)] })
	assert.ok(controler(plein, pick("Motivation"), null, ctx()).refus.some((x) => x.startsWith("Aucune place de puce libre")))
	assert.equal(controler(plein, pick("Motivation"), pick("Glaçon"), ctx()).refus.length, 0)
	assert.ok(controler(leek(), pick("Motivation"), pick("Glaçon"), ctx()).refus.some((x) => x.startsWith("Il reste 15 place(s)")))
})

test("niveau trop haut, objet déjà porté et objet que l'IA ne lance jamais sont refusés", () => {
	assert.ok(controler(leek({ level: 100 }), pick("Adrénaline"), null, ctx()).refus.some((x) => x.includes("demande le niveau 156")))
	assert.ok(controler(leek({ chips: [16] }), pick("Adrénaline"), null, ctx()).refus.some((x) => x.includes("porte déjà")))
	assert.ok(controler(leek(), pick("Résurrection"), null, ctx()).refus.some((x) => x.startsWith("L'IA ne sait pas jouer")))
})

test("usage réel de l'objet retiré, compté dans les combats copiés", () => {
	const glacon = pick("Glaçon")
	const fight = { data: { leeks: [{ id: 0, name: "GrosPoivreau", summon: false, equipment: { chips: [2], weapons: [] } }],
		actions: [[7, 0], [12, glacon.stats.template, 100, 1], [7, 1], [12, glacon.stats.template, 100, 1], [7, 0], [12, glacon.stats.template, 101, 1]] } }
	assert.deepEqual(usage(glacon, leek(), [fight, fight]), { combats: 2, fois: 4, parCombat: 2 })
})
