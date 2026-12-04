// Banc de coût en opérations hors ligne (`npm run bench:ops`). Il rejoue les tours de nos poireaux dans les combats archivés (dossier
// `KASSBI_FIGHTS` quand elle est posée, comme `bench.mjs`), comme le
// banc de rejeu des décisions (`bench.mjs` : état reconstruit de `fight.json`, simulacre de l'API, vrai `turn()` du poireau), mais
// avec une copie instrumentée du build (`instrument.mjs`) et un simulacre qui facture chaque appel au jeu (`world.mjs`). Le total
// modélisé d'un tour est : opérations natives (coûts officiels) + partie entière de (0,6 × événements JavaScript) (`ops-model.mjs`).
// Un `System` lit ce compteur : les lignes `Operations:`, `[Observe] ops`, `[Book] ops` et `[Book] planning ops` du rejeu donnent les
// chiffres modélisés, que le banc compare à celles du journal du combat. Il n'écrit que dans son cache, hors de Git.
//
//   npm run bench:ops -- --fights 55085491           tours de ces combats, avec le build du commit qui les a joués
//   npm run bench:ops -- --played 7ed890c            tous les combats joués par ce commit
//   npm run bench:ops -- --build <commit|dossier>    modélise avec ce build (fiche de performance : lancer avant puis après)
//   npm run bench:ops -- --turn 55085491:1           détail d'un tour : familles, phases, modèle et journal
//   options : --turns (une ligne par tour), --cache <dossier> (défaut `node_modules/.cache/kassbi/bench`)
//
// CHIFFRES MODÉLISÉS, PAS MESURÉS. Seul le journal d'un combat mesure. Le modèle sous-estime d'environ 10 % ; l'écart est stable
// d'un tour à l'autre, un avant / après sur les mêmes tours reste donc lisible. Écart mesuré le 30 novembre 2026 (modèle / journal,
// commande entre parenthèses ; refaire la mesure après un changement du modèle ou du simulacre) :
// - 590 tours validés de 74 combats de 7ed890c (`--played 7ed890c`), médiane (1er et 9e déciles) : tour 0,906 (0,882 à 0,936),
//   planification 0,889 (0,876 à 0,907), prepare 0,949 (0,942 à 0,963), niveau 1 cand 0,868 (0,850 à 0,893) ;
// - tour 1 du combat 55085491 (build c7da0ca, tour de référence de l'étude, `--turn 55085491:1`) : prepare 43 275 contre 44 843
//   (−3,5 %), niveau 1 cand 43 157 contre 52 552 (−17,9 %), support 564 contre 640 (−11,9 %). L'étude annonçait −1 à −3 % sans
//   dire quel build elle avait instrumenté ; sa sonde (`refactoring/sondes/accesseurs-ops/`), lancée sur le build c7da0ca, redonne
//   les chiffres de ce banc (prepare 43 275, cand 43 158).
//
// LIMITES DU MODÈLE
// - Le compteur du JavaScript est un modèle du marquage de GraalJS (`instrument.mjs`), pas sa copie : il compte trop peu
//   d'événements (cause de l'écart supposée, non localisée).
// - Un coût officiel de −1 (coût variable : `getMessages`, `getPathLength`…) est compté 0 ; une fonction absente de la table aussi
//   (le détail d'un tour la nomme).
// - `console.log` est facturé comme `Debug.log` (supposé).
// - Le simulacre ne reproduit pas tout (limites en tête de `bench.mjs`) : un tour non validé (décision différente du journal) n'entre
//   pas dans l'écart, ni un tour en équipe (messages absents : le chef ne refait pas les plans de ses alliés). L'horizon de chaque recherche (3e tour simulé ouvert ou non) est imposé par le journal ; une coupure par les
//   opérations suit le compteur modélisé.
// - Un tour de bulbe garde les opérations hôte de son invocateur (moteur) ; il est rejoué, pas rapporté.
// - Le premier tour paie le chargement des modules, comme dans le jeu (supposé).
import { createHash } from "node:crypto"
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { judge } from "./analysis.mjs"
import { buildOf, FIGHTS, median, pool, readFight, replay, ROOT } from "./bench.mjs"
import { instrumentBuild } from "./instrument.mjs"
import { loadRawTables } from "./items.mjs"
import { FAMILIES, loadCosts } from "./ops-model.mjs"

const OPTIONS = ["fights", "played", "build", "turn", "turns", "cache"]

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

/** Copie instrumentée d'un build : gardée dans le cache pour un commit, refaite à chaque exécution pour un dossier. */
function instrumentedOf(build, cache) {
	if (build.unplayable !== undefined) return build
	const fixed = build.dist.startsWith(join(cache, "builds"))
	const dir = join(cache, "instrumented", createHash("sha1").update(build.dist).digest("hex").slice(0, 16))
	if (!fixed || !existsSync(join(dir, "ok"))) {
		rmSync(dir, { recursive: true, force: true })
		instrumentBuild(build.dist, join(dir, "dist"))
		if (fixed) writeFileSync(join(dir, "ok"), "")
	}
	return { label: build.label, dist: join(dir, "dist") }
}

// ---- Lignes d'opérations du journal (du combat ou du rejeu) ----
const numberAfter = (lines, pattern) => {
	for (const line of lines) { const found = pattern.exec(line); if (found !== null) return Number(found[1]) }
	return null
}
/** Phases d'un tour lues dans ses lignes : la première recherche est celle du poireau (les suivantes : plans d'alliés du chef). */
export function phasesOf(lines) {
	const phases = new Map()
	const put = (name, value) => { if (value !== null && value !== undefined && !Number.isNaN(value)) phases.set(name, value) }
	const turn = numberAfter(lines, /^Operations: (\d+)\//)
	const planning = numberAfter(lines, /^\[Book\] planning ops: (\d+)/)
	put("tour", turn)
	put("planification", planning)
	if (turn !== null && planning !== null) put("reste du tour", turn - planning)
	const observe = /^\[Observe\] ops: memory (\d+), reachable (\d+), threat (\d+)/.exec(lines.find((line) => line.startsWith("[Observe] ops")) ?? "")
	if (observe !== null) { put("observation : mémoire", Number(observe[1])); put("observation : zone", Number(observe[2])); put("observation : danger", Number(observe[3])) }
	const book = lines.find((line) => line.startsWith("[Book] ops:")) ?? ""
	put("prepare", numberAfter([book], /prepare (\d+)/))
	for (const level of book.matchAll(/(\d):(\d+)n\/(\d+)!? \(([^)]*)\)/g)) {
		put(`niveau ${level[1]}`, Number(level[3]))
		for (const part of level[4].matchAll(/(cand|retreat|support|summon|rest) (\d+)/g)) put(`niveau ${level[1]} : ${part[1]}`, Number(part[2]))
	}
	return phases
}

const thousands = (value) => value === null || value === undefined ? "-" : Math.round(value).toLocaleString("fr-FR")
const share = (part, whole) => whole > 0 ? `${(100 * part / whole).toFixed(1)} %` : "-"
const gap = (model, real) => real > 0 ? `${model >= real ? "+" : "−"}${(100 * Math.abs(model - real) / real).toFixed(1)} %` : "-"
const quantile = (values, q) => values.length === 0 ? NaN : [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(q * values.length))]

/** Détail d'un tour : familles du tour et de l'observation, puis chaque phase, modélisée et (même build) mesurée au journal. */
function showTurn(row) {
	const { end, observation, unknown } = row.ops
	console.log(`\nCombat ${row.fight}, tour ${row.round}, ${row.leek} (build ${row.build}${row.same ? ", celui qui a joué" : ""}) : ${row.cause ?? "tour validé"}`)
	console.log(`  total modélisé ${thousands(end.total)} : natif ${thousands(end.native)} (${share(end.native, end.total)}), ` +
		`JavaScript ${thousands(end.js)} événements × 0,6 = ${thousands(Math.floor(0.6 * end.js))}`)
	for (const [label, snap] of [["tour", end], ["observation (jusqu'à [Threat])", observation]]) {
		if (snap === null) continue
		console.log(`  natif par famille, ${label} (total ${thousands(snap.total)}) : ` +
			FAMILIES.map((family) => `${family} ${thousands(snap.families[family])} (${share(snap.families[family], end.total)})`).join(", "))
	}
	if (unknown.length > 0) console.log(`  fonctions sans coût dans la table (comptées 0) : ${unknown.join(", ")}`)
	console.log(`  phase${" ".repeat(24)}modèle${row.same ? "       journal   écart" : ""}`)
	for (const [name, value] of row.model) {
		const real = row.journal.get(name)
		console.log(`  ${name.padEnd(28)} ${thousands(value).padStart(10)}${row.same && real !== undefined ? `  ${thousands(real).padStart(10)}  ${gap(value, real).padStart(7)}` : ""}`)
	}
}

async function main() {
	const args = options(process.argv.slice(2))
	const cache = resolve(args.cache ?? join(ROOT, "node_modules", ".cache", "kassbi", "bench"))
	await loadRawTables(cache)
	await loadCosts(cache)
	const items = join(cache, "items.json")
	const costs = join(cache, "functions.json")
	const [shownFight, shownRound] = args.turn === undefined ? [] : String(args.turn).split(":")
	const wanted = shownFight !== undefined ? [shownFight]
		: args.fights?.split(",") ?? readdirSync(FIGHTS).filter((name) => /^\d+$/.test(name)).sort()
	const builds = new Map()
	const build = (ref) => { if (!builds.has(ref)) builds.set(ref, instrumentedOf(buildOf(ref, cache), cache)); return builds.get(ref) }
	const chosen = args.build === undefined ? null : build(args.build)
	if (chosen?.unplayable !== undefined) throw new Error(`${chosen.label} : ${chosen.unplayable}`)

	const fights = []
	let skipped = 0
	for (const id of wanted) {
		const fight = readFight(id)
		if (args.played !== undefined && fight.version !== args.played) continue
		if (fight.version === null) { skipped++; continue }
		const played = build(fight.version)
		if (played.unplayable !== undefined && chosen === null) { skipped++; continue }
		fights.push({ ...fight, played, modeled: chosen ?? played })
	}
	const units = fights.flatMap((fight) => fight.leeks.map((leek) => ({ fight, leek })))
	const runs = await pool(units.map(({ fight, leek }) => () => replay(fight.modeled, fight, leek, items, undefined, costs)))
	const rows = []
	units.forEach(({ fight, leek }, index) => {
		const run = runs[index]
		let afterExcluded = false
		for (const real of fight.turns.filter((turn) => turn.entity === leek.id)) {
			const mine = run.turns?.find((turn) => turn.start === real.start)
			const judged = run.unplayable !== undefined ? `non rejouable : ${run.unplayable}` : judge(real, mine, afterExcluded)
			if (judged !== null) afterExcluded = true
			// À plusieurs, le chef calcule les plans de ses alliés d'après leurs messages, absents de `fight.json` : coût non reproduit.
			const cause = judged ?? (real.team ? "combat d'équipe : messages et plans d'alliés absents du rejeu" : null)
			if (mine?.ops === undefined) continue
			rows.push({ fight: fight.id, round: real.round, leek: leek.name, build: fight.modeled.label, same: fight.modeled.dist === fight.played.dist,
				cause, ops: mine.ops, model: phasesOf(mine.lines), journal: phasesOf(real.lines) })
		}
	})
	if (shownFight !== undefined) {
		const shown = rows.filter((row) => row.round === Number(shownRound))
		if (shown.length === 0) console.log(`Combat ${shownFight}, tour ${shownRound} : aucun tour de nos poireaux rejoué`)
		for (const row of shown) showTurn(row)
		return
	}
	const valid = rows.filter((row) => row.cause === null)
	console.log(`Banc de coût : ${fights.length} combats sur ${wanted.length}${skipped > 0 ? ` (${skipped} sans build rejouable)` : ""}, ` +
		`${rows.length} tours rejoués, ${valid.length} validés (décision du journal redonnée)`)
	if (args.turns === true) {
		for (const row of rows) {
			const model = row.model.get("tour"), real = row.journal.get("tour")
			console.log(`  ${row.fight}:${row.round} ${row.leek} : modèle ${thousands(model)}` +
				`${row.same && real !== undefined ? `, journal ${thousands(real)} (${gap(model, real)})` : ""}, natif ${share(row.ops.end.native, row.ops.end.total)}` +
				`${row.cause === null ? "" : ` — non validé : ${row.cause}`}`)
		}
	}
	if (valid.length === 0) return
	const totals = valid.map((row) => row.ops.end)
	console.log(`Part native du tour (médiane) : ${share(median(totals.map((end) => end.native / end.total)), 1)} ; par famille : ` +
		FAMILIES.map((family) => `${family} ${share(median(totals.map((end) => end.families[family] / end.total)), 1)}`).join(", "))
	const names = [...new Set(valid.flatMap((row) => [...row.model.keys()]))]
	const same = valid.filter((row) => row.same)
	console.log(same.length === 0 ? "Modélisé par phase (médiane, tours validés) :"
		: `Écart du modèle sur les ${same.length} tours validés joués par ce build : rapport modèle / journal (médiane, 1er et 9e déciles, sommes)`)
	for (const name of names) {
		const pairs = same.map((row) => [row.model.get(name), row.journal.get(name)]).filter(([model, real]) => model !== undefined && real > 0)
		const values = valid.map((row) => row.model.get(name)).filter((value) => value !== undefined)
		if (same.length === 0) { console.log(`  ${name.padEnd(28)} ${thousands(median(values)).padStart(10)}  (${values.length} tours)`); continue }
		if (pairs.length === 0) continue
		const ratios = pairs.map(([model, real]) => model / real)
		const sum = (index) => pairs.reduce((total, pair) => total + pair[index], 0)
		console.log(`  ${name.padEnd(28)} ${median(ratios).toFixed(3)} (${quantile(ratios, 0.1).toFixed(3)} à ${quantile(ratios, 0.9).toFixed(3)}), ` +
			`${thousands(sum(0))} / ${thousands(sum(1))} = ${(sum(0) / sum(1)).toFixed(3)}  (${pairs.length} tours)`)
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(`bench:ops : ${error.message}`); process.exitCode = 1 })
