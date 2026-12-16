// Banc d'équivalence et de coût (`npm run bench:exact`) : une optimisation « exacte » doit rendre les mêmes décisions pour moins
// d'opérations. Pour chaque combat de la copie HQ (défaut : les combats d'équipe, au moins 4 poireaux de chaque côté), chaque poireau à
// nous est rejoué avec les builds A et B, instrumentés comme au banc de coût (`ops.mjs`), mais SANS PLAFOND d'opérations (`uncapped`) :
// aucune recherche n'est coupée, A et B font le même travail, et toute différence de journal vient du code, pas du budget. Le banc
// compare tour par tour les lignes gardées (`[Reachable]`, `[Threat]`, `[Book] profile`, `[Book] beam`, `[Book] chosen`, `[History]`, sans
// les nombres d'opérations ni les unités de travail) et les actions appelées, puis somme le coût modélisé par phase. Les tours d'équipe sont rejoués sans messages
// (limite du banc) : la comparaison reste valable, A et B voient le même monde. Il n'écrit que dans son cache, hors de Git.
//
//   npm run bench:exact -- --from Master --to dist                 décisions identiques ? coût par phase de A et de B
//   npm run bench:exact -- --from Master --to dist --functions     en plus : coût propre des 25 fonctions les plus chères de chaque build
//   options : --fights <ids> (ces combats), --all (tous les combats de la copie), --top <n> (fonctions listées), --cache <dossier>
//
// CHIFFRES MODÉLISÉS (voir `ops.mjs`) et sans plafond : une recherche y va toujours au 3e tour simulé, plus loin qu'en combat. Le gain
// relatif d'une phase reste lisible ; en combat, les opérations gagnées sont réinvesties en profondeur par la garde du faisceau.
import { createHash } from "node:crypto"
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { buildOf, fightIds, pool, readFight, replay, ROOT } from "./bench.mjs"
import { instrumentBuild } from "./instrument.mjs"
import { loadRawTables } from "./items.mjs"
import { loadCosts } from "./ops-model.mjs"
import { phasesOf } from "./ops.mjs"

const OPTIONS = ["from", "to", "fights", "all", "functions", "top", "cache"]
/** Lignes de journal qui portent un nombre d'opérations : hors de la comparaison. */
const OPS_LINES = ["[Book] planning ops", "SEARCH CUT", "[Observe] ops", "[Book] ops", "Operations:"]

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

/** Copie instrumentée (par fonction si `byFunction`) d'un build : gardée en cache pour un commit, refaite pour un dossier. */
function instrumented(build, cache, byFunction) {
	if (build.unplayable !== undefined) throw new Error(`${build.label} : ${build.unplayable}`)
	const fixed = build.dist.startsWith(join(cache, "builds"))
	const dir = join(cache, "instrumented", createHash("sha1").update(`${build.dist}${byFunction ? "#functions" : ""}`).digest("hex").slice(0, 16))
	if (!fixed || !existsSync(join(dir, "ok"))) {
		rmSync(dir, { recursive: true, force: true })
		instrumentBuild(build.dist, join(dir, "dist"), { byFunction })
		if (fixed) writeFileSync(join(dir, "ok"), "")
	}
	return { label: build.label, dist: join(dir, "dist") }
}

/** Combat d'équipe : au moins 4 entités non invoquées de chaque côté. */
function isTeamFight(file) {
	const fight = JSON.parse(readFileSync(file, "utf8"))
	const sides = [0, 0]
	for (const leek of fight.data.leeks) if (leek.summon !== true && (leek.team === 1 || leek.team === 2)) sides[leek.team - 1]++
	return sides[0] >= 4 && sides[1] >= 4
}

/**
 * Lignes de décision d'un tour, sans les nombres d'opérations ni les unités de travail de `[Book] profile` (une optimisation en fait moins, sans
 * rien décider : en combat aucune limite d'unités ne joue), puis les actions appelées.
 */
const decisionLines = (turn) => [
	...turn.lines.filter((line) => !OPS_LINES.some((prefix) => line.startsWith(prefix))).map((line) => line.replace(/\d+ work units?/g, "N work units")),
	...turn.calls.map((call) => `call ${call}`)
]
const thousands = (value) => Math.round(value).toLocaleString("fr-FR")

async function main() {
	const args = options(process.argv.slice(2))
	if (args.from === undefined || args.to === undefined) throw new Error("--from <A> et --to <B> sont requis")
	const cache = resolve(args.cache ?? join(ROOT, "node_modules", ".cache", "kassbi", "bench"))
	const byFunction = args.functions === true
	await loadRawTables(cache)
	await loadCosts(cache)
	const items = join(cache, "items.json")
	const costs = join(cache, "functions.json")
	const builds = [args.from, args.to].map((ref) => instrumented(buildOf(ref, cache), cache, byFunction))
	const ids = args.fights?.split(",") ?? fightIds()
	const fights = ids.map((id) => readFight(id)).filter((fight) => args.fights !== undefined || args.all === true || isTeamFight(fight.file))
	const units = fights.flatMap((fight) => fight.leeks.map((leek) => ({ fight, leek })))
	const extra = { uncapped: true, ...(byFunction ? { byFunction: true } : {}) }
	const runs = await pool(units.flatMap(({ fight, leek }) => builds.map((build) => () => replay(build, fight, leek, items, undefined, costs, extra))))
	let compared = 0
	const changed = []
	const sums = [new Map(), new Map()]
	const functions = [new Map(), new Map()]
	const broken = []
	units.forEach(({ fight, leek }, index) => {
		const pair = [runs[2 * index], runs[2 * index + 1]]
		pair.forEach((run, side) => {
			if (run.unplayable !== undefined) broken.push(`${fight.id} ${leek.name} (${builds[side].label}) : ${run.unplayable}`)
			for (const [name, events] of Object.entries(run.functions ?? {})) functions[side].set(name, (functions[side].get(name) ?? 0) + events)
		})
		if (pair.some((run) => run.unplayable !== undefined)) return
		const [a, b] = pair
		for (const turnA of a.turns) {
			const turnB = b.turns.find((turn) => turn.start === turnA.start)
			if (turnB === undefined) { changed.push(`${fight.id}:${turnA.round} ${leek.name} : tour absent de B`); continue }
			// Chaque côté somme les mêmes tours : ceux que les deux rejeux ont joués.
			compared++
			for (const [side, turn] of [[0, turnA], [1, turnB]]) {
				for (const [name, value] of phasesOf(turn.lines)) sums[side].set(name, (sums[side].get(name) ?? 0) + value)
			}
			const linesA = decisionLines(turnA), linesB = decisionLines(turnB)
			const at = linesA.findIndex((line, i) => line !== linesB[i])
			if (at >= 0 || linesA.length !== linesB.length) {
				const index = at >= 0 ? at : Math.min(linesA.length, linesB.length)
				changed.push(`${fight.id}:${turnA.round} ${leek.name} : A « ${(linesA[index] ?? "(fin)").slice(0, 160)} » / B « ${(linesB[index] ?? "(fin)").slice(0, 160)} »`)
			}
		}
	})
	console.log(`Banc d'équivalence : ${fights.length} combats, ${units.length} poireaux, ${compared} tours comparés sans plafond, A = ${builds[0].label}, B = ${builds[1].label}`)
	for (const line of broken) console.log(`  non rejoué : ${line}`)
	console.log(changed.length === 0 ? "Décisions : identiques sur tous les tours comparés." : `Décisions : ${changed.length} tours différents sur ${compared} (premiers ci-dessous)`)
	for (const line of changed.slice(0, 15)) console.log(`  ${line}`)
	console.log(`Coût modélisé, somme des tours comparés${" ".repeat(2)}A${" ".repeat(13)}B       B / A`)
	for (const name of new Set([...sums[0].keys(), ...sums[1].keys()])) {
		const a = sums[0].get(name) ?? 0, b = sums[1].get(name) ?? 0
		console.log(`  ${name.padEnd(28)} ${thousands(a).padStart(14)} ${thousands(b).padStart(14)}  ${a > 0 ? (b / a).toFixed(3) : "-"}`)
	}
	if (!byFunction) return
	const top = Number(args.top ?? 25)
	functions.forEach((counts, side) => {
		const total = [...counts.values()].reduce((sum, value) => sum + value, 0)
		console.log(`Coût propre par fonction, build ${builds[side].label} (événements JavaScript de tout le rejeu, ${thousands(total)}) :`)
		for (const [name, events] of [...counts].sort((x, y) => y[1] - x[1]).slice(0, top)) {
			console.log(`  ${(100 * events / total).toFixed(1).padStart(5)} %  ${thousands(events).padStart(14)}  ${name}`)
		}
	})
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(`bench:exact : ${error.message}`); process.exitCode = 1 })
