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
import { createMeter, installBuiltinCharges } from "./ops-model.mjs"
import { causesOf, createReplay, nextTurn } from "./replay-state.mjs"
import { installWorld } from "./world.mjs"

/** Lignes du journal gardées pour l'auto-validation et la comparaison ; avec le compteur, aussi les lignes d'opérations. */
const KEPT = ["[Reachable]", "[Threat]", "[Book] profile", "[Book] beam", "[Book] chosen", "[Book] planning ops", "[History]", "SEARCH CUT"]
const KEPT_OPS = [...KEPT, "[Observe] ops", "[Book] ops", "Operations:"]
/** Rejeu d'un tour pour HQ (`rejeu-tour.mjs`) : aussi le meilleur coup plus offensif écarté. */
const KEPT_DECISIONS = [...KEPT, "[Book] unchosen"]

/**
 * `job` : `dist` (dossier du build), `fight` (chemin de fight.json), `items` (chemin du cache de la table), `entries` (IA de `Main/`
 * à essayer dans l'ordre), `leek` (id de l'entité dans le combat), `depths` (indice de l'action 7 d'un tour → pour chaque recherche
 * du tour, faux si le combat n'a pas atteint le 3e tour simulé), `full` (indice d'un tour dont tout le journal est rendu), `costs`
 * (banc de coût : chemin de la table des coûts ; `dist` est alors une copie instrumentée, `instrument.mjs`), `uncapped` (avec `costs` : budget
 * sans fin, aucune coupure), `decisions` (vrai : chaque
 * tour porte aussi `actions` et `spent` de `world.play`, et la mémoire de fin de tour est refaite sur le combat réel, option `realEnd`,
 * quand le build a `recordMyTurnEnd`), `messages` (indice de l'action 7 d'un tour du poireau → messages d'équipe reçus à ce tour, `{ author,
 * type, params }` relus des lignes `[Team] message from` du journal réel : `fight.json` ne les a pas ; sans eux, aucun message).
 * Rend `{ turns }` : pour chaque tour du poireau, `start`, `round`, `causes` (état incertain), `error`, `calls` (actions appelées),
 * `diverged` (premier appel qui quitte le combat réel, ou null) et `lines` (lignes de journal gardées) ; ou `{ unplayable }`.
 * Avec `costs`, chaque tour porte aussi `ops` (`snapshot` du compteur en fin de tour et à la ligne `[Threat]`, fonctions sans coût) ; avec une
 * copie instrumentée par fonction, le résultat porte `functions` (événements par fonction, tout le rejeu).
 */
export async function replayLeek(job) {
	const fight = JSON.parse(readFileSync(job.fight, "utf8"))
	const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
	// Copie instrumentée par fonction (`byFunction`) : ses compteurs écrivent aussi dans `__J.c`.
	if (job.byFunction === true) globalThis.__J = { n: 0, c: {} }
	const meter = job.costs === undefined ? null : createMeter(JSON.parse(readFileSync(job.costs, "utf8")))
	let lines = []
	let searches = 0
	let depths = []
	let observed = null
	const world = installWorld(replay, (text) => {
		if (text.startsWith("[Book] profile")) searches++
		if (meter !== null && observed === null && text.startsWith("[Threat]")) observed = meter.snapshot()
		lines.push(text)
	}, meter)
	if (meter !== null) {
		installBuiltinCharges(meter)
		// Moteur : `System.operations` est lu par l'invité, sans coût ; le maximum est celui du poireau (1 million par cœur, déduit des
		// lignes `Operations:` des journaux), qu'un bulbe garde.
		// `uncapped` (banc `exact.mjs`) : budget sans fin, aucune recherche coupée, les deux builds comparés font le même travail.
		const maximum = job.uncapped === true ? Number.POSITIVE_INFINITY : 1000000 * replay.state.entities.get(job.leek).cores
		globalThis.System = {
			get operations() { return meter.total() },
			get maxOperations() { meter.call("getMaxOperations"); return maximum },
			get usedRAM() { meter.call("getUsedRAM"); return 0 },
			get maxRAM() { meter.call("getMaxRAM"); return 0 }
		}
		// Le premier tour paie aussi le chargement des modules.
		meter.active = true
	}
	const load = (path) => import(pathToFileURL(join(job.dist, path)).href)
	// Hors du jeu, `BookBudget.deepenOk` répond toujours oui (pas de `System`) : le 3e tour simulé s'ouvrirait à chaque tour. En combat il
	// dépend des opérations. Le banc le remplace par ce que le journal du combat dit de chaque recherche du tour : horizon égal.
	// Un commit sans cette méthode garde son comportement : ses tours à horizon réduit ne seront pas validés. Depuis la fiche 107 (règle
	// des 30 % retirée), le build n'a plus cette méthode : hors jeu il ouvre le 3e tour simulé à chaque recherche, avec le compteur
	// modélisé (banc de coût) seule la garde par parent l'arrête. Un avant / après avec un build plus ancien n'est donc plus à horizon égal.
	const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
	if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
	// Première IA de `job.entries` présente dans ce build.
	let turn
	const loaded = new Set()
	for (const entry of job.entries) {
		try { ({ turn } = await load(`Main/${entry}.js`)) }
		catch (error) {
			if (error.code === "ERR_MODULE_NOT_FOUND") continue
			return { unplayable: `Main/${entry}.js : ${error.message.split("\n")[0]}` }
		}
		loaded.add(entry)
		break
	}
	if (typeof turn !== "function") return { unplayable: `IA absente de ce build (${job.entries.map((entry) => `Main/${entry}.js`).join(", ")})` }
	const entry = [...loaded][0]
	// Mémoire alignée sur le combat réel (tests du dépôt, `world.play`) : clôture du tour refaite sur la case réellement occupée.
	let realEnd
	if (job.decisions === true) {
		const observation = await load("Brain/TurnObservation.js").catch(() => null)
		const roles = await load("Team/TeamRoles.js").catch(() => null)
		if (typeof observation?.recordMyTurnEnd === "function" && typeof roles?.isAllySummon === "function") {
			realEnd = () => observation.recordMyTurnEnd(Fight.me, Fight.getAllies().filter((ally) => ally.id !== Fight.me.id && !roles.isAllySummon(ally)))
		}
	}
	if (meter !== null) meter.active = false
	const turns = []
	let first = true
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		depths = job.depths?.[now.start] ?? []
		observed = null
		const causes = causesOf(replay.state)
		let error = null
		if (meter !== null) {
			if (now.entity !== job.leek) meter.resetJs()
			else if (!first) meter.reset()
			first = false
			meter.active = true
		}
		// Messages d'équipe du tour réel (`job.messages`), rendus par `Network.getMessages` au tour du poireau ; aucun ailleurs.
		const inbox = now.entity === job.leek ? job.messages?.[now.start] ?? [] : []
		globalThis.Network.getMessages = () => inbox.map((message) => ({ author: { id: message.author }, type: message.type, params: message.params }))
		const played = world.play(now.entity, () => {
			try { ai() }
			catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") }
		}, now.entity === job.leek && realEnd !== undefined ? { realEnd } : {})
		if (meter !== null) meter.active = false
		if (now.entity !== job.leek) continue
		const kept = meter !== null ? KEPT_OPS : job.decisions === true ? KEPT_DECISIONS : KEPT
		turns.push({
			start: now.start, round: now.round, causes, error, calls: played.calls, diverged: played.diverged,
			lines: job.full === now.start ? lines : lines.filter((line) => kept.some((prefix) => line.startsWith(prefix))),
			...(meter === null ? {} : { ops: { end: meter.snapshot(), observation: observed, unknown: [...meter.unknown] } }),
			...(job.decisions === true ? { actions: played.actions, spent: played.spent } : {})
		})
	}
	return { turns, entry, realEnd: realEnd !== undefined, ...(globalThis.__J?.c === undefined ? {} : { functions: globalThis.__J.c }) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const job = JSON.parse(readFileSync(0, "utf8"))
	const result = await replayLeek(job)
	process.stdout.write(JSON.stringify(result))
}
