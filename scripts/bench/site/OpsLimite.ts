// @version:5.8
// file version: 2

/**
 * Banc de mesure, pas une IA de combat : à chaque tour, brûle `TARGET_OPS` opérations (au-delà de `System.maxOperations`, le moteur coupe le tour) et écrit une ligne de debug tous les
 * `STEP_OPS` à partir de `FIRST_REPORT_OPS`. Si le moteur coupe le tour (limite de 5 s de temps réel), la dernière ligne
 * écrite donne le nombre d'opérations atteint au moment de la coupure ; un tour complet finit par « FIN ».
 *
 * `WORK` choisit le travail brûlé, car le temps réel d'une opération dépend de ce qu'elle fait :
 * 0 = calcul sur des entiers, 1 = objets, tableaux et `Map`, 2 = appels au jeu (distance, chemin, ligne de vue).
 */
const WORK: number = 1
const TARGET_OPS = 10_000_000
const FIRST_REPORT_OPS = 2_000_000
const STEP_OPS = 100_000
/** Itérations entre deux lectures du compteur : fixe la précision des paliers (un chemin coûte des milliers d'opérations). */
const BATCH = WORK === 2 ? 2 : 50

let sink = 0

function burnIntegers(): void {
	let x = sink
	for (let i = 0; i < BATCH; i++) x = (x * 31 + i) % 1000003
	sink = x
}

function burnObjects(): void {
	const list: { id: number, score: number }[] = []
	const byId = new Map<number, number>()
	for (let i = 0; i < BATCH; i++) {
		list.push({ id: i, score: (sink + i) % 97 })
		byId.set(i, i * 2)
	}
	let total = 0
	for (const item of list) total += item.score + (byId.get(item.id) ?? 0)
	sink = total
}

function burnGameCalls(): void {
	const from = Fight.me.cell
	const enemy = Fight.getNearestEnemy()
	if (enemy === null) return burnIntegers()
	const to = enemy.cell
	let total = 0
	for (let i = 0; i < BATCH; i++) {
		total += Field.distance(from, to) + Field.pathLength(from, to)
		if (Field.lineOfSight(from, to)) total++
	}
	sink = total
}

const burn = WORK === 0 ? burnIntegers : WORK === 1 ? burnObjects : burnGameCalls
const workName = WORK === 0 ? "entiers" : WORK === 1 ? "objets" : "appels au jeu"

Debug.log(`[OpsLimite] tour ${Fight.turn} DEBUT travail=${workName} ops=${System.operations} max=${System.maxOperations}`)
let nextReport = FIRST_REPORT_OPS
while (System.operations < TARGET_OPS) {
	burn()
	if (System.operations >= nextReport) {
		Debug.log(`[OpsLimite] tour ${Fight.turn} ops=${System.operations}`)
		nextReport += STEP_OPS
	}
}
Debug.log(`[OpsLimite] tour ${Fight.turn} FIN ops=${System.operations}`)
