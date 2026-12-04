import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

/**
 * Tickets automatiques de Kass'leek HQ : un ticket GitHub ouvert par l'éleveur qui porte un bloc ```kassleek (JSON) est appliqué sans
 * relecture humaine, puis déployé (workflow « Ticket automatique », `traiter.mjs`). Deux types seulement :
 *
 *   { "type": "profil", "fichier": "src/Main/Kassbi_Book.ts", "poids": { "progress": "PROGRESS.presse" }, "avant": { "progress": "PROGRESS.normal" } }
 *   { "type": "repliques", "fichier": "src/Toolbox/Speeches.ts", "tableau": "SPEECH_ALCOLEEK_LIFE", "lignes": ["…"], "avant": ["…"] }
 *   { "type": "repliques", "fichier": "src/Toolbox/Speeches.ts", "tableau": "SPEECH_ALCOLEEK_LIFE", "ajouter": ["…"], "retirer": ["…"] }
 *
 * `avant` est facultatif : s'il ne correspond plus au fichier, le ticket est refusé (profil ou tableau changé depuis la demande). Tout autre
 * changement passe par une proposition de traitement validée par l'éleveur (CLAUDE.md, « Tickets »). Ce module ne fait qu'écrire les
 * fichiers et le message du commit ; il refuse (exception `TicketError`) tout ce qui sort du contrat.
 */

export class TicketError extends Error {}

export const MAX_LINE_LENGTH = 200

const BLOCK = /```kassleek[ \t]*\r?\n([\s\S]*?)\r?\n```/g

/** Contenu JSON du bloc ```kassleek d'un ticket ; null sans bloc ; erreur s'il y en a plusieurs ou s'il ne se lit pas. */
export function blockOf(body) {
	const blocks = [...String(body ?? "").matchAll(BLOCK)]
	if (blocks.length === 0) return null
	if (blocks.length > 1) throw new TicketError("plusieurs blocs kassleek : un seul changement par ticket")
	try {
		return JSON.parse(blocks[0][1])
	} catch (error) {
		throw new TicketError(`bloc kassleek illisible (JSON attendu) : ${error.message}`)
	}
}

/** Niveaux nommés tels que les lit HQ (`parseLevels`, mêmes expressions que `tests/profile-levels.test.mjs`) : { GROUPE: { niveau: valeur } }. */
export function levelsOf(source) {
	const groups = {}
	for (const match of source.matchAll(/(\/\*\*[\s\S]*?\*\/)\s*export const ([A-Z_]+) = \{([\s\S]*?)\} as const/g)) {
		groups[match[2]] = Object.fromEntries(
			[...match[3].matchAll(/(\/\*\*[\s\S]*?\*\/)\s*([A-Za-z_]\w*)\s*:\s*(-?\d+(?:\.\d+)?)/g)].map((level) => [level[2], Number(level[3])])
		)
	}
	return groups
}

const PROFILE = /const leekProfile = new LeekProfile\(\{([^}]*)\}\)/

function bumpFileVersion(source, file) {
	const match = /^\/\/ file version: (\d+)$/m.exec(source)
	if (match === null) throw new TicketError(`${file} : ligne « // file version: N » introuvable`)
	return source.replace(match[0], `// file version: ${Number(match[1]) + 1}`)
}

const number = (value) => String(value).replace(".", ",")

/** Nom de l'IA d'un fichier de `Main/` : `src/Main/Kassbi_Book.ts` -> `Kassbi`. */
export function aiOf(file) {
	return file.replace(/^.*\//, "").replace(/\.ts$/, "").replace(/_Book$/, "")
}

function readTarget(root, file, pattern, what) {
	if (typeof file !== "string" || !pattern.test(file) || file.includes("..")) throw new TicketError(`fichier hors contrat pour ${what} : ${file}`)
	const path = join(root, file)
	if (!existsSync(path)) throw new TicketError(`fichier absent : ${file}`)
	return readFileSync(path, "utf8")
}

/** Profil : remplace les niveaux demandés dans `leekProfile` du fichier. Rend la liste des changements (vide : déjà en place). */
export function applyProfile(root, change) {
	const file = change.fichier
	let source = readTarget(root, file, /^src\/Main\/\w+\.ts$/, "un profil")
	const literal = PROFILE.exec(source)
	if (literal === null) throw new TicketError(`${file} : profil « const leekProfile = new LeekProfile({ … }) » introuvable`)
	const declared = Object.fromEntries([...literal[1].matchAll(/(\w+):\s*([A-Z_]+)\.(\w+)/g)].map(([, key, group, level]) => [key, { group, level }]))
	const levels = levelsOf(readFileSync(join(root, "src/Classes/Plannification/WeightLevels.ts"), "utf8"))
	const wanted = change.poids
	if (wanted === null || typeof wanted !== "object" || Array.isArray(wanted) || Object.keys(wanted).length === 0) {
		throw new TicketError("« poids » attendu : { poids: \"GROUPE.niveau\" }")
	}
	const changes = []
	let body = literal[1]
	for (const [key, text] of Object.entries(wanted)) {
		const current = declared[key]
		if (current === undefined) throw new TicketError(`${file} : poids inconnu ou non écrit par un niveau nommé : ${key}`)
		const target = /^([A-Z_]+)\.([A-Za-z_]\w*)$/.exec(String(text))
		if (target === null) throw new TicketError(`${key} : niveau attendu sous la forme GROUPE.niveau, reçu ${text}`)
		if (target[1] !== current.group) throw new TicketError(`${key} : niveau du groupe ${current.group} attendu, reçu ${text}`)
		if (levels[target[1]]?.[target[2]] === undefined) throw new TicketError(`${text} : niveau absent de WeightLevels.ts`)
		if (target[2] === current.level) continue
		const before = change.avant?.[key]
		if (before !== undefined && before !== `${current.group}.${current.level}`) {
			throw new TicketError(`${key} : le fichier porte ${current.group}.${current.level}, le ticket attendait ${before} (profil changé depuis la demande)`)
		}
		body = body.replace(new RegExp(`(\\b${key}:\\s*)${current.group}\\.${current.level}\\b`), `$1${text}`)
		const group = levels[current.group]
		changes.push({ key, from: current.level, fromValue: group[current.level], to: target[2], toValue: group[target[2]] })
	}
	if (changes.length === 0) return { files: [], changes }
	const imported = /import \{([^}]*)\} from "\.\.\/Classes\/Plannification\/WeightLevels\.js"/.exec(source)?.[1] ?? ""
	for (const key of changes.map((c) => c.key)) {
		if (!new RegExp(`\\b${declared[key].group}\\b`).test(imported)) throw new TicketError(`${file} : ${declared[key].group} n'est pas importé`)
	}
	source = bumpFileVersion(source.replace(literal[1], body), file)
	writeFileSync(join(root, file), source)
	return { files: [file], changes }
}

/** Littéraux "…" d'un tableau de `Speeches.ts`, tels qu'écrits dans le source. */
function itemsOf(arrayBody, name) {
	const items = []
	for (const line of arrayBody.split("\n")) {
		if (line.trim() === "") continue
		const match = /^\s*("(?:[^"\\]|\\.)*"),?\s*(\/\/.*)?$/.exec(line)
		if (match === null) throw new TicketError(`${name} : ligne inattendue dans le tableau : ${line.trim()}`)
		items.push(match[1])
	}
	return items
}

function checkLine(text) {
	if (typeof text !== "string" || text.trim() === "" || /[\r\n]/.test(text)) throw new TicketError(`réplique vide ou sur plusieurs lignes : ${JSON.stringify(text)}`)
	if (text.length > MAX_LINE_LENGTH) throw new TicketError(`réplique de plus de ${MAX_LINE_LENGTH} caractères : ${text}`)
}

/**
 * Répliques d'un tableau exporté de `Speeches.ts` (une réplique par ligne) : soit le tableau final (`lignes`, avec `avant` facultatif, le
 * tableau lu au moment de la demande : refusé s'il a changé depuis), soit des lignes à `ajouter` en fin de tableau et à `retirer` (texte
 * exact). Rend { files } vide si le tableau est déjà celui demandé.
 */
export function applySpeech(root, change) {
	const file = change.fichier
	let source = readTarget(root, file, /^src\/Toolbox\/Speeches\.ts$/, "des répliques")
	const name = change.tableau
	if (typeof name !== "string" || !/^SPEECH_[A-Z_]+$/.test(name)) throw new TicketError(`tableau attendu SPEECH_…, reçu ${name}`)
	const array = new RegExp(`(export const ${name} = \\[\\n)([\\s\\S]*?)(\\n\\];?)`).exec(source)
	if (array === null) throw new TicketError(`${file} : tableau ${name} introuvable (un tableau d'une ligne par réplique)`)
	const raw = itemsOf(array[2], name)
	const indent = /^(\s*)"/.exec(array[2].split("\n").find((line) => line.trim() !== "") ?? "  ")?.[1] ?? "  "
	const current = raw.map((literal) => ({ literal, text: JSON.parse(literal) }))
	const texts = current.map((item) => item.text)
	let wanted
	if (change.lignes !== undefined) {
		if (change.ajouter !== undefined || change.retirer !== undefined) throw new TicketError("« lignes » (tableau final) ou « ajouter » / « retirer », pas les deux")
		if (!Array.isArray(change.lignes)) throw new TicketError("« lignes » attendu : le tableau final des répliques")
		if (change.avant !== undefined && JSON.stringify(change.avant) !== JSON.stringify(texts)) {
			throw new TicketError(`${name} : le tableau a changé depuis la demande (« avant » ne correspond plus au fichier)`)
		}
		wanted = change.lignes
	} else {
		const add = change.ajouter ?? []
		const remove = change.retirer ?? []
		if (!Array.isArray(add) || !Array.isArray(remove) || add.length + remove.length === 0) {
			throw new TicketError("« lignes » (tableau final), ou « ajouter » et/ou « retirer » attendus : listes de répliques")
		}
		wanted = [...texts]
		for (const text of remove) {
			const at = wanted.indexOf(text)
			if (at < 0) throw new TicketError(`${name} : réplique à retirer absente : ${text}`)
			wanted.splice(at, 1)
		}
		for (const text of add) {
			if (wanted.includes(text)) throw new TicketError(`${name} : réplique déjà présente : ${text}`)
			wanted.push(text)
		}
	}
	wanted.forEach(checkLine)
	if (new Set(wanted).size !== wanted.length) throw new TicketError(`${name} : réplique en double`)
	if (wanted.length === 0) throw new TicketError(`${name} : le tableau serait vide`)
	const added = wanted.filter((text) => !texts.includes(text)).length
	const removed = texts.filter((text) => !wanted.includes(text)).length
	if (JSON.stringify(wanted) === JSON.stringify(texts)) return { files: [], name, added, removed, before: texts.length, after: wanted.length }
	const literalOf = (text) => current.find((item) => item.text === text)?.literal ?? JSON.stringify(text)
	const body = wanted.map((text, i) => `${indent}${literalOf(text)}${i < wanted.length - 1 ? "," : ""}`).join("\n")
	source = bumpFileVersion(source.replace(array[0], `${array[1]}${body}${array[3]}`), file)
	writeFileSync(join(root, file), source)
	return { files: [file], name, added, removed, before: texts.length, after: wanted.length }
}

function fit(subject, fallback) {
	return subject.length <= 72 ? subject : fallback
}

/** Applique le bloc du ticket aux fichiers de `root`. Rend { files, message, summary } ; `files` vide : rien à changer. */
export function applyTicket(root, issue) {
	const change = blockOf(issue.body)
	if (change === null) throw new TicketError("aucun bloc ```kassleek")
	const ref = `#${issue.number}`
	const source = `Ticket ${ref} de Kass'leek HQ (« ${issue.title} »), appliqué par le workflow « Ticket automatique ».`
	const tests = "Tests: npm run typecheck et npm test passent (workflow « Ticket automatique », avant le commit)."
	if (change.type === "profil") {
		const result = applyProfile(root, change)
		const ai = aiOf(change.fichier)
		const short = result.changes.map((c) => `${c.key} ${c.to}`).join(", ")
		const detail = result.changes.map((c) => `${c.key} ${c.from} ${number(c.fromValue)} -> ${c.to} ${number(c.toValue)}`).join(" ; ")
		const summary = `profil de ${ai} : ${detail}`
		const message = [
			fit(`feat(profil): ${ai}, ${short} (${ref})`, `feat(profil): ${ai}, ${result.changes.length} poids changés (${ref})`),
			"",
			source,
			`Version: Profil de ${ai} : ${result.changes.map((c) => `${c.key} ${c.to} (${number(c.toValue)})`).join(", ")}.`,
			`Stratégie: poids du profil de ${change.fichier.replace(/^.*\//, "")} réglés par l'éleveur : ${detail}.`,
			tests
		].join("\n")
		return { files: result.files, message, summary }
	}
	if (change.type === "repliques") {
		const result = applySpeech(root, change)
		if (result.files.length === 0) return { files: [], message: "", summary: `répliques ${result.name} : déjà en place` }
		const counts = [result.added > 0 ? `+${result.added}` : "", result.removed > 0 ? `-${result.removed}` : ""].filter(Boolean).join(" ") || "ordre"
		const summary = `répliques ${result.name} : ${counts} (${result.before} -> ${result.after} lignes)`
		const message = [
			fit(`feat(repliques): ${result.name}, ${counts} (${ref})`, `feat(repliques): ${counts} répliques (${ref})`),
			"",
			source,
			`Version: Répliques ${result.name} : ${counts === "ordre" ? "ordre changé" : `${counts} lignes`} (${result.after} au total).`,
			"Stratégie: aucun changement de comportement (répliques seulement).",
			tests
		].join("\n")
		return { files: result.files, message, summary }
	}
	throw new TicketError(`type « ${change.type} » non automatique : seuls « profil » et « repliques » le sont`)
}
