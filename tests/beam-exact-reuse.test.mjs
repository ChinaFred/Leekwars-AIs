import test from "node:test"
import assert from "node:assert/strict"

// Allègement exact de la recherche (16 décembre 2026) : le test du motif de lancer en table rend exactement la règle du moteur.
const { isCellInLaunchPattern } = await import("../dist/Classes/Context/LaunchPattern.js")

test("isCellInLaunchPattern: same answer as the engine's mask rule for every type, offset and invalid type", () => {
	// Règle du moteur (`Map.verifyRange`), écrite comme avant la table des masques.
	const reference = (launchType, dx, dy) => {
		if (launchType === 7) return true
		const mask = Number.isInteger(launchType) && launchType >= 1 && launchType <= 7 ? launchType : 7
		if (dx === 0 && dy === 0) return true
		if (dx === 0 || dy === 0) return (mask & 1) !== 0
		if (Math.abs(dx) === Math.abs(dy)) return (mask & 2) !== 0
		return (mask & 4) !== 0
	}
	for (const type of [null, undefined, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 1.5, Number.NaN]) {
		for (let dx = -7; dx <= 7; dx++) {
			for (let dy = -7; dy <= 7; dy++) assert.equal(isCellInLaunchPattern(type, dx, dy), reference(type, dx, dy), `${type} ${dx} ${dy}`)
		}
	}
})
