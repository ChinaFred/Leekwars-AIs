// Niveau 3 coupé après i parents complets sur 5 : aujourd'hui abandonné (résultat = profondeur 2). Que vaudrait le niveau partiel gardé ?
// Référence : la décision du niveau 3 complet. Vérifie aussi que « coupé après i parents + gardé » = borne `affordable` = i (même sémantique).
import { load, loadMaps, spec, world } from "./kworld.mjs"
const here = new URL(".", import.meta.url).pathname
const P = await load(here + "P/dist")
const N = Number(process.argv[2] ?? 1000)
const maps = loadMaps(40)
const run = (s, cfg, opt = {}) => { globalThis.__cfg = cfg; const w = world(P, s); const r = P.planBeam(w.me, w.context, w.profile, { ...w.options, ...opt }); globalThis.__cfg = undefined; return r }
let runs = 0, d2same = 0, lvl3changes = 0
const part = {}
let dropSame = 0, dropRuns = 0, semantic = 0, semanticRuns = 0
for (let seed = 1; seed <= N; seed++) {
	const s = spec(seed, maps)
	const full = run(s)
	if (full === null || full.result.best === null || full.result.depth < 3) continue
	runs++
	const want = full.result.best.steps[0].key
	const d2 = run(s, undefined, { depth: 2 })
	const same2 = d2.result.best.steps[0].key === want
	if (same2) d2same++; else lvl3changes++
	// Comportement actuel : coupé après 2 parents, niveau abandonné -> doit égaler la profondeur 2.
	const dropped = run(s, { cutAfterParents: { 2: 2 } })
	dropRuns++; if (dropped.result.depth === 2 && dropped.result.best.key === d2.result.best.key) dropSame++
	for (let i = 1; i <= 4; i++) {
		const kept = run(s, { cutAfterParents: { 2: i }, anytime: true })
		const bound = run(s, { parents: { 2: i } })
		const st = part[i] ??= { same: 0, fixes: 0, breaks: 0, n: 0 }
		st.n++
		const k = kept.result.best.steps[0].key
		if (k === want) st.same++
		if (!same2 && k === want) st.fixes++
		if (same2 && k !== want) st.breaks++
		semanticRuns++; if (kept.result.best.key === bound.result.best.key && kept.result.best.score === bound.result.best.score) semantic++
	}
}
const pc = (a, b) => (100 * a / b).toFixed(1) + " %"
console.log(`mondes à profondeur 3 : ${runs} ; le niveau 3 change le tour 1 de la profondeur 2 dans ${pc(lvl3changes, runs)}`)
console.log(`niveau coupé abandonné (actuel) = résultat de la profondeur 2 : ${dropSame}/${dropRuns}`)
console.log(`niveau partiel gardé = borne affordable de même taille : ${semantic}/${semanticRuns}`)
console.log(`accord du tour 1 avec le niveau 3 complet : abandonné ${pc(d2same, runs)}`)
for (const [i, st] of Object.entries(part)) console.log(`  gardé après ${i} parent(s) sur 5 : accord ${pc(st.same, st.n)} ; corrige ${st.fixes} des ${lvl3changes} tours que le niveau 3 change (${pc(st.fixes, lvl3changes)}) ; dégrade ${st.breaks} tours où la profondeur 2 avait déjà le bon tour 1`)
