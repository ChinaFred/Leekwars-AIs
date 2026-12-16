// Banc de rejeu hors ligne des décisions (`npm run bench`). Pour chaque combat de la copie locale de HQ (`KASSBI_FIGHTS` quand elle
// est posée, sinon `data/hq-fights/<id>/`, non suivi par Git ; remplie par `npm run fights:copy`), il
// reconstruit l'état de chaque début de tour de nos poireaux à partir de `fight.json` (`replay-state.mjs`), pose dessus un simulacre
// de l'API du jeu (`world.mjs`) et rejoue le tour avec le code compilé d'un commit (`run-fight.mjs` : le vrai `turn()` du poireau).
// Il vérifie ensuite le rejeu contre le journal du combat (auto-validation, `analysis.mjs`), puis compare deux versions du code sur
// les états validés. Il affiche ses résultats ; il n'écrit que dans son cache, hors de Git.
//
//   npm run bench                                   auto-validation de tous les combats dont le journal nomme la version
//   npm run bench -- --played 7ed890c               seulement les combats joués par ce commit
//   npm run bench -- --from <A> --to <B>            compare A et B sur les états validés (commit, ou dossier compilé comme `dist`)
//   npm run bench -- --fights 55098058,55093570     seulement ces combats
//   npm run bench -- --turn 55098058:4              journal du combat puis journal du rejeu de ce tour
//   options : --excluded (liste chaque tour exclu), --cache <dossier> (défaut `node_modules/.cache/kassbi/bench`)
//
// Auto-validation : un tour est validé si le rejeu, avec le build du commit qui a joué le combat (ligne `Version : <commit>` du
// journal), redonne les lignes `[Reachable]`, `[Threat]`, `[Book] profile` (profil, profondeur, unités de travail), `[Book] chosen`,
// l'issue de la recherche et la ligne `[History]` du journal. Sinon il est exclu des comparaisons et compté avec sa cause.
//
// LIMITES DU BANC
// Ce que `fight.json` ne donne pas :
// - les opérations. Hors du jeu `System` n'existe pas : aucune recherche n'est coupée. Le banc impose seulement, recherche par
//   recherche, ce que le journal dit du 3e tour simulé (ouvert ou non) : les comparaisons se font à horizon égal. Un tour dont la
//   recherche a été coupée en cours de niveau, ou ouverte avec moins de nœuds, n'est pas reproduit. Le banc ne dit rien du coût
//   d'une variante. Un build sans `BookBudget.deepenOk` (depuis la fiche 107) ouvre toujours le 3e tour simulé hors jeu.
// - les messages d'équipe (`Network`). À deux contre deux, chaque poireau est rejoué seul, sans message : un tour où le suiveur a
//   exécuté le plan reçu du chef n'est pas reproduit, et le chef, qui lit par message le profil de ses alliés, ne redonne pas
//   toujours les mêmes unités de travail.
// - la table des armes et des puces du jour du combat : le banc lit celle d'aujourd'hui (`items.mjs`).
// - la position d'une entité attirée, poussée ou repoussée (grappin, gant de boxe, lance solaire), l'état d'une entité ressuscitée :
//   les tours qui suivent ne sont pas reproduits.
// - l'IA jouée par chaque poireau : déduite de son nom (`analysis.mjs`, `entriesOf`).
// - le journal entier d'un long combat : le jeu le tronque, les tours sans journal ne peuvent pas être validés.
// Ce que le banc ne voit pas :
// - si une décision différente est MEILLEURE. Il dit où le tour 1 change, pas qui gagne : un changement de largeur ou de profondeur
//   passe encore par des combats réels.
// - la suite d'une décision différente. Chaque tour repart de l'état réel du combat ; après un tour où une version décide autrement
//   que le combat, sa mémoire (dégâts infligés, PV de fin de tour, stagnation, duel, livre gardé) n'est plus celle qu'elle aurait
//   eue, et le reste de ce tour est joué à blanc (un boost lancé ne donne rien). La part des tours changés est donc donnée aussi
//   sur les seuls tours « à mémoire fidèle » (aucun des deux rejeux n'avait encore quitté le combat réel).
// - les tours de nos bulbes : rejoués (ils partagent la mémoire de leur invocateur), ni validés ni comparés.
// - un commit absent du dépôt, qui ne compile plus ou sans IA dans `Main/` : compté « version non rejouable ».
// Le banc ne lance ni `npm run build` ni `npm test` : ils effacent `dist/`.
import { execFileSync, spawn } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { availableParallelism } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { compareRuns, depthsOf, entriesOf, journalTurns, judge, versionOf } from "./analysis.mjs"
import { loadRawTables } from "./items.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = join(HERE, "..", "..")
/** Dossier des combats : `KASSBI_FIGHTS` quand elle est posée, sinon la copie de HQ `data/hq-fights` (`npm run fights:copy`). */
export const FIGHTS = process.env.KASSBI_FIGHTS?.trim() ? resolve(process.env.KASSBI_FIGHTS.trim()) : join(ROOT, "data", "hq-fights")

/** Identifiants des combats de `FIGHTS`, triés ; erreur explicite quand le dossier est absent ou vide. */
export function fightIds() {
	const ids = existsSync(FIGHTS) ? readdirSync(FIGHTS).filter((name) => /^\d+$/.test(name)).sort() : []
	if (ids.length === 0) throw new Error(`aucun combat dans ${FIGHTS} : lancer \`npm run fights:copy\` (copie des combats de HQ)`)
	return ids
}
/** Rejeux menés de front. */
const JOBS = Math.min(8, availableParallelism())

const OPTIONS = ["from", "to", "played", "fights", "turn", "excluded", "cache"]

/** Options `--nom valeur` ; une option sans valeur vaut vrai. */
function options(argv) {
	const found = {}
	for (let i = 0; i < argv.length; i++) {
		if (!argv[i].startsWith("--") || !OPTIONS.includes(argv[i].slice(2))) {
			throw new Error(`option inconnue : ${argv[i]} (options : ${OPTIONS.map((name) => `--${name}`).join(", ")})`)
		}
		found[argv[i].slice(2)] = argv[i + 1] === undefined || argv[i + 1].startsWith("--") ? true : argv[++i]
	}
	return found
}

const git = (args, extra = {}) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], ...extra })

/**
 * Code compilé d'une version : un dossier déjà compilé (`dist`), ou un commit bâti dans le cache. Les sources du commit sont lues
 * dans la base Git par un index à part (ni l'index ni le répertoire de travail du dépôt ne changent), puis compilées par `tsc`.
 */
export function buildOf(ref, cache) {
	if (existsSync(join(resolve(ref), "Main"))) return { label: ref, dist: resolve(ref) }
	let sha
	try { sha = git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).trim() }
	catch { return { label: ref, unplayable: "commit introuvable dans le dépôt" } }
	const label = sha.slice(0, 7)
	const dir = join(cache, "builds", sha)
	if (existsSync(join(dir, "failed"))) return { label, unplayable: readFileSync(join(dir, "failed"), "utf8") }
	if (!existsSync(join(dir, "ok"))) {
		rmSync(dir, { recursive: true, force: true })
		mkdirSync(dir, { recursive: true })
		const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") }
		git(["read-tree", sha], { env })
		const files = git(["ls-files", "-z", "--", "src", "types", "tsconfig.json"], { env })
		git(["checkout-index", "-z", "--stdin", `--prefix=${join(dir, "tree")}/`], { env, input: files })
		rmSync(join(dir, "index"), { force: true })
		// Les fichiers compilés sont des modules ES, où que soit le cache.
		writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }))
		try {
			execFileSync(process.execPath, [join(ROOT, "node_modules", "typescript", "bin", "tsc"), "-p", join(dir, "tree", "tsconfig.json"),
				"--noEmit", "false", "--outDir", join(dir, "dist")], { stdio: "pipe" })
		} catch {
			writeFileSync(join(dir, "failed"), "compilation en échec")
			return { label, unplayable: "compilation en échec" }
		}
		rmSync(join(dir, "tree"), { recursive: true, force: true })
		writeFileSync(join(dir, "ok"), "")
	}
	return { label, dist: join(dir, "dist") }
}

/** Combat archivé (`<root>/<id>`) : ses fichiers, nos poireaux, le commit qui l'a joué et les tours de nos entités lus dans le journal. */
export function readFight(id, root = FIGHTS) {
	const dir = join(root, String(id))
	const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"))
	const meta = read("meta.json")
	const fight = read("fight.json")
	const logs = existsSync(join(dir, "logs.json")) ? read("logs.json") : {}
	const journal = logs[meta.farmer_id] ?? Object.values(logs)[0] ?? {}
	const leeks = fight.data.leeks.filter((leek) => leek.farmer === meta.farmer_id && leek.summon !== true)
	const owners = new Map(fight.data.leeks.map((leek) => [leek.id, leek.owner ?? leek.id]))
	return { id, file: join(dir, "fight.json"), leeks, version: versionOf(journal), turns: journalTurns(fight, journal, meta.farmer_id), owners }
}

/**
 * Rejoue un poireau d'un combat avec un build, dans un processus neuf. `full` : indice d'un tour dont tout le journal est demandé ;
 * `costs` : chemin de la table des coûts (banc de coût, `ops.mjs` ; le build est alors une copie instrumentée) ; `extra` : champs de plus du
 * travail (`run-fight.mjs`, ex. `uncapped`).
 */
export function replay(build, fight, leek, items, full, costs, extra = {}) {
	// Horizon de chaque recherche (3e tour simulé ouvert ou non), pour les tours du poireau et de ses bulbes.
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id)
		.map((turn) => [turn.start, depthsOf(turn.lines)]))
	const job = { dist: build.dist, fight: fight.file, items, entries: entriesOf(leek.name), leek: leek.id, depths, full, costs, ...extra }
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

/** Exécute `tasks` (fonctions asynchrones) à `JOBS` de front ; résultats dans l'ordre des tâches. */
export async function pool(tasks) {
	const results = new Array(tasks.length)
	let next = 0
	await Promise.all(Array.from({ length: Math.min(JOBS, tasks.length) }, async () => {
		while (next < tasks.length) { const index = next++; results[index] = await tasks[index]() }
	}))
	return results
}

const percent = (part, whole) => whole === 0 ? "-" : `${(100 * part / whole).toFixed(1)} %`
export const median = (values) => values.length === 0 ? NaN : [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
function tally(counts, key) { counts.set(key, (counts.get(key) ?? 0) + 1) }
function printCounts(counts) {
	for (const [key, count] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${String(count).padStart(6)}  ${key}`)
}

/** Détail d'un tour : le journal du combat, puis celui du rejeu avec `build` (défaut : le commit qui a joué le combat). */
async function showTurn(fights, round, build, items) {
	for (const fight of fights) {
		for (const leek of fight.leeks) {
			const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === round)
			if (real === undefined) continue
			const run = await replay(build ?? fight.played, fight, leek, items, real.start)
			const mine = run.turns?.find((turn) => turn.start === real.start)
			console.log(`Combat ${fight.id}, tour ${round}, ${leek.name} — journal du combat (version ${fight.version})`)
			for (const line of real.lines) console.log(`  ${line}`)
			console.log(`Rejeu avec ${(build ?? fight.played).label}${run.unplayable === undefined ? "" : ` : ${run.unplayable}`}`)
			for (const line of mine?.lines ?? []) console.log(`  ${line}`)
			if (mine === undefined) continue
			console.log(`Auto-validation : ${judge(real, mine) ?? "tour validé"}`)
			if (mine.diverged !== null) console.log(`Actions différentes du combat à partir de « ${mine.diverged} »`)
		}
	}
}

/**
 * Auto-validation : chaque poireau (`units`) rejoué par le build du commit qui a joué son combat. Pose `unit.valid` (indices des tours
 * validés) et renvoie les rejeux, le nombre de tours et les tours exclus avec leur cause.
 */
async function validate(units, items) {
	const runs = await pool(units.map((unit) => () => replay(unit.fight.played, unit.fight, unit.leek, items)))
	const excluded = []
	let replayed = 0
	units.forEach((unit, index) => {
		unit.valid = []
		let afterExcluded = false
		for (const real of unit.fight.turns.filter((turn) => turn.entity === unit.leek.id)) {
			replayed++
			const cause = runs[index].unplayable !== undefined ? `version ${unit.fight.version} non rejouable : ${runs[index].unplayable}`
				: judge(real, runs[index].turns.find((turn) => turn.start === real.start), afterExcluded)
			if (cause === null) { unit.valid.push(real.start); continue }
			afterExcluded = true
			excluded.push({ cause, turn: `${unit.fight.id}:${real.round} ${unit.leek.name}` })
		}
	})
	return { runs, replayed, excluded }
}

/** Comparaison de deux builds sur les états validés : part des tours où le tour 1 change, écart de total, unités de travail, liste. */
async function compare(units, runs, sides, items) {
	const compared = units.map((unit, index) => ({ unit, origin: runs[index] })).filter(({ unit }) => unit.valid.length > 0)
	const runWith = (side) => pool(compared.map(({ unit, origin }) => async () =>
		side.dist === unit.fight.played.dist ? origin : replay(side, unit.fight, unit.leek, items)))
	const before = await runWith(sides[0])
	const after = await runWith(sides[1])
	const rows = []
	compared.forEach(({ unit }, index) => {
		if (before[index].unplayable !== undefined || after[index].unplayable !== undefined) return
		for (const row of compareRuns(unit.valid, before[index], after[index])) rows.push({ ...row, fight: unit.fight.id, leek: unit.leek.name })
	})
	const isChanged = (row) => row.keyChanged || row.actionsChanged
	const changed = rows.filter(isChanged)
	const faithful = rows.filter((row) => row.faithful)
	const gaps = rows.filter((row) => row.before.total !== null && row.after.total !== null && row.before.depth === row.after.depth)
		.map((row) => row.after.total - row.before.total)
	const works = rows.filter((row) => row.before.work !== null && row.after.work !== null)
	const count = (test) => rows.filter(test).length
	console.log(`\nComparaison ${sides[0].label} → ${sides[1].label} sur ${rows.length} états validés`)
	console.log(`  tour 1 changé : ${changed.length} (${percent(changed.length, rows.length)}) ; ` +
		`clé du plan : ${count((row) => row.keyChanged)}, actions : ${count((row) => row.actionsChanged)}`)
	console.log(`  sur les ${faithful.length} tours à mémoire fidèle : ${faithful.filter(isChanged).length} changés ` +
		`(${percent(faithful.filter(isChanged).length, faithful.length)})`)
	console.log(`  total du meilleur enchaînement, à horizon égal (${gaps.length} tours) : écart moyen ` +
		`${gaps.length === 0 ? "-" : (gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toFixed(2)}, ` +
		`${gaps.filter((gap) => Math.abs(gap) > 0.05).length} tours avec un écart`)
	console.log(`  unités de travail (médiane par tour) : ${median(works.map((row) => row.before.work))} → ${median(works.map((row) => row.after.work))}`)
	if (changed.length > 0) console.log("  tours changés (combat:tour poireau : avant → après) :")
	for (const row of changed) {
		const what = row.keyChanged ? `${row.before.key} → ${row.after.key}` : `${row.before.key} ; actions ${row.before.actions} → ${row.after.actions}`
		console.log(`    ${row.fight}:${row.round} ${row.leek}${row.faithful ? "" : " (après divergence)"} : ${what}`)
	}
}

async function main() {
	const args = options(process.argv.slice(2))
	if (("from" in args) !== ("to" in args)) throw new Error("--from et --to vont ensemble")
	const cache = resolve(args.cache ?? join(ROOT, "node_modules", ".cache", "kassbi", "bench"))
	const [shownFight, shownRound] = args.turn === undefined ? [] : String(args.turn).split(":")
	const wanted = shownFight !== undefined ? [shownFight]
		: args.fights?.split(",") ?? fightIds()
	await loadRawTables(cache)
	const items = join(cache, "items.json")
	const builds = new Map()
	const build = (ref) => { if (!builds.has(ref)) builds.set(ref, buildOf(ref, cache)); return builds.get(ref) }

	// Combats retenus, chacun avec le build du commit qui l'a joué.
	const skipped = new Map()
	const fights = []
	for (const id of wanted) {
		const fight = readFight(id)
		if (args.played !== undefined && fight.version !== args.played) continue
		if (fight.version === null) { tally(skipped, "journal sans ligne « Version : <commit> »"); continue }
		const played = build(fight.version)
		if (played.unplayable !== undefined) { tally(skipped, `version ${fight.version} non rejouable : ${played.unplayable}`); continue }
		fights.push({ ...fight, played })
	}
	if (skipped.size > 0) { console.log("Combats écartés :"); printCounts(skipped) }
	if (shownFight !== undefined) return showTurn(fights, Number(shownRound), args.from === undefined ? undefined : build(args.from), items)

	const units = fights.flatMap((fight) => fight.leeks.map((leek) => ({ fight, leek })))
	const { runs, replayed, excluded } = await validate(units, items)
	const valid = replayed - excluded.length
	console.log(`Banc de rejeu : ${fights.length} combats rejoués sur ${wanted.length}` +
		`${args.played === undefined ? "" : ` (version jouée ${args.played})`}, ${units.length} poireaux`)
	console.log(`Auto-validation : ${replayed} tours rejoués avec le build du commit qui les a joués, ${valid} validés (${percent(valid, replayed)})`)
	if (excluded.length > 0) {
		const causes = new Map()
		for (const { cause } of excluded) tally(causes, cause)
		console.log("Tours exclus (non reproduits), par cause :")
		printCounts(causes)
	}
	if (args.excluded === true) for (const { turn, cause } of excluded) console.log(`    ${turn} : ${cause}`)
	if (args.from === undefined) return
	const sides = [build(args.from), build(args.to)]
	for (const side of sides) if (side.unplayable !== undefined) throw new Error(`${side.label} : ${side.unplayable}`)
	await compare(units, runs, sides, items)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(`bench : ${error.message}`); process.exitCode = 1 })
