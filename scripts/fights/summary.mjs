// Résumé compact des combats copiés de HQ (`data/resume.md`, généré, non suivi par Git), portage de `FightSummary.py` (ancien
// LWGarden). Les combats sont lus dans la copie de copy.mjs (KASSBI_FIGHTS, sinon data/hq-fights).
//
//     npm run fights:summary                                  réécrit data/resume.md
//     npm run fights:summary -- --fight 123                   un combat : résultat, ops par tour
//     npm run fights:summary -- --fight 123 --turns           tour par tour : distance, PM et actions payantes, dégâts, décisions
//     npm run fights:summary -- --fight 123 --grep PLANNING   lignes de log correspondantes
//
// Le résumé est l'entrée de l'analyse : le lire d'abord, puis n'ouvrir que les combats qu'il désigne.
import { mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { loadPublications } from "../deploy/publications.mjs"
import { asInt, DATA_FOLDER, fightFolderIn, fightOutcome, fightsFolder, isObject, listArchivedFights, readJson, UNKNOWN_VERSION, versionForFight } from "./archive.mjs"

export const COPY_HINT = "lancer `npm run fights:copy` (copie des combats de HQ)"
export const SUMMARY_FILE = "resume.md"
const MAX_LISTED_LOSSES = 15
// Ligne écrite en fin de tour par logTurnOperations (src/Toolbox/Debug.ts).
const TURN_OPERATIONS = /\bOperations: (\d+)\/(\d+) \(/g
// Ligne écrite en fin de tour de bulbe par playBulbTurn (src/Team/BulbTurn.ts), jamais « Operations: » (elle remplacerait celle du
// chef). Non ancrée à la fin : elle continue par « , leader ended at <X> ».
const BULB_OPERATIONS = /\[Bulb\] #\d+ ops: entry (\d+), end (\d+)\/(\d+) \(/g
const STRATEGY_LINE = /^Strat[eé]gie[ \t]*:[ \t]*(.+)$/im

/** Entier arrondi comme `"{:.0f}".format` de Python : une égalité exacte va au pair. */
export function fixed0(value) {
	const floor = Math.floor(value)
	const fraction = value - floor
	const rounded = fraction > 0.5 ? floor + 1 : fraction < 0.5 ? floor : floor % 2 === 0 ? floor : floor + 1
	return String(rounded === 0 ? 0 : rounded)
}

/** Valeur affichée comme `str()` de Python (None, True, False) pour garder les sorties de l'ancien script. */
const show = (value) => value === null || value === undefined ? "None" : value === true ? "True" : value === false ? "False" : String(value)

/** Chaque texte d'un arbre JSON, dans l'ordre du document (le format des logs n'est pas supposé). */
export function* iterStrings(node) {
	if (typeof node === "string") yield node
	else if (Array.isArray(node)) for (const value of node) yield* iterStrings(value)
	else if (isObject(node)) for (const value of Object.values(node)) yield* iterStrings(value)
}

function percentages(texts, pattern, pick) {
	const result = []
	for (const text of texts) {
		for (const match of text.matchAll(pattern)) {
			const [used, maximum] = pick(match)
			if (Number(maximum) > 0) result.push(100 * Number(used) / Number(maximum))
		}
	}
	return result
}

/** Part du budget d'opérations employée à la fin de chaque tour journalisé. */
export const turnOperations = (logs) => percentages(iterStrings(logs), TURN_OPERATIONS, (match) => [match[1], match[2]])

/** Part du budget à la fin de chaque tour de bulbe journalisé (le compteur que le moteur limite). */
export const bulbOperations = (logs) => percentages(iterStrings(logs), BULB_OPERATIONS, (match) => [match[2], match[3]])

function names(leeks) {
	const list = isObject(leeks) ? Object.values(leeks) : Array.isArray(leeks) ? leeks : []
	return list.filter((leek) => isObject(leek) && leek.name).map((leek) => String(leek.name))
}

/** Noms des poireaux du camp de l'éleveur (own) ou de l'autre camp ([] si les camps sont inconnus). */
function sideNames(fight, farmerId, own) {
	const farmer = asInt(farmerId)
	for (const [mine, other] of [[1, 2], [2, 1]]) {
		const farmers = fight[`farmers${mine}`]
		const ids = new Set(isObject(farmers) ? Object.keys(farmers).map(asInt) : [])
		ids.add(asInt(fight[`farmer${mine}`]))
		if (farmer !== null && ids.has(farmer)) return names(fight[`leeks${own ? mine : other}`])
	}
	return []
}

export const opponents = (fight, farmerId) => sideNames(fight, farmerId, false)
/** Noms de nos poireaux du combat (les invocations ne sont pas dans leeks1 / leeks2). */
export const ownLeeks = (fight, farmerId) => sideNames(fight, farmerId, true)

const MAP_WIDTH = 18
// Codes d'action du moteur (leek-wars-generator, action/Action.java).
const ACTION_DEAD = 5, ACTION_NEW_TURN = 6, ACTION_LEEK_TURN = 7, ACTION_END_TURN = 8, ACTION_SUMMON = 9
const ACTION_MOVE = 10, ACTION_USE_CHIP = 12, ACTION_SET_WEAPON = 13, ACTION_USE_WEAPON = 16
const ACTION_AI_ERROR = 1002
// [type, cible, vie perdue, érosion] : direct (LOST_LIFE), DAMAGE_RETURN, LIFE_DAMAGE, POISON_DAMAGE, AFTEREFFECT.
// NOVA_DAMAGE (107) baisse la vie maximale, pas la vie : non compté.
const ACTION_LIFE_DAMAGE = [101, 108, 109, 110, 111]
const LOG_TEXT_TYPES = [1, 2, 3]
// Lignes répétées à chaque tour, sans décision.
const LOG_NOISE = ["Accessible zone", "Danger zone", "[Reachable]", "===", "\n===", "Enemy HP", "[Chips]", "[Speech]", "Operations:", "RAM:"]
const PLAN_LINE = /^\[(Tactical|Reserve)\] plan before execution (\{[\s\S]*)$/
const PLAN_KEYS = ["tp", "tpAvailable", "mp", "mpAvailable", "weapon", "chips", "protection", "attack", "usefulDamage", "danger", "nextTurn", "score", "searchStatus"]
const MAX_LOG_LINE = 240
// Ligne de fin de tour écrite par src/Classes/Context/ActionHistory.ts : PT et PM exacts, résultats.
const HISTORY_LINE = /^\[History\] T\d+ TP (-?\d+)\/(-?\d+) MP (-?\d+)\/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+)/

const floorDiv = (a, b) => Math.floor(a / b)

/** Nombre de pas entre deux cases de la carte en losange (les ids diffèrent de 17 ou 18 par pas). */
export function cellDistance(first, second) {
	const position = (cell) => {
		const row = floorDiv(cell, 2 * MAP_WIDTH - 1)
		const column = cell - row * (2 * MAP_WIDTH - 1)
		const [x, y] = column < MAP_WIDTH ? [2 * column, 2 * row] : [2 * (column - MAP_WIDTH) + 1, 2 * row + 1]
		return [floorDiv(x + y, 2), floorDiv(y - x, 2)]
	}
	const [x1, y1] = position(first)
	const [x2, y2] = position(second)
	return Math.abs(x1 - x2) + Math.abs(y1 - y2)
}

/** `json.dumps` de Python (séparateurs « , » et « : », accents gardés), pour les lignes de plan. */
function pyDumps(value) {
	if (Array.isArray(value)) return `[${value.map(pyDumps).join(", ")}]`
	if (isObject(value)) return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${pyDumps(item)}`).join(", ")}}`
	return JSON.stringify(value)
}

const isEmpty = (value) => value === null || value === undefined || (Array.isArray(value) && !value.length) || (isObject(value) && !Object.keys(value).length)

function compactLog(text) {
	const plan = PLAN_LINE.exec(text)
	if (plan) {
		try {
			const payload = JSON.parse(plan[2])
			const kept = {}
			for (const key of PLAN_KEYS) if (!isEmpty(payload[key])) kept[key] = payload[key]
			return `[${plan[1]}] plan ${pyDumps(kept)}`
		} catch {
			// ligne gardée telle quelle
		}
	}
	const joined = text.split(/\s+/).filter(Boolean).join(" ")
	const characters = [...joined]
	return characters.length <= MAX_LOG_LINE ? joined : `${characters.slice(0, MAX_LOG_LINE).join("")}…`
}

/** Map {index d'action: [lignes de texte]} de nos poireaux, sans les marques de carte. */
function turnLogs(logs) {
	const byIndex = new Map()
	for (const farmerLogs of isObject(logs) ? Object.values(logs) : []) {
		if (!isObject(farmerLogs)) continue
		for (const [index, entries] of Object.entries(farmerLogs)) {
			for (const entry of Array.isArray(entries) ? entries : []) {
				if (Array.isArray(entry) && entry.length > 2 && LOG_TEXT_TYPES.includes(entry[1]) && typeof entry[2] === "string") {
					const key = asInt(index)
					if (!byIndex.has(key)) byIndex.set(key, [])
					byIndex.get(key).push(entry[2])
				}
			}
		}
	}
	return byIndex
}

/**
 * Un enregistrement par tour de chacun de nos poireaux : ce qui était disponible, employé, décidé. Les PM employés sont exacts
 * (longueur des chemins). Les PT ne sont pas dans l'archive : `paid_actions` compte tirs, puces et changements d'arme (un tour sans
 * aucun a perdu tous ses PT), et la ligne [History] les donne quand elle existe.
 */
export function timeline(fight, logs, farmerId) {
	const data = isObject(fight.data) ? fight.data : {}
	const leeks = new Map((Array.isArray(data.leeks) ? data.leeks : []).filter(isObject).map((leek) => [leek.id, leek]))
	const farmer = asInt(farmerId)
	const mine = new Set([...leeks].filter(([, leek]) => asInt(leek.farmer) === farmer).map(([id]) => id))
	const myTeams = new Set([...mine].map((id) => leeks.get(id).team ?? null))
	const cells = new Map([...leeks].map(([id, leek]) => [id, leek.cellPos ?? null]))
	// Une invocation est listée dès le début mais n'existe qu'après son action SUMMON [9, invocateur, id, case, résultat].
	const alive = new Set([...leeks].filter(([, leek]) => !leek.summon).map(([id]) => id))
	const logsByIndex = turnLogs(logs)

	const nearestEnemy = (leek) => {
		let best = null
		for (const other of alive) {
			if (myTeams.has(leeks.get(other)?.team ?? null)) continue
			if ((cells.get(other) ?? null) === null || (cells.get(leek) ?? null) === null) continue
			const distance = cellDistance(cells.get(leek), cells.get(other))
			if (best === null || distance < best) best = distance
		}
		return best
	}

	const turns = []
	let current = null
	let actor = null
	let turnNumber = 1
	let before = new Map()
	const lastEnemyShift = new Map()
	const actions = Array.isArray(data.actions) ? data.actions : []
	actions.forEach((action, index) => {
		if (!Array.isArray(action) || !action.length) return
		const kind = action[0]
		if (kind === ACTION_NEW_TURN && action.length > 1) {
			turnNumber = action[1]
		} else if (kind === ACTION_LEEK_TURN && action.length > 1) {
			actor = action[1]
			if (mine.has(actor)) {
				current = {
					turn: turnNumber, leek: leeks.get(actor).name ?? null, start: index, summon: Boolean(leeks.get(actor).summon),
					distance_start: nearestEnemy(actor), mp_total: null, tp_total: null,
					mp_used: 0, shots: 0, chips: 0, weapon_changes: 0, dealt: 0, taken: 0, error: false, complete: false,
					enemy_shift: lastEnemyShift.has(actor) ? lastEnemyShift.get(actor) : null, logs: [],
				}
				turns.push(current)
			} else {
				current = null
				before = new Map([...mine].filter((leek) => alive.has(leek)).map((leek) => [leek, nearestEnemy(leek)]))
			}
		} else if (kind === ACTION_MOVE && action.length > 3) {
			cells.set(action[1], action[2])
			if (current !== null && action[1] === actor) current.mp_used += action[3].length
		} else if (kind === ACTION_SUMMON && action.length > 3) {
			alive.add(action[2])
			cells.set(action[2], action[3])
		} else if (kind === ACTION_DEAD && action.length > 1) {
			// [5, victime, tueur] ; une invocation meurt avec son invocateur, sans tueur ([5, victime]).
			alive.delete(action[1])
		} else if (ACTION_LIFE_DAMAGE.includes(kind) && action.length > 2) {
			if (mine.has(action[1])) {
				if (turns.length) turns.at(-1).taken += action[2]
			} else if (current !== null) {
				current.dealt += action[2]
			}
		} else if (current !== null && kind === ACTION_USE_WEAPON) {
			current.shots++
		} else if (current !== null && kind === ACTION_USE_CHIP) {
			current.chips++
		} else if (current !== null && kind === ACTION_SET_WEAPON) {
			current.weapon_changes++
		} else if (current !== null && kind === ACTION_AI_ERROR) {
			current.error = true
		} else if (kind === ACTION_END_TURN && action.length > 3) {
			if (current !== null && action[1] === actor) {
				Object.assign(current, { end: index, tp_total: action[2], mp_total: action[3], distance_end: nearestEnemy(actor) })
			} else if (!mine.has(actor)) {
				for (const [leek, distance] of before) {
					const after = alive.has(leek) ? nearestEnemy(leek) : null
					if (distance !== null && after !== null) lastEnemyShift.set(leek, after - distance)
				}
			}
		}
	})
	const indices = [...logsByIndex.keys()].filter((index) => index !== null).sort((a, b) => a - b)
	for (const turn of turns) {
		const end = "end" in turn ? turn.end : turn.start + 1
		// Les lignes du tour du poireau suivant commencent à l'index end + 1 : elles ne sont pas de ce tour.
		const lines = indices.filter((index) => turn.start <= index && index <= end).flatMap((index) => logsByIndex.get(index))
		// Un tour de bulbe n'écrit ni « TURN END » ni « Operations: », seulement « [Bulb] ... ops » : seule une action d'erreur d'IA
		// l'interrompt. Archivé avant cette ligne, ses opérations restent inconnues.
		turn.complete = turn.summon || lines.some((text) => text.includes("TURN END")) || !lines.length
		const operations = turn.summon ? bulbOperations(lines) : turnOperations(lines)
		turn.operations = operations.length ? operations.at(-1) : null
		turn.logs = lines.filter((text) => !LOG_NOISE.some((noise) => text.trim().startsWith(noise))).map(compactLog)
		turn.paid_actions = turn.shots + turn.chips + turn.weapon_changes
		turn.tp_used = turn.tp_available = turn.passive = null
		for (const text of lines) {
			const history = HISTORY_LINE.exec(text.trim())
			if (history) {
				const values = history.slice(1).map(Number)
				;[turn.tp_used, turn.tp_available, turn.passive] = [values[0], values[1], values[6]]
			}
		}
		if (!("distance_end" in turn)) turn.distance_end = null
		const ownShift = turn.distance_end !== null && turn.distance_start !== null ? turn.distance_end - turn.distance_start : null
		turn.flags = [
			["tour interrompu ou erreur d'IA", turn.error || !turn.complete],
			["aucune action payante : PT tous perdus", turn.paid_actions === 0 && turn.tp_used === null],
			[`PT inutilisés : ${(turn.tp_available || 0) - (turn.tp_used || 0)}`, turn.tp_used !== null && turn.tp_used < turn.tp_available],
			["PM inutilisés", turn.mp_total !== null && turn.mp_used < turn.mp_total],
			["recule alors que l'ennemi s'éloignait", ownShift !== null && ownShift > 0 && (turn.enemy_shift || 0) > 0],
		].filter(([, raised]) => raised).map(([flag]) => flag)
	}
	return turns
}

const sum = (values) => values.reduce((total, value) => total + value, 0)

/** Agrégat d'une liste de tours, pour le résumé. */
export function waste(turns) {
	const counted = turns.filter((turn) => turn.mp_total)
	const withHistory = turns.filter((turn) => turn.tp_used !== null)
	return {
		turns: turns.length,
		idle: turns.filter((turn) => turn.paid_actions === 0).length,
		broken: turns.filter((turn) => turn.error || !turn.complete).length,
		mp_unused: sum(counted.map((turn) => turn.mp_total - turn.mp_used)),
		mp_total: sum(counted.map((turn) => turn.mp_total)),
		tp_unused: sum(withHistory.map((turn) => turn.tp_available - turn.tp_used)),
		tp_total: sum(withHistory.map((turn) => turn.tp_available)),
	}
}

const folderOf = (dataDir, meta, environ) => fightFolderIn(fightsFolder(dataDir, environ), meta.fight_id, meta.farmer_id ?? null, meta.account)

export function describeFight(dataDir, meta, environ = process.env) {
	const folder = folderOf(dataDir, meta, environ)
	const fight = readJson(join(folder, "fight.json"), {})
	const logs = readJson(join(folder, "logs.json"), null)
	const report = fight.report
	const operations = turnOperations(logs)
	const bulbs = bulbOperations(logs)
	// Le pic est le plus haut compteur en fin de tour, bulbes compris : le moteur limite ce compteur.
	const peaks = [...operations, ...bulbs]
	return {
		fight_id: meta.fight_id,
		account: meta.account,
		date: asInt(meta.date),
		outcome: fightOutcome(fight, meta.farmer_id ?? null),
		turns: isObject(report) ? asInt(report.duration) : null,
		opponents: opponents(fight, meta.farmer_id ?? null),
		leeks: ownLeeks(fight, meta.farmer_id ?? null),
		has_logs: meta.logs_status === "ok",
		test: meta.test === true,
		operations,
		bulb_operations: bulbs,
		peak: peaks.length ? Math.max(...peaks) : null,
		turn_records: timeline(fight, logs, meta.farmer_id ?? null),
	}
}

/** Combats groupés par version : [[id de version, publication ou null, [combat]]], le plus récent d'abord. */
export function collect(dataDir, environ = process.env) {
	const publications = loadPublications(dataDir)
	const groups = new Map()
	for (const meta of listArchivedFights(dataDir, environ)) {
		const entry = describeFight(dataDir, meta, environ)
		const record = entry.date !== null ? versionForFight(publications, meta.account, entry.date) : null
		const key = record ? record.id : UNKNOWN_VERSION
		if (!groups.has(key)) groups.set(key, [record, []])
		groups.get(key)[1].push(entry)
	}
	return [...groups]
		.sort((a, b) => (b[1][0] ? b[1][0].published_at : 0) - (a[1][0] ? a[1][0].published_at : 0))
		.map(([key, [record, fights]]) => [key, record, [...fights].sort((a, b) => a.fight_id - b.fight_id)])
}

function lossLine(fight) {
	const details = []
	if (fight.turns !== null) details.push(`${fight.turns} tours`)
	if (fight.opponents.length) details.push(`vs ${fight.opponents.join(", ")}`)
	if (fight.peak !== null) details.push(`pic ops ${fixed0(fight.peak)} %`)
	if (!fight.has_logs) details.push("sans logs")
	return `- ${fight.fight_id} : ${details.join(" · ") || "aucun détail"}`
}

function outcomeCounts(fights) {
	const counts = {}
	for (const name of ["win", "loss", "draw"]) counts[name] = fights.filter((fight) => fight.outcome === name).length
	const decided = counts.win + counts.loss + counts.draw
	return { counts, rate: decided ? `${fixed0(100 * counts.win / decided)} %` : "n/a" }
}

/** Bilan d'une liste de combats, écrit de la même façon pour une version et pour un poireau. */
function record(fights) {
	const { counts, rate } = outcomeCounts(fights)
	return `${fights.length} combats — ${counts.win} victoires, ${counts.loss} défaites, ${counts.draw} nuls (${rate} de victoires)`
}

/**
 * {noms de nos poireaux du combat: [combat]}. Un combat où plusieurs de nos poireaux jouent ensemble est rangé sous tous leurs noms
 * (« Kassbi + Poireautecteur »), pas sous chacun : le combat est celui d'une équipe.
 */
export function perLeek(fights) {
	const groups = new Map()
	for (const fight of fights) {
		const key = [...fight.leeks].sort().join(" + ") || "poireau inconnu"
		if (!groups.has(key)) groups.set(key, [])
		groups.get(key).push(fight)
	}
	return [...groups].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

function median(values) {
	const sorted = [...values].sort((a, b) => a - b)
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const OUTCOME_NAMES = { win: "victoire", loss: "défaite", draw: "nul" }

export function render(groups) {
	const lines = [
		"# Résumé des combats",
		"",
		"Généré depuis la copie des combats de HQ par `npm run fights:summary` ; ne pas modifier à la main. Détail d'un combat : `--fight <id>`.",
	]
	if (!groups.length) lines.push("", `Aucun combat : ${COPY_HINT}.`)
	for (const [key, publication, all] of groups) {
		// Les combats de test (contre des robots) ne comptent pas dans les chiffres de la version.
		const tests = all.filter((fight) => fight.test)
		const fights = all.filter((fight) => !fight.test)
		const { counts, rate } = outcomeCounts(fights)
		lines.push("", `## ${key} — ${publication ? publication.subject : "version inconnue"}`)
		if (publication) {
			const strategy = STRATEGY_LINE.exec(publication.message ?? "")
			lines.push(`Compte ${publication.account}, publié le ${publication.published_at_iso ?? "?"}${publication.dirty ? ", sources modifiées par rapport au commit" : ""}.`)
			if (strategy) lines.push(`Stratégie : ${strategy[1].trim()}`)
		}
		lines.push(`Combats : ${fights.length} — ${counts.win} victoires, ${counts.loss} défaites, ${counts.draw} nuls (${rate} de victoires), ${fights.filter((fight) => !fight.has_logs).length} sans logs.`)
		if (tests.length) lines.push(`Combats de test (hors des chiffres de cette version) : ${record(tests)}. Combats ${tests.slice(-MAX_LISTED_LOSSES).map((fight) => fight.fight_id).join(", ")}.`)
		lines.push("Par poireau :")
		for (const [name, leekFights] of perLeek(fights)) lines.push(`- ${name} : ${record(leekFights)}.`)
		const measured = fights.filter((fight) => fight.peak !== null)
		if (measured.length) {
			const worst = measured.reduce((best, fight) => (fight.peak > best.peak ? fight : best))
			lines.push(`Ops : pic maximal ${fixed0(worst.peak)} % (combat ${worst.fight_id}), médiane des pics ${fixed0(median(measured.map((fight) => fight.peak)))} %.`)
		}
		const totals = waste(fights.flatMap((fight) => fight.turn_records))
		if (totals.turns) {
			lines.push(`Ressources : ${totals.turns} tours joués, ${totals.idle} sans aucune action payante (${fixed0(100 * totals.idle / totals.turns)} %), `
				+ `${fixed0(totals.mp_total ? 100 * totals.mp_unused / totals.mp_total : 0)} % des PM inutilisés, ${totals.broken} tours interrompus ou en erreur.`)
			if (totals.tp_total) lines.push(`PT (ligne [History]) : ${fixed0(100 * totals.tp_unused / totals.tp_total)} % inutilisés sur ${totals.tp_total} disponibles.`)
			const idleShare = (fight) => waste(fight.turn_records).idle / fight.turn_records.length
			const worst = fights.filter((fight) => fight.turn_records.length).sort((a, b) => idleShare(b) - idleShare(a)).slice(0, 5)
			lines.push(`Combats les plus gaspilleurs (tours sans action payante) : ${worst.map((fight) => `${fight.fight_id} (${waste(fight.turn_records).idle}/${fight.turn_records.length}, ${OUTCOME_NAMES[fight.outcome] ?? "?"})`).join(", ")}.`)
		}
		const losses = fights.filter((fight) => fight.outcome === "loss")
		if (losses.length) {
			lines.push("", "Défaites :", ...losses.slice(-MAX_LISTED_LOSSES).map(lossLine))
			if (losses.length > MAX_LISTED_LOSSES) lines.push(`- … et ${losses.length - MAX_LISTED_LOSSES} plus anciennes.`)
		}
	}
	return `${lines.join("\n")}\n`
}

/** Réécrit data/resume.md (ou <data>/resume.md) ; rend son chemin. */
export function writeSummary(dataDir, environ = process.env) {
	const path = join(dataDir, SUMMARY_FILE)
	mkdirSync(dataDir, { recursive: true })
	writeFileSync(path, render(collect(dataDir, environ)), "utf8")
	return path
}

function shift(value) {
	if (value === null) return "inconnu"
	if (value < 0) return `s'est rapproché de ${-value}`
	return value > 0 ? `s'est éloigné de ${value}` : "n'a pas bougé"
}

export function printFight(dataDir, fightId, { pattern = null, turns = false, log = console.log, environ = process.env } = {}) {
	const metas = listArchivedFights(dataDir, environ).filter((meta) => meta.fight_id === fightId)
	if (!metas.length) {
		log(`Combat ${fightId} absent de ${fightsFolder(dataDir, environ)} : ${COPY_HINT}.`)
		return 1
	}
	for (const meta of metas) {
		const fight = describeFight(dataDir, meta, environ)
		log(`Combat ${show(fight.fight_id)} (${show(fight.account)}) : ${show(fight.outcome)}, ${show(fight.turns)} tours, vs ${fight.opponents.join(", ") || "?"}`)
		log(`Ops par tour (%) : ${fight.operations.map(fixed0).join(" ") || "aucune ligne d'opérations dans les logs"}`)
		if (fight.bulb_operations.length) log(`Ops en fin de tour des bulbes (%) : ${fight.bulb_operations.map(fixed0).join(" ")}`)
		for (const turn of turns ? fight.turn_records : []) {
			const tp = turn.tp_used !== null ? `${turn.tp_used}/${turn.tp_available} utilisés` : `disponibles ${show(turn.tp_total)}`
			log(`\nTour ${show(turn.turn)} — ${show(turn.leek)} : distance ${show(turn.distance_start)} → ${show(turn.distance_end)}, `
				+ `PM ${turn.mp_used}/${show(turn.mp_total)}, PT ${tp}, ${turn.shots} tirs, ${turn.chips} puces, ${turn.weapon_changes} changements d'arme`)
			log(`  ennemi juste avant : ${shift(turn.enemy_shift)} ; dégâts infligés ${turn.dealt}, subis ensuite ${turn.taken} ; `
				+ `ops ${turn.operations === null ? "?" : `${fixed0(turn.operations)} %`}`)
			if (turn.flags.length) log(`  À examiner : ${turn.flags.join(" ; ")}`)
			for (const line of turn.logs) log(`  | ${line}`)
		}
		if (pattern) {
			const folder = folderOf(dataDir, { ...meta, fight_id: fightId }, environ)
			const logs = readJson(join(folder, "logs.json"), null)
			const matcher = new RegExp(pattern, "i")
			for (const text of iterStrings(logs)) if (matcher.test(text)) log(text)
		}
	}
	return 0
}

const USAGE = "usage: summary.mjs [-h] [--data DATA] [--fight FIGHT] [--grep GREP] [--turns]"

/** Options de la ligne de commande ; lève une erreur d'usage. */
export function parseArguments(argv) {
	const options = { data: DATA_FOLDER, fight: null, grep: null, turns: false, help: false }
	for (let index = 0; index < argv.length; index++) {
		const [flag, inline] = argv[index].startsWith("--") && argv[index].includes("=") ? argv[index].split(/=(.*)/s) : [argv[index], undefined]
		if (flag === "-h" || flag === "--help") options.help = true
		else if (flag === "--turns") options.turns = true
		else if (["--data", "--fight", "--grep"].includes(flag)) {
			const value = inline ?? argv[++index]
			if (value === undefined) throw new Error(`argument ${flag}: expected one argument`)
			if (flag === "--fight") {
				if (!/^\s*[+-]?\d+\s*$/.test(value)) throw new Error(`argument --fight: invalid int value: '${value}'`)
				options.fight = Number.parseInt(value, 10)
			} else options[flag.slice(2)] = value
		} else throw new Error(`unrecognized arguments: ${argv[index]}`)
	}
	return options
}

export function main(argv = process.argv.slice(2), { log = console.log, environ = process.env } = {}) {
	let options
	try {
		options = parseArguments(argv)
	} catch (error) {
		console.error(`${USAGE}\nsummary.mjs: error: ${error.message}`)
		return 2
	}
	if (options.help) {
		log(`${USAGE}\n\nRésumé compact des combats copiés de HQ (data/resume.md).\n\n  --data   dossier des données (data/) ; combats : KASSBI_FIGHTS, sinon <data>/hq-fights\n  --fight  affiche un combat au lieu de réécrire le résumé\n  --grep   avec --fight : lignes de log correspondant à cette regex\n  --turns  avec --fight : déroulé tour par tour (ressources, décisions)`)
		return 0
	}
	const dataDir = resolve(options.data)
	if (options.fight !== null) return printFight(dataDir, options.fight, { pattern: options.grep, turns: options.turns, log, environ })
	if (!listArchivedFights(dataDir, environ).length) log(`Aucun combat dans ${fightsFolder(dataDir, environ)} : ${COPY_HINT}.`)
	log(`Résumé écrit : ${writeSummary(dataDir, environ)}`)
	return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = main()
