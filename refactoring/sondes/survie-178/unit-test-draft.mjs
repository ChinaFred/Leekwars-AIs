// Fiche 178. Je suis un poireau : chaque tour mortel paie son coût de mort (chance × (1 000 + excès)), et chaque tour simulé compte à ma
// chance d'y arriver vivant, produit des (1 − P) des tours mortels d'avant (`SimState.alive`). Tout est mortel (danger 400 sur 300 PV, 0 PM) :
// tour 1 à P1 (x = 1,33 : 0,45), tour 2 à P2 (PV simulés 300 − 0,5 × 400 = 100, x = 4 : 0,74), tour 3 à 1 PV. Avant : chaque tour comptait en
// entier (un tour 2 qui suit un tour mortel valait comme si j'étais sûr d'y être) ; la règle d'un bulbe (fiche 132, une fois) ne pèserait le
// tour 3 qu'à 1 − P1, sans son coût de mort.
test("a leek's simulated turns weigh its chance of still being alive, the product of 1 − P over the lethal turns before; each pays its death (fiche 178)", () => {
	const w = world({ mp: 0, life: 300, chips: [rock()], danger: () => 400 })
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, mover: stayStill })
	const objective = objectiveOf(w.profile.weights)
	assert.ok(run.result.depth === 3 && run.result.beam.length > 0, "three simulated turns")
	for (const node of run.result.beam) {
		const steps = node.steps
		assert.ok(steps.every((step) => step.lethal), "every turn is lethal")
		for (const step of steps) {
			const cost = step.death * (1000 + step.outcome.exposed - step.limit)
			assert.ok(Math.abs(step.death - leekDeath(step.outcome.exposed / step.limit)) < 1e-9, `${step.key}: ${step.death}`)
			assert.ok(Math.abs(step.score - (objective.score(step.outcome) - cost)) < 1e-9, `each lethal turn pays its death: ${step.key}`)
		}
		const [one, two, three] = steps
		assert.ok(one.death > 0.4 && one.death < 0.5 && two.death > 0.7, `${one.death}, ${two.death}`)
		const expected = TURN_WEIGHTS[0] * one.score + TURN_WEIGHTS[1] * (1 - one.death) * two.score +
			TURN_WEIGHTS[2] * (1 - one.death) * (1 - two.death) * three.score
		assert.ok(Math.abs(node.score - expected) < 1e-9, `turn k at the chance of being alive at its start: ${node.score} vs ${expected}`)
	}
})
