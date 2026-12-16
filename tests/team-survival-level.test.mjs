// Survie en combat d'équipe : « téméraire » pour chacun de nos poireaux. Sans elle, au combat 55917259 (tournoi d'équipe du 15 décembre),
// toute l'équipe refusait ses tirs jugés mortels et se cachait derrière la tourelle, qui est tombée au tour 10.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { SURVIVAL } from "../dist/Classes/Plannification/WeightLevels.js"

const LEEKS = ["Alcoleek", "GrosPoivreau", "Kassbi", "Opioleek", "Poireaujectile", "Poireautecteur"]

test("every leek book declares the reckless survival weight in team fights", () => {
	assert.equal(SURVIVAL.temeraire, 0.5)
	for (const leek of LEEKS) {
		const source = readFileSync(new URL(`../src/Main/${leek}_Book.ts`, import.meta.url), "utf8")
		assert.match(source, /\.when\(SITUATION\.equipe, \{ survival: SURVIVAL\.temeraire \}\)/, leek)
	}
})

// PsyKeDiLeek (663 PV) : sans coût de mort en équipe (combat 55948640, tirs refusés comme « mortels »).
test("PsyKeDiLeek plays team fights without a death cost", () => {
	assert.equal(SURVIVAL.kamikaze, 0)
	const source = readFileSync(new URL("../src/Main/Psykedeleek_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\.when\(SITUATION\.equipe, \{ survival: SURVIVAL\.kamikaze \}\)/)
})
