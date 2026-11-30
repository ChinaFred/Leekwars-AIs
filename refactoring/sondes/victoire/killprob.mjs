// Probabilité exacte (convolution sur une grille fine) qu'un combo tue : moteur EffectDamage : round((v1 + jet * v2) * (1 + force/100) * crit),
// jet uniforme par attaque (Attack.applyOnCell), critique x1,3 avec probabilité agilité/1000 (State.generateCritical).
export function killProbability(items, strength, agility, life, samples = 400) {
	// distribution de la somme : dictionnaire dégâts entiers -> probabilité
	let dist = new Map([[0, 1]])
	const pc = Math.max(0, Math.min(1, agility / 1000))
	for (const item of items) {
		const one = new Map()
		for (const f of item.features) if (f.type !== 1) continue
		const fs = item.features.filter((f) => f.type === 1)
		for (let i = 0; i < samples; i++) {
			const jet = (i + 0.5) / samples
			for (const [crit, p] of [[1, 1 - pc], [1.3, pc]]) {
				if (p === 0) continue
				let d = 0
				for (const f of fs) d += Math.round((f.minValue + jet * (f.maxValue - f.minValue)) * (1 + strength / 100) * crit)
				one.set(d, (one.get(d) ?? 0) + p / samples)
			}
		}
		const next = new Map()
		for (const [a, pa] of dist) for (const [b, pb] of one) next.set(a + b, (next.get(a + b) ?? 0) + pa * pb)
		dist = next
	}
	let p = 0, min = Infinity, mean = 0
	for (const [d, pd] of dist) { if (d >= life) p += pd; if (d < min) min = d; mean += d * pd }
	return { p, min, mean }
}
