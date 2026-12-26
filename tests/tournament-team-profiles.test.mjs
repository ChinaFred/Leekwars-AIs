import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// Manche Équipe du tournoi d'IA (22 décembre 2026, 339 combats) : notre poireau imposé soignait les alliés trois fois moins que le top 10
// et ne posait presque jamais de bouclier sur eux (poids du soin d'allié nul pour un frappeur ou un renfort). En combat d'équipe ou de
// guerre, l'entrée du tournoi joue des profils où le soin d'allié compte : à moitié pour le frappeur. Hors de ces combats : inchangé.
installGlobals()
const tournoi = await import("../dist/Main/Tournoi_Book.js")
const adaptatif = await import("../dist/Main/TournoiAdaptatif_Book.js")
const { resetFightProfiles } = await import("../dist/Classes/ImposedProfile.js")
const { resetSituationProfiles } = await import("../dist/Classes/SituationProfile.js")

function playedWeights(type, enemies, entry = tournoi, life = null) {
	resetFightProfiles()
	resetSituationProfiles()
	makeTurnWorld({ turnNumber: 1 })
	Object.assign(globalThis.Fight, { type, context: 4, Context: { GARDEN: 2, AI_TOURNAMENT: 4 }, Type: { SOLO: 1, FARMER: 2, TEAM: 3, BATTLE_ROYALE: 15 } })
	if (enemies !== undefined) globalThis.Fight.getEnemies = () => enemies
	if (life !== null) globalThis.Fight.me.life = life
	const lines = captureLines(() => entry.turn())
	const line = lines.findLast((text) => text.includes("[Book] profile weights"))
	assert.ok(line !== undefined, `profile line in the journal:\n${lines.join("\n")}`)
	return line
}

test("AI tournament entry: a hitter counts ally heal and ally shields at half value in a team fight only", () => {
	assert.match(playedWeights(3), /allyHeal 0\.5,/, "team fight")
	assert.match(playedWeights(1), /allyHeal 0,/, "solo fight")
})

// Manche Battle royale du 26 décembre 2026 (100 combats de la nuit 1) : notre poireau jouait son profil de frappeur de duel, infligeait plus de
// dégâts par tour que le top 10 (666 contre 506) et mourait dans les deux premiers 37 fois sur 100 (top 10 : 6). L'entrée déclare ses poids de
// battle royale : survivre et se soigner d'abord, puis reprendre l'attaque en finale (4 poireaux adverses ou moins).
test("AI tournament entry: battle royale plays survival and self heal first, and attacks again in the final", () => {
	const foe = (id) => ({ id, name: `e${id}`, life: 1000, maxLife: 1000, summoned: false })
	const crowd = playedWeights(15, Array.from({ length: 9 }, (_, i) => foe(100 + i)))
	assert.match(crowd, /attack 0\.7, kill 0\.5, defense 2, shield 0, selfHeal 2, .*progress 0, survival 4/, crowd)
	const final = playedWeights(15, Array.from({ length: 4 }, (_, i) => foe(100 + i)))
	assert.match(final, /attack 1, kill 1, defense 1\.5, shield 0, selfHeal 2, .*progress 1\.25, survival 2/, final)
})

// L'IA B de l'essai A/B (`TournoiAdaptatif_Book.ts`, compte Kassbi) joue la même manche : elle déclare les mêmes poids de battle royale que A.
// Son moment `blesse`, écrit pour les combats à deux camps (soin de soi 1, survie 2), baisserait ces poids quand elle est blessée : en battle
// royale, blessée, elle garde le soin de soi et la survie de la battle royale, finale comprise.
test("AI tournament entry B: battle royale plays the same weights as A, and keeps its survival and self heal when wounded", () => {
	const foe = (id) => ({ id, name: `e${id}`, life: 1000, maxLife: 1000, summoned: false })
	const crowd = Array.from({ length: 9 }, (_, i) => foe(100 + i))
	const few = Array.from({ length: 4 }, (_, i) => foe(100 + i))
	const healthy = playedWeights(15, crowd, adaptatif)
	assert.match(healthy, /attack 0\.7, kill 0\.5, defense 2, shield 0, selfHeal 2, .*progress 0, survival 4/, healthy)
	const final = playedWeights(15, few, adaptatif)
	assert.match(final, /attack 1, kill 1, defense 1\.5, shield 0, selfHeal 2, .*progress 1\.25, survival 2/, final)
	const wounded = playedWeights(15, crowd, adaptatif, 100)
	assert.match(wounded, /attack 0\.7, kill 0\.5, defense 2, shield 0, selfHeal 2, .*progress 0, survival 4/, wounded)
	const woundedFinal = playedWeights(15, few, adaptatif, 100)
	assert.match(woundedFinal, /attack 1, kill 1, defense 1\.5, shield 0, selfHeal 2, .*progress 1\.25, survival 4/, woundedFinal)
})
