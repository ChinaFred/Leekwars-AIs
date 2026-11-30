// Rejoue les tours d'UN de nos poireaux dans UN combat, avec UN build du code (`dist/`), dans l'ordre du combat. À lancer dans un
// processus neuf par combat, par build et par poireau : le code garde de la mémoire d'un tour à l'autre au niveau des modules
// (mémoire ennemie, historique, stagnation, duel, livre gardé, tableaux d'équipe). Travail reçu en JSON sur l'entrée standard,
// résultat rendu en JSON sur la sortie standard.
//
// Le banc appelle le vrai point d'entrée du poireau (`turn()` de `Main/<IA>.js`), qui appelle lui-même `observeTurn` puis `planBeam` :
// la mémoire est nourrie par le code rejoué, pas par une copie de `playBookTurn`. Les tours des bulbes que le poireau invoque sont
// rejoués aussi (ils partagent ses modules).
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { tablesFrom } from "./items.mjs"
import { causesOf, createReplay, nextTurn } from "./replay-state.mjs"
import { installWorld } from "./world.mjs"

/** Lignes du journal gardées pour l'auto-validation et la comparaison. */
const KEPT = ["[Reachable]", "[Threat]", "[Book] profile", "[Book] beam", "[Book] chosen", "[Book] planning ops", "[History]", "SEARCH CUT"]

/**
 * `job` : `dist` (dossier du build), `fight` (chemin de fight.json), `items` (chemin du cache de la table), `entries` (IA de `Main/`
 * à essayer dans l'ordre), `leek` (id de l'entité dans le combat), `depths` (indice de l'action 7 d'un tour → pour chaque recherche
 * du tour, faux si le combat n'a pas atteint le 3e tour simulé), `full` (indice d'un tour dont tout le journal est rendu).
 * Rend `{ turns }` : pour chaque tour du poireau, `start`, `round`, `causes` (état incertain), `error`, `calls` (actions appelées),
 * `diverged` (premier appel qui quitte le combat réel, ou null) et `lines` (lignes de journal gardées) ; ou `{ unplayable }`.
 */
export async function replayLeek(job) {
	const fight = JSON.parse(readFileSync(job.fight, "utf8"))
	const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
	let lines = []
	let searches = 0
	let depths = []
	const world = installWorld(replay, (text) => {
		if (text.startsWith("[Book] profile")) searches++
		lines.push(text)
	})
	const load = (path) => import(pathToFileURL(join(job.dist, path)).href)
	// Hors du jeu, `BookBudget.deepenOk` répond toujours oui (pas de `System`) : le 3e tour simulé s'ouvrirait à chaque tour. En combat il
	// dépend des opérations. Le banc le remplace par ce que le journal du combat dit de chaque recherche du tour : horizon égal.
	// Un commit sans cette méthode garde son comportement : ses tours à horizon réduit ne seront pas validés.
	const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
	if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
	// Première IA de `job.entries` présente dans ce build.
	let turn
	for (const entry of job.entries) {
		try { ({ turn } = await load(`Main/${entry}.js`)) }
		catch (error) {
			if (error.code === "ERR_MODULE_NOT_FOUND") continue
			return { unplayable: `Main/${entry}.js : ${error.message.split("\n")[0]}` }
		}
		break
	}
	if (typeof turn !== "function") return { unplayable: `IA absente de ce build (${job.entries.map((entry) => `Main/${entry}.js`).join(", ")})` }
	const turns = []
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		depths = job.depths?.[now.start] ?? []
		const causes = causesOf(replay.state)
		let error = null
		const played = world.play(now.entity, () => {
			try { ai() }
			catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") }
		})
		if (now.entity !== job.leek) continue
		turns.push({
			start: now.start, round: now.round, causes, error, calls: played.calls, diverged: played.diverged,
			lines: job.full === now.start ? lines : lines.filter((line) => KEPT.some((prefix) => line.startsWith(prefix)))
		})
	}
	return { turns }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const job = JSON.parse(readFileSync(0, "utf8"))
	const result = await replayLeek(job)
	process.stdout.write(JSON.stringify(result))
}
