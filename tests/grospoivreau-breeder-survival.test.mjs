// Survie de GrosPoivreau en combat d'éleveur : « prudente ». Sans elle, contre l'équipe d'EdRawaled (combat 56175029), il sautait seul au
// contact au tour 1 sous un danger de 1 080 pour 1 533 PV et mourait au tour 4, avant que ses alliés puissent le soigner.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { SURVIVAL } from "../dist/Classes/Plannification/WeightLevels.js"

test("GrosPoivreau declares the prudent survival weight in breeder fights", () => {
	assert.equal(SURVIVAL.prudent, 2)
	const source = readFileSync(new URL("../src/Main/GrosPoivreau_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\.when\(SITUATION\.eleveur, \{ survival: SURVIVAL\.prudent \}\)/)
})
