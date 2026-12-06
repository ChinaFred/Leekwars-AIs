import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import { DEFAULT_PLAN_WEIGHTS } from "../dist/Classes/Plannification/BookObjective.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { declaredProfile, declaredWeights } from "./helpers/declared-profile.mjs"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// Demande de l'éleveur (6 décembre 2026) : chaque poireau écrit son profil au tour 1, juste après la ligne `Version :`, en niveaux nommés
// (`WeightLevels.ts`) : `Profil <IA> : attack offensif, kill normal, …` (`ProfileText.ts`). Un combat de test de HQ y lit le profil joué.
installGlobals()
const { profileLine, profileText } = await import("../dist/Classes/ProfileText.js").catch(() => ({}))
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, ORDER, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = levels

/** Texte attendu d'un profil déclaré par niveaux nommés : `attack offensif, kill normal, …` (le nom de chaque niveau du fichier). */
function declaredText(file) {
	return Object.entries(declaredProfile(file)).map(([key, text]) => `${key} ${text.split(".")[1]}`).join(", ")
}

test("profile line: each weight by its level name, in the order of the default weights; the AI name without .ts", () => {
	assert.equal(typeof profileLine, "function", "ProfileText.js : profileLine absente")
	const profile = new LeekProfile({
		attack: ATTACK.offensif, kill: KILL.normal, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
		allyHeal: ALLY_HEAL.accessoire, allyBoost: ALLY_BOOST.accessoire, progress: PROGRESS.normal, survival: SURVIVAL.important
	})
	const text = "attack offensif, kill normal, defense normal, shield inclus, selfHeal accessoire, allyHeal accessoire, allyBoost accessoire, " +
		"progress normal, survival important"
	assert.equal(profileLine(profile), `Profil : ${text}`)
	assert.equal(profileLine(profile, "GrosPoivreau_Book.ts"), `Profil GrosPoivreau_Book : ${text}`)
	assert.equal(profileLine(profile, ""), `Profil : ${text}`)
	assert.deepEqual(profileText(profile).split(", ").map((part) => part.split(" ")[0]), Object.keys(DEFAULT_PLAN_WEIGHTS))
})

test("profile line: a weight outside the levels of its group is written as its number; factors only when not at their default", () => {
	assert.equal(typeof profileText, "function", "ProfileText.js : profileText absente")
	assert.equal(profileText(new LeekProfile({ attack: 0.9, progress: 1 })),
		"attack 0.9, kill normal, defense normal, shield inclus, selfHeal accessoire, allyHeal accessoire, allyBoost accessoire, progress 1, survival important")
	// Défauts de `LeekProfile` (`orderFactor` ORDER.suivi, `leaderGuardFactor` 1) : aucun facteur écrit.
	assert.doesNotMatch(profileText(new LeekProfile()), /Factor/)
	const leader = new LeekProfile().favorLeaderGuard()
	assert.match(profileText(leader), /, survival important, leaderGuardFactor favori$/)
	leader.orderFactor = ORDER.strict
	assert.match(profileText(leader), /, survival important, orderFactor strict, leaderGuardFactor favori$/)
	leader.orderFactor = 3
	leader.leaderGuardFactor = 1.1
	assert.match(profileText(leader), /, orderFactor 3, leaderGuardFactor 1\.1$/)
})

// Les profils de `Main/` sont réglés par l'éleveur (tickets « profil » de HQ) : le texte attendu se lit dans le fichier, pas ici.
test("profile line: GrosPoivreau's declared profile, level by level", () => {
	assert.equal(typeof profileLine, "function", "ProfileText.js : profileLine absente")
	const file = "src/Main/GrosPoivreau_Book.ts"
	const profile = new LeekProfile(declaredWeights(file, levels))
	assert.equal(profileLine(profile, "GrosPoivreau_Book.ts"), `Profil GrosPoivreau_Book : ${declaredText(file)}`)
})

// Combat de test de HQ : l'IA de test joue le tour 1 ; la ligne suit la ligne `Version :`, et n'est pas réécrite au tour 2.
test("profile line: a test AI writes its profile once, at turn 1, right after the Version line", async () => {
	const { turn } = await import("../dist/Tests/Test_Offensif.js")
	const first = makeTurnWorld({ turnNumber: 1 })
	first.me.aiName = "Test_Offensif.ts"
	const lines = captureLines(turn)
	const version = lines.findIndex((line) => line.startsWith("Version : "))
	assert.ok(version >= 0, lines.join("\n"))
	assert.equal(lines[version + 1], `Profil Test_Offensif : ${declaredText("src/Tests/Test_Offensif.ts")}`)
	makeTurnWorld({ turnNumber: 2 }).me.aiName = "Test_Offensif.ts"
	assert.ok(!captureLines(turn).some((line) => line.startsWith("Profil")))
})
