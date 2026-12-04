// @version:5.8
// Banc jetable : fuit l'ennemi puis brûle presque toutes ses opérations dans une boucle d'entiers.
declare const System: { operations: number; maxOperations: number }
declare const Fight: any
export function turn(): void {
	try { const e = Fight.getNearestEnemy(); if (e) Fight.me.moveAwayFrom(e) } catch (err) { }
	const limit = System.maxOperations - 300000
	let s = 0
	while (System.operations < limit) {
		for (let i = 0; i < 10000; i++) { s = (s + i * 3) % 1000003 }
	}
	console.log(`[bench] turn ${Fight.turn} ops ${System.operations} s ${s}`)
}
