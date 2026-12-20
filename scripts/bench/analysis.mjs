// Lecture du journal d'un combat archivé (`logs.json`), auto-validation d'un tour rejoué et comparaison de deux rejeux.
// Fonctions pures : ni processus, ni affichage (`bench.mjs` s'en charge).

/**
 * IA de `Main/` qu'un poireau a pu jouer, d'après son nom (nom du poireau sur le site, différent du fichier pour PsyKeDiLeek et AIcoleek),
 * puis `Kassbi_Book` (seule pour un nom inconnu ; l'IA du subalterne `Kassbi_Subordinate` est supprimée depuis le 13 décembre 2026) : la première qui existe dans le build est rejouée (un
 * commit ancien n'a pas l'IA propre du poireau). GrosPoivreau joue `GrosPoivreau_Book` (ligne « Profil » de la version 32) ; les deux autres, déduits
 * du nom. Une IA mal devinée ne redonne pas le journal : ses tours sont exclus par l'auto-validation.
 */
const ENTRIES = {
	Kassbi: ["Kassbi_Book"], Poireautecteur: ["Poireautecteur_Book"], GrosPoivreau: ["GrosPoivreau_Book"],
	PsyKeDiLeek: ["Psykedeleek_Book"], AIcoleek: ["Alcoleek_Book"],
	Poireaujectile: ["Poireaujectile_Book"], Opioleek: ["Opioleek_Book"],
	Poireaudige: ["Poireaudige_Book"]
}
/** Noms de nos poireaux connus du banc (ceux d'`ENTRIES`). */
export const KNOWN_LEEKS = Object.freeze(Object.keys(ENTRIES))
export const entriesOf = (name) => [...new Set([...(ENTRIES[name] ?? []), "Kassbi_Book"])]

/**
 * Commit qui a joué le combat : ligne `Version : <commit> — …` du tour 1, ou `Version : <numéro> (<commit>) — …` depuis la numérotation des
 * versions (3 décembre 2026, `scripts/deploy/release.mjs`) ; null si elle manque.
 */
export function versionOf(journal) {
	for (const entries of Object.values(journal ?? {})) {
		for (const entry of entries) {
			const found = /^Version : (?:\d+(?:\.\d+)? \(([0-9a-f]{7,40})\)|(\S+))/.exec(String(entry[2] ?? ""))
			if (found !== null) return found[1] ?? found[2]
		}
	}
	return null
}

/**
 * Tours de nos entités (poireaux et bulbes de l'éleveur `farmerId`) : `start` est l'indice de l'action 7, `end` celui du début de tour
 * suivant, `lines` les lignes écrites dans le journal pendant ce tour (rangées par indice d'action dans `logs.json`),
 * `team` vrai si l'éleveur a plusieurs poireaux dans le combat.
 */
export function journalTurns(fight, journal, farmerId) {
	// Le journal range les lignes d'un bulbe sous l'identifiant de son invocateur (il exécute son IA).
	const ours = new Map(fight.data.leeks.filter((leek) => leek.farmer === farmerId).map((leek) => [leek.id, leek.owner ?? leek.id]))
	const team = fight.data.leeks.filter((leek) => leek.farmer === farmerId && leek.summon !== true).length > 1
	const actions = fight.data.actions
	const turns = []
	let round = 1
	let open = null
	for (let index = 0; index <= actions.length; index++) {
		const action = actions[index]
		if (action !== undefined && action[0] === 6) round = action[1]
		if (open !== null && action !== undefined && action[0] === 1002 && action[1] === open.entity) open.aiError = true
		if (action !== undefined && action[0] !== 7) continue
		if (open !== null) { open.end = index; turns.push(open) }
		open = action !== undefined && ours.has(action[1]) ? { entity: action[1], round, start: index, end: index, aiError: false, team, lines: [] } : null
	}
	for (const turn of turns) {
		for (let index = turn.start; index < turn.end; index++) {
			for (const entry of journal?.[index] ?? []) if (entry[0] === ours.get(turn.entity)) turn.lines.push(String(entry[2] ?? ""))
		}
	}
	return turns
}

/**
 * Ce que le banc lit d'un tour, dans le journal du combat comme dans celui du rejeu. La recherche du poireau finit à sa ligne
 * `[Book] planning ops` : les lignes `[Book]` qui suivent sont celles des plans qu'un chef calcule pour ses alliés.
 * Le profil est comparé sans ses poids (`weights attack 1, ...`) : leur unité a changé (fiche 116 : `defense` doublé, même score) et
 * un écart de poids qui compte se voit au plan choisi ou au travail.
 */
export function factsOf(lines) {
	const end = lines.findIndex((line) => line.startsWith("[Book] planning ops"))
	const own = end < 0 ? lines : lines.slice(0, end + 1)
	const first = (prefix, among = own) => among.find((line) => line.startsWith(prefix)) ?? null
	const profile = /^(\[Book\] profile .*?: depth (\d+), \d+ plans, (\d+) work units)/.exec(first("[Book] profile") ?? "")
	const total = /^\[Book\] beam (-?[\d.]+):/.exec(first("[Book] beam") ?? "")
	const plan = /^\[Book\] planning ops: \d+, plan (.+)$/.exec(first("[Book] planning ops") ?? "")
	return {
		reachable: first("[Reachable]"), threat: first("[Threat]"),
		profile: profile === null ? first("[Book] profile") : profile[1].replace(/^\[Book\] profile weights [^:]*:/, "[Book] profile weights:"),
		depth: profile === null ? null : Number(profile[2]), work: profile === null ? null : Number(profile[3]),
		chosen: first("[Book] chosen"), plan: plan?.[1] ?? null, history: first("[History]", lines),
		total: total === null ? null : Number(total[1]), cuts: lines.filter((line) => line.startsWith("SEARCH CUT")),
		// Le jeu tronque un journal trop long : un tour sans ses lignes de fin est incomplet.
		complete: lines.some((line) => line.startsWith("Operations:") || line.includes("TURN END ==="))
	}
}

/**
 * Pour chaque recherche du tour (une ligne `[Book] profile` chacune, dans l'ordre) : faux si le combat n'a pas atteint le 3e tour
 * simulé. Le rejeu n'ouvre alors pas ce niveau non plus (`run-fight.mjs`).
 */
export function depthsOf(lines) {
	return lines.filter((line) => line.startsWith("[Book] profile")).map((line) => !(Number(/: depth (\d+),/.exec(line)?.[1] ?? 3) < 3))
}

const CHECKS = [
	["reachable", "zone atteignable"], ["threat", "carte de danger"], ["profile", "profil, profondeur ou unités de travail"],
	["chosen", "plan choisi"], ["plan", "issue de la recherche"], ["history", "historique du tour (actions, dégâts, PV perdus, tours passifs)"]
]
/** Coupures que le rejeu redonne : le 3e tour non ouvert est imposé par le journal, la borne d'ennemis ne dépend pas des opérations. */
const REPRODUCED_CUTS = /cause=(deepen fraction|enemies bound)/

/**
 * Auto-validation d'un tour : null si le rejeu redonne les lignes `[Reachable]`, `[Threat]`, `[Book] profile` (profil, profondeur,
 * unités de travail), `[Book] chosen`, l'issue de la recherche et la ligne `[History]` du journal ; sinon la cause, quand le banc la
 * connaît. `afterExcluded` : un tour précédent du même poireau n'a pas été validé.
 */
export function judge(real, replayed, afterExcluded = false) {
	const journal = factsOf(real.lines)
	if (!journal.complete) return real.aiError ? "erreur de l'IA pendant le combat" : "journal du combat absent ou tronqué pour ce tour"
	if (replayed === undefined) return "tour absent du rejeu"
	if (replayed.causes.length > 0) return `état non reproduit : ${replayed.causes[0]}`
	if (replayed.error !== null) return "erreur pendant le rejeu"
	const mine = factsOf(replayed.lines)
	for (const [key, label] of CHECKS) {
		if (journal[key] === mine[key]) continue
		if (journal.plan === "leader plan") return "plan reçu du chef (messages d'équipe absents de fight.json)"
		const cut = journal.cuts.find((line) => !REPRODUCED_CUTS.test(line))
		if (cut !== undefined) {
			const what = /^SEARCH CUT (\[[^\]]*\] cause=.*?)(?: ops=| \(|$)/.exec(cut)?.[1].replace(/\d+/g, "N") ?? "cause illisible"
			return `recherche coupée par les opérations en combat (${what})`
		}
		if (real.team) return "combat d'équipe : messages entre poireaux absents de fight.json"
		// La mémoire du code rejoué (livre gardé, PV de fin de tour, stagnation) suit ses propres tours : un tour non reproduit la fausse.
		if (afterExcluded) return "mémoire du rejeu faussée par un tour précédent non reproduit"
		return `écart : ${label}`
	}
	return null
}

/** Décision d'un tour rejoué : clé du tour 1 (ligne `[Book] chosen` sans ses valeurs), actions appelées, total du meilleur enchaînement. */
export function decisionOf(turn) {
	const facts = factsOf(turn.lines)
	const body = /\[(\d+>\d+ .*?) dmg /.exec(facts.chosen ?? "")?.[1]
	return {
		key: body === undefined ? `(${facts.plan ?? "sans plan"})`
			: body.replace(/ bulb -?[\d.]+ \([^)]*\)/g, "").replace(/(ally (?:heal|boost):\S+) -?[\d.]+/g, "$1"),
		actions: turn.calls.filter((call) => call !== "say").join(" "), total: facts.total, depth: facts.depth, work: facts.work
	}
}

/**
 * Compare deux rejeux du même poireau sur les tours validés (`starts`). `faithful` : tours où aucun des deux rejeux n'avait encore
 * quitté le combat réel (mémoire nourrie par les mêmes faits) ; après une divergence, la mémoire d'un rejeu n'est plus exacte.
 */
export function compareRuns(starts, before, after) {
	const byStart = (run) => new Map(run.turns.map((turn) => [turn.start, turn]))
	const a = byStart(before), b = byStart(after)
	const diverged = (run, start) => run.turns.some((turn) => turn.start < start && turn.diverged !== null)
	const rows = []
	for (const start of starts) {
		const one = a.get(start), two = b.get(start)
		if (one === undefined || two === undefined) continue
		const x = decisionOf(one), y = decisionOf(two)
		rows.push({
			start, round: one.round, before: x, after: y, keyChanged: x.key !== y.key, actionsChanged: x.actions !== y.actions,
			faithful: !diverged(before, start) && !diverged(after, start)
		})
	}
	return rows
}
