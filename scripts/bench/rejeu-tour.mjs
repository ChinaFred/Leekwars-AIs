// Rejeu d'un tour pour HQ : « que déciderait cette version de l'IA au tour N de ce combat, et où diverge-t-elle de ce qui a été joué ? »
// Lancé par le workflow « Rejeu d'un tour » (`.github/workflows/rejeu-tour.yml`), déclenché par Kass'leek HQ, ou à la main :
//
//   node scripts/bench/rejeu-tour.mjs --fight <id> [--turns 3,7 | --all] [--leek <id>] [--ref <commit|tag|dossier>] [--out <fichier>]
//   options : --file <fight.json> (combat déjà téléchargé), --cache <dossier> (défaut `node_modules/.cache/kassbi/bench`),
//             --max-bytes <n> (taille maximale de la sortie, défaut 60 000 octets)
//
// Le combat vient du rapport PUBLIC du jeu (`https://leekwars.com/api/fight/get/<id>`, sans jeton) : aucun secret. Pour chaque tour
// demandé de notre poireau, l'état du début du tour est reconstruit depuis `data.actions` (`replay-state.mjs`), le build de `--ref`
// (défaut HEAD, compilé dans le cache par `buildOf`) rejoue tout le combat dans l'ordre (`run-fight.mjs`, mémoire du code nourrie par
// ses propres tours) et la sortie JSON (format `rejeu-tour/1`) met côte à côte la décision jouée, la décision rejouée (avec le choix,
// le score et les alternatives du faisceau lus dans son journal) et leur divergence. Les limites de fidélité sont dans la sortie.
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { entriesOf, KNOWN_LEEKS } from "./analysis.mjs"
import { buildOf, FIGHTS, pool, ROOT } from "./bench.mjs"
import { loadRawTables, tablesFrom } from "./items.mjs"
import { causesOf, createReplay, nextTurn, step, totalOf } from "./replay-state.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
export const FORMAT = "rejeu-tour/1"
export const MAX_BYTES = 60000
const FIGHT_URL = "https://leekwars.com/api/fight/get/"
const FETCH_TIMEOUT_MS = 30000
/** Lignes de journal rendues : longueur maximale, et alternatives du faisceau gardées par tour. */
const LINE_MAX = 300
const ALTERNATIVES = 3

// ---- Entrées ----

const OPTIONS = { fight: true, turns: true, all: false, leek: true, ref: true, out: true, file: true, cache: true, "max-bytes": true }
/** Référence Git ou dossier compilé : sha, tag, branche ou `HEAD` ; ni `..`, ni option déguisée, ni caractère de shell. */
const REF = /^(?!-)(?!.*\.\.)(?!.*\/\/)(?!.*@\{)(?!.*\.lock$)[A-Za-z0-9._\/-]{1,100}$/

/** Options validées. Erreur explicite sur toute valeur hors format (le workflow passe les entrées de HQ telles quelles). */
export function parseArgs(argv) {
	const raw = {}
	for (let i = 0; i < argv.length; i++) {
		const name = argv[i].startsWith("--") ? argv[i].slice(2) : null
		if (name === null || !(name in OPTIONS)) throw new Error(`option inconnue : ${argv[i]}`)
		if (!OPTIONS[name]) { raw[name] = true; continue }
		if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) throw new Error(`--${name} attend une valeur`)
		raw[name] = argv[++i]
	}
	const fight = String(raw.fight ?? "").trim()
	if (!/^[1-9]\d{0,11}$/.test(fight)) throw new Error(`--fight : identifiant de combat entier attendu (reçu « ${raw.fight ?? ""} »)`)
	let turns = "all"
	const asked = String(raw.turns ?? "").trim()
	if (raw.all !== true && asked !== "" && asked !== "all") {
		if (!/^\d{1,3}(,\d{1,3}){0,99}$/.test(asked)) throw new Error(`--turns : liste d'entiers séparés par des virgules attendue (reçu « ${asked} »)`)
		turns = [...new Set(asked.split(",").map(Number))].sort((a, b) => a - b)
		if (turns.some((turn) => turn < 1)) throw new Error("--turns : les tours commencent à 1")
	}
	const leekText = String(raw.leek ?? "").trim()
	if (leekText !== "" && !/^\d{1,12}$/.test(leekText)) throw new Error(`--leek : identifiant de poireau entier attendu (reçu « ${leekText} »)`)
	const ref = String(raw.ref ?? "").trim() || "HEAD"
	if (!REF.test(ref)) throw new Error(`--ref : commit, tag ou branche attendu (reçu « ${ref} »)`)
	const maxBytes = raw["max-bytes"] === undefined ? MAX_BYTES : Number(raw["max-bytes"])
	if (!Number.isInteger(maxBytes) || maxBytes < 2000) throw new Error("--max-bytes : entier d'au moins 2000 attendu")
	return {
		fight: Number(fight), turns, leek: leekText === "" ? null : Number(leekText), ref, out: raw.out ?? null, file: raw.file ?? null,
		cache: resolve(raw.cache ?? join(ROOT, "node_modules", ".cache", "kassbi", "bench")), maxBytes
	}
}

/** Rapport du combat : `--file`, sinon la copie de HQ s'il y est, sinon l'API publique (gardé dans le cache). Rend `{ fight, file }`. */
export async function loadFight(id, file, cache) {
	const candidates = file !== null ? [resolve(file)] : [join(FIGHTS, String(id), "fight.json"), join(cache, "fights", `${id}.json`)]
	let path = candidates.find((candidate) => existsSync(candidate))
	if (path === undefined && file !== null) throw new Error(`${file} introuvable`)
	if (path === undefined) {
		let response
		try { response = await fetch(`${FIGHT_URL}${id}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }) }
		catch (error) { throw new Error(`rapport du combat ${id} injoignable : ${error.message}`) }
		if (!response.ok) throw new Error(`rapport du combat ${id} : réponse ${response.status} de leekwars.com`)
		const body = await response.json()
		path = join(cache, "fights", `${id}.json`)
		mkdirSync(dirname(path), { recursive: true })
		writeFileSync(path, JSON.stringify(body))
	}
	const fight = JSON.parse(readFileSync(path, "utf8"))
	if (!Array.isArray(fight?.data?.actions) || !Array.isArray(fight?.data?.leeks)) {
		throw new Error(`combat ${id} sans actions (pas encore joué, ou rapport illisible)`)
	}
	if (fight.id !== undefined && Number(fight.id) !== id) throw new Error(`le rapport lu est celui du combat ${fight.id}, pas ${id}`)
	return { fight, file: path }
}

/**
 * Poireaux rejoués : `leek` (identifiant du poireau sur le site, ou de l'entité dans le combat), sinon nos poireaux connus du banc
 * (`KNOWN_LEEKS`). Chacun : `entity` (id dans le combat), `leek` (id sur le site, lu dans `leeks1`/`leeks2` par nom et éleveur), nom.
 */
export function leeksOf(fight, leek) {
	const site = [...(fight.leeks1 ?? []), ...(fight.leeks2 ?? [])]
	const all = fight.data.leeks.filter((entry) => entry.summon !== true && (entry.type ?? 0) === 0).map((entry) => ({
		entity: entry.id, name: entry.name, team: entry.team, farmer: entry.farmer,
		leek: site.find((other) => other.name === entry.name && other.farmer === entry.farmer)?.id ?? null
	}))
	if (leek !== null) {
		const found = all.find((entry) => entry.leek === leek) ?? all.find((entry) => entry.entity === leek)
		if (found === undefined) throw new Error(`poireau ${leek} absent du combat (${all.map((entry) => `${entry.name} ${entry.leek ?? `entité ${entry.entity}`}`).join(", ")})`)
		return [found]
	}
	const ours = all.filter((entry) => KNOWN_LEEKS.includes(entry.name))
	if (ours.length === 0) throw new Error(`aucun de nos poireaux connus dans le combat : préciser --leek (${all.map((entry) => `${entry.name} ${entry.leek}`).join(", ")})`)
	return ours
}

// ---- Décision jouée dans le combat ----

const nameOf = (state, id) => {
	const entity = state.entities.get(id)
	return entity === undefined ? null : `${entity.name}#${entity.id}`
}

/**
 * Tours de l'entité `entity` tels que le combat les a joués : état du début du tour (case, PV, PT et PM totaux, causes d'incertitude),
 * actions propres dans l'ordre (cible lue sur la case au moment de l'action) et PT, PM dépensés. Fonction pure.
 */
export function playedTurns(fight, tables, entity) {
	const replay = createReplay(fight, tables)
	const { state, actions } = replay
	const turns = []
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		if (now.entity !== entity) continue
		const me = state.entities.get(entity)
		if (me === undefined || !me.alive) continue
		const turn = {
			round: now.round, start: now.start, causes: causesOf(state), cell: me.cell, life: me.life, maxLife: me.maxLife,
			tp: totalOf(state, me, "tp"), mp: totalOf(state, me, "mp"), actions: [], spent: null
		}
		while (replay.index < now.end) {
			const action = actions[replay.index]
			const described = describeAction(state, tables, me, action)
			if (described !== null) turn.actions.push(described)
			if (action[0] === 8 && action[1] === entity) turn.spent = { tp: me.usedTp, mp: me.usedMp }
			step(replay)
		}
		turn.spent ??= { tp: me.usedTp, mp: me.usedMp }
		turns.push(turn)
	}
	return turns
}

/** Action propre du combat sous la forme de `world.play` (`actions`), ou null (conséquence, fin de tour). */
function describeAction(state, tables, me, action) {
	switch (action[0]) {
		case 10: return action[1] === me.id ? { type: "move", from: me.cell, to: action[2], mp: action[3].length } : null
		case 13: return { type: "equip", item: tables.weaponByTemplate.get(action[1])?.name ?? `arme ${action[1]}`, tp: 1 }
		case 16: {
			const weapon = tables.weaponById.get(me.weapon)
			return { type: "weapon", item: weapon?.name ?? "arme inconnue", cell: action[1], target: nameOf(state, state.occupants.get(action[1])), tp: weapon?.cost ?? 0 }
		}
		case 12: {
			const chip = tables.chipByTemplate.get(action[1])
			return { type: "chip", item: chip?.name ?? `puce ${action[1]}`, cell: action[2], target: nameOf(state, state.occupants.get(action[2])), tp: chip?.cost ?? 0 }
		}
		case 203: return { type: "say", tp: 1 }
		default: return null
	}
}

// ---- Comparaison ----

/** Action lisible : `déplacement 98>44 (4 PM)`, `tir magnum>Elmex#0@229 (5 PT)`, `puce helmet>@44 (3 PT)`, `arme en main magnum (1 PT)`. */
export function actionText(action) {
	switch (action.type) {
		case "move": return `déplacement ${action.from}>${action.to} (${action.mp} PM)`
		case "equip": return `arme en main ${action.item} (1 PT)`
		case "weapon": return `tir ${action.item}>${action.target ?? ""}@${action.cell} (${action.tp} PT)`
		case "chip": return `puce ${action.item}>${action.target ?? ""}@${action.cell} (${action.tp} PT)`
		case "say": return "parole (1 PT)"
		default: return action.type
	}
}

/** Clé de comparaison d'une action ; une parole n'en a pas (sans effet sur le combat, hors son PT). */
const keyOf = (action) => action.type === "move" ? `move>${action.to}` : action.type === "say" ? null
	: `${action.type}:${action.item}${action.type === "equip" ? "" : `@${action.cell}`}`
const keysOf = (actions) => actions.map(keyOf).filter((key) => key !== null)
const sorted = (values) => [...values].sort()
const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index])
const finalCell = (start, actions) => actions.filter((action) => action.type === "move").at(-1)?.to ?? start

/**
 * Divergence entre la décision jouée et la décision rejouée d'un tour. `identique` : mêmes actions dans le même ordre (paroles
 * exceptées) et mêmes PT et PM dépensés. Sinon `enQuoi` : `ordre` (mêmes actions, autre ordre), `objet` (armes ou puces différentes),
 * `cible` (mêmes objets, autres cases visées), `deplacement` (autre case de fin ou autres PM), `pt`, `pm` (dépense différente) ;
 * `premierEcart` : rang (1 = première action) et les deux actions à ce rang ; `resume` : une phrase.
 */
export function divergenceOf(played, replayed) {
	const a = keysOf(played.actions), b = keysOf(replayed.actions)
	const tp = { joue: played.spent.tp, rejoue: replayed.spent.tp }, mp = { joue: played.spent.mp, rejoue: replayed.spent.mp }
	if (same(a, b) && tp.joue === tp.rejoue && mp.joue === mp.rejoue) return { identique: true }
	const enQuoi = []
	const uses = (keys) => keys.filter((key) => !key.startsWith("move>"))
	const itemsOf = (keys) => sorted(uses(keys).map((key) => key.replace(/@\d+$/, "")))
	if (!same(a, b) && same(sorted(a), sorted(b))) enQuoi.push("ordre")
	if (!same(itemsOf(a), itemsOf(b))) enQuoi.push("objet")
	else if (!same(sorted(uses(a)), sorted(uses(b)))) enQuoi.push("cible")
	const cells = { joue: finalCell(played.cell, played.actions), rejoue: finalCell(played.cell, replayed.actions) }
	if (cells.joue !== cells.rejoue || mp.joue !== mp.rejoue) enQuoi.push("deplacement")
	if (tp.joue !== tp.rejoue) enQuoi.push("pt")
	if (mp.joue !== mp.rejoue) enQuoi.push("pm")
	const meaningful = (actions) => actions.filter((action) => action.type !== "say")
	const x = meaningful(played.actions), y = meaningful(replayed.actions)
	const rank = x.findIndex((action, index) => keyOf(action) !== (y[index] === undefined ? undefined : keyOf(y[index])))
	const at = rank >= 0 ? rank : x.length < y.length ? x.length : -1
	const premierEcart = at < 0 ? null
		: { rang: at + 1, joue: x[at] === undefined ? "(fin du tour)" : actionText(x[at]), rejoue: y[at] === undefined ? "(fin du tour)" : actionText(y[at]) }
	const parts = []
	if (premierEcart !== null) parts.push(`action ${premierEcart.rang} : joué « ${premierEcart.joue} », rejoué « ${premierEcart.rejoue} »`)
	if (cells.joue !== cells.rejoue) parts.push(`case de fin ${cells.joue} jouée, ${cells.rejoue} rejouée`)
	if (tp.joue !== tp.rejoue) parts.push(`PT ${tp.joue}/${played.tp} joués, ${tp.rejoue}/${played.tp} rejoués`)
	if (mp.joue !== mp.rejoue) parts.push(`PM ${mp.joue}/${played.mp} joués, ${mp.rejoue}/${played.mp} rejoués`)
	return { identique: false, enQuoi, premierEcart, caseFinale: cells, pt: tp, pm: mp, resume: parts.join(" ; ") }
}

/** Lignes de la recherche du poireau (jusqu'à `[Book] planning ops` : ensuite viennent les plans calculés pour ses alliés). */
function searchOf(lines) {
	const end = lines.findIndex((line) => line.startsWith("[Book] planning ops"))
	const own = end < 0 ? lines : lines.slice(0, end + 1)
	const cut = (line) => line === undefined ? null : line.length > LINE_MAX ? `${line.slice(0, LINE_MAX - 1)}…` : line
	const beams = own.filter((line) => line.startsWith("[Book] beam "))
	const score = /^\[Book\] beam (-?[\d.]+):/.exec(beams[0] ?? "")
	const chosen = own.find((line) => line.startsWith("[Book] chosen"))
	// Alternatives : enchaînements du faisceau dont le tour joué (premier crochet) diffère du choix et des alternatives déjà gardées.
	const firstStep = (line) => /: (\[[^\]]*\])/.exec(line ?? "")?.[1] ?? null
	const seen = new Set([firstStep(chosen)])
	const alternatives = []
	for (const line of beams) {
		const first = firstStep(line)
		if (seen.has(first) || alternatives.length >= ALTERNATIVES) continue
		seen.add(first)
		alternatives.push(cut(line))
	}
	return {
		choix: cut(chosen),
		score: score === null ? null : Number(score[1]),
		alternatives,
		nonRetenu: cut(own.find((line) => line.startsWith("[Book] unchosen"))),
		plan: /^\[Book\] planning ops: \d+, plan (.+)$/.exec(own.find((line) => line.startsWith("[Book] planning ops")) ?? "")?.[1] ?? null
	}
}

/** Résultat d'un poireau : tours demandés, côte à côte. `replayed` : sortie de `run-fight.mjs` (option `decisions`). */
export function compareLeek(played, replayed, turns) {
	const byStart = new Map((replayed.turns ?? []).map((turn) => [turn.start, turn]))
	const rows = []
	let diverged = false
	for (const real of played) {
		const mine = byStart.get(real.start)
		const wanted = turns === "all" || turns.includes(real.round)
		if (wanted) {
			const row = {
				tour: real.round,
				etat: { case: real.cell, pv: real.life, pvMax: real.maxLife, pt: real.tp, pm: real.mp, fidele: real.causes.length === 0,
					...(real.causes.length > 0 ? { causes: real.causes } : {}), memoireFidele: !diverged },
				joue: { actions: real.actions.map(actionText), pt: real.spent.tp, pm: real.spent.mp }
			}
			if (mine === undefined) row.rejoue = { erreur: "tour absent du rejeu" }
			else {
				row.rejoue = { actions: mine.actions.map(actionText), pt: mine.spent?.tp ?? null, pm: mine.spent?.mp ?? null, ...searchOf(mine.lines) }
				if (mine.error !== null) row.rejoue.erreur = mine.error.slice(0, LINE_MAX)
				row.divergence = divergenceOf(real, { actions: mine.actions, spent: mine.spent ?? { tp: 0, mp: 0 } })
			}
			rows.push(row)
		}
		if (mine === undefined || mine.diverged !== null) diverged = true
	}
	return rows
}

// ---- Limites et bornage ----

/** Limites de fidélité, écrites dans la sortie. */
export function limitsOf({ realEnd }) {
	return [
		"Combat lu dans le rapport public (fight/get), sans le journal de l'IA (fight/get-logs) : la version qui a joué, ses lignes [Book] et l'horizon réel de chaque recherche sont inconnus ; « joue » vient des actions du combat, « choix », « score » et « alternatives » du seul rejeu.",
		"Opérations non modélisées : hors du jeu aucune recherche n'est coupée par le budget d'opérations ; en combat, une recherche coupée a pu décider autrement.",
		"État du début de tour reconstruit depuis data.actions : cases, PV et PV max, effets en cours, recharges (puces et équipe), PT et PM, bulbes invoqués ; contrôlé par les PT et PM de chaque fin de tour. « etat.fidele » faux (avec ses causes) après une attraction, poussée ou répulsion, une résurrection ou une action inconnue.",
		"Table des armes, puces et bulbes du jour du rejeu (API publique), pas celle du jour du combat.",
		"Après la première action rejouée qui diffère du combat, le reste du tour est joué à blanc : PT, PM, case, arme et recharges seulement (ni dégâts, ni effets) ; une fuite (moveAwayFrom) différente du combat ne bouge pas.",
		`Mémoire du code (ennemis, historique, stagnation, duel, livre gardé) nourrie par ses propres tours rejoués${realEnd ? " ; la clôture de chaque tour est refaite sur l'état réel (recordMyTurnEnd)" : ""} : « memoireFidele » faux après un tour où le rejeu a quitté le combat réel.`,
		"Messages d'équipe absents du rapport : un poireau rejoué seul ; un suiveur qui a exécuté le plan de son chef n'est pas reproduit.",
		"IA déduite du nom du poireau (version.ia) ; tours des bulbes rejoués mais non rendus ; jets de dégâts et critiques : ceux du combat tant que le rejeu le suit."
	]
}

const bytes = (value) => Buffer.byteLength(JSON.stringify(value), "utf8")

/**
 * Sortie bornée à `maxBytes` octets (JSON compact). Réductions successives, notées dans `tronque` : alternatives réduites à une,
 * détail retiré des tours identiques, alternatives retirées partout, puis tours retirés (identiques d'abord, puis les derniers),
 * listés dans `tronque.toursOmis`.
 */
export function bound(result, maxBytes = MAX_BYTES) {
	if (bytes(result) <= maxBytes) return result
	const out = structuredClone(result)
	const rows = () => out.poireaux.flatMap((leek) => leek.tours)
	const steps = [
		["alternatives réduites à une", () => rows().forEach((row) => { if (row.rejoue?.alternatives) row.rejoue.alternatives = row.rejoue.alternatives.slice(0, 1) })],
		["détail retiré des tours identiques", () => rows().filter((row) => row.divergence?.identique).forEach((row) => {
			row.rejoue = { identiqueAuJoue: true, score: row.rejoue.score }
			delete row.etat
		})],
		["alternatives et coup écarté retirés", () => rows().forEach((row) => { delete row.rejoue?.alternatives; delete row.rejoue?.nonRetenu })]
	]
	out.tronque = { reductions: [], toursOmis: [] }
	for (const [label, apply] of steps) {
		apply()
		out.tronque.reductions.push(label)
		if (bytes(out) <= maxBytes) return out
	}
	// Tours retirés : les identiques d'abord, puis du dernier au premier.
	out.tronque.reductions.push("tours retirés")
	const order = out.poireaux.flatMap((leek, index) => leek.tours.map((row) => ({ index, row })))
		.sort((p, q) => Number(q.row.divergence?.identique === true) - Number(p.row.divergence?.identique === true) || q.row.tour - p.row.tour)
	for (const { index, row } of order) {
		if (bytes(out) <= maxBytes) break
		const leek = out.poireaux[index]
		leek.tours = leek.tours.filter((other) => other !== row)
		out.tronque.toursOmis.push(`${leek.poireau.nom}:${row.tour}`)
	}
	return out
}

// ---- Rejeu ----

/** Rejoue `leek` avec `build` dans un processus neuf (`run-fight.mjs`, mémoire du code propre à ce rejeu). */
function replayDecisions(build, file, items, leek) {
	const job = { dist: build.dist, fight: file, items, entries: entriesOf(leek.name), leek: leek.entity, depths: {}, decisions: true }
	return new Promise((done) => {
		const child = spawn(process.execPath, [join(HERE, "run-fight.mjs")], { stdio: ["pipe", "pipe", "pipe"] })
		const out = [], err = []
		child.stdout.on("data", (chunk) => out.push(chunk))
		child.stderr.on("data", (chunk) => err.push(chunk))
		child.on("close", (code) => {
			if (code === 0) done(JSON.parse(Buffer.concat(out).toString("utf8")))
			else done({ unplayable: `rejeu interrompu : ${Buffer.concat(err).toString("utf8").trim().split("\n").pop()}` })
		})
		child.stdin.end(JSON.stringify(job))
	})
}

/** Résultat complet (borné) d'une demande validée par `parseArgs`. */
export async function rejeuTour(args) {
	const { fight, file } = await loadFight(args.fight, args.file, args.cache)
	const leeks = leeksOf(fight, args.leek)
	const build = buildOf(args.ref, args.cache)
	if (build.unplayable !== undefined) throw new Error(`version ${args.ref} non rejouable : ${build.unplayable}`)
	await loadRawTables(args.cache)
	const items = join(args.cache, "items.json")
	const tables = tablesFrom(JSON.parse(readFileSync(items, "utf8")))
	const runs = await pool(leeks.map((leek) => () => replayDecisions(build, file, items, leek)))
	let realEnd = false
	const poireaux = leeks.map((leek, index) => {
		const run = runs[index]
		const played = playedTurns(fight, tables, leek.entity)
		const entry = { poireau: { id: leek.leek, entite: leek.entity, nom: leek.name, equipe: leek.team }, ia: run.entry ?? null }
		if (run.unplayable !== undefined) return { ...entry, erreur: run.unplayable, tours: [] }
		realEnd ||= run.realEnd === true
		const rows = compareLeek(played, run, args.turns)
		const missing = args.turns === "all" ? [] : args.turns.filter((turn) => !played.some((real) => real.round === turn))
		return { ...entry, tours: rows, ...(missing.length > 0 ? { toursAbsents: missing } : {}) }
	})
	const result = {
		format: FORMAT,
		combat: { id: args.fight, url: `https://leekwars.com/fight/${args.fight}`, date: fight.date ?? null, contexte: fight.context ?? null,
			type: fight.type ?? null, vainqueur: fight.winner ?? null,
			manches: fight.data.actions.reduce((last, action) => action[0] === 6 ? action[1] : last, 1) },
		version: { ref: args.ref, commit: build.label },
		demande: { tours: args.turns, poireau: args.leek },
		poireaux,
		limites: limitsOf({ realEnd }),
		tronque: null
	}
	return bound(result, args.maxBytes)
}

async function main() {
	let args = null
	try {
		args = parseArgs(process.argv.slice(2))
		const result = await rejeuTour(args)
		const text = `${JSON.stringify(result)}\n`
		if (args.out === null) process.stdout.write(text)
		else writeFileSync(args.out, text)
	} catch (error) {
		// L'erreur est aussi rendue en JSON dans `--out` : HQ la lit dans l'artefact comme un résultat.
		const at = process.argv.indexOf("--out")
		const out = args?.out ?? (at > 1 && process.argv[at + 1] !== undefined && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : null)
		if (out !== null) writeFileSync(out, `${JSON.stringify({ format: FORMAT, erreur: error.message })}\n`)
		console.error(`rejeu-tour : ${error.message}`)
		process.exitCode = 1
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
