// Le tour 1 change-t-il quand on élargit, approfondit, raffine plus ? Mondes Kassbi (kworld.mjs), même score et même modèle :
// seule la recherche change. « mieux » = total du meilleur enchaînement strictement supérieur (comparable à profondeur et poids égaux).
import { load, loadMaps, spec, world, actionOf } from "./kworld.mjs"
const here = new URL(".", import.meta.url).pathname
const P = await load(here + "P/dist")
const N = Number(process.argv[2] ?? 1000)
const maps = loadMaps(40)
const VARIANTS = {
	"largeur 8": { opt: { width: 8 } },
	"largeur 12": { opt: { width: 12 } },
	"largeur 20": { opt: { width: 20 } },
	"largeur 40 (référence)": { opt: { width: 40 } },
	"raffinés 20": { cfg: { refine: 20 } },
	"raffinés tous": { cfg: { refine: 9999 } },
	"2 cases par groupe au tour 1, largeur 5": { cfg: { perGroup: 2 } },
	"2 cases par groupe au tour 1, largeur 8": { opt: { width: 8 }, cfg: { perGroup: 2 } },
	"entonnoir 12 > 5 (12 enfants de la racine, 12 parents au niveau 2, 5 au niveau 3)": { cfg: { children: { 0: 12 }, nodes: { 0: 12 } } },
	"entonnoir 12 > 8 > 5": { cfg: { children: { 0: 12 }, nodes: { 0: 12, 1: 8 } } },
	"profondeur 4 (poids 0,25)": { opt: { depth: 4 }, cfg: { weights: [1, 0.6, 0.4, 0.25] }, horizon: true },
	"profondeur 2": { opt: { depth: 2 }, horizon: true },
	"profondeur 1": { opt: { depth: 1 }, horizon: true },
	"arrêt si tour 1 unanime": { cfg: { unanimousStop: true }, horizon: true }
}
const run = (s, v = {}) => {
	globalThis.__cfg = v.cfg
	const w = world(P, s)
	const r = P.planBeam(w.me, w.context, w.profile, { ...w.options, ...(v.opt ?? {}) })
	globalThis.__cfg = undefined
	return r
}
const stat = {}
const buckets = { "≤ 8": [0, 8], "9-14": [9, 14], "≥ 15": [15, 99] }
let runs = 0, baseWork = 0
const unan = { final: 0, l2: 0 }
for (let seed = 1; seed <= N; seed++) {
	const s = spec(seed, maps)
	const base = run(s)
	if (base === null || base.result.best === null) continue
	runs++; baseWork += base.work
	const b = base.result.best
	if (base.result.beam.every((n) => n.steps[0].key === b.steps[0].key)) unan.final++
	for (const [name, v] of Object.entries(VARIANTS)) {
		const st = stat[name] ??= { runs: 0, changed: 0, changedAction: 0, better: 0, betterChanged: 0, worse: 0, gains: [], work: 0, base: 0, byDist: {}, depth: {} }
		const other = run(s, v)
		st.runs++; st.work += other.work; st.base += base.work
		const o = other.result.best
		st.depth[other.result.depth] = (st.depth[other.result.depth] ?? 0) + 1
		const changed = o.steps[0].key !== b.steps[0].key
		const act = actionOf(other, o.steps[0]) !== actionOf(base, b.steps[0])
		if (changed) st.changed++
		if (act) st.changedAction++
		const bucket = Object.entries(buckets).find(([, [lo, hi]]) => s.distance >= lo && s.distance <= hi)[0]
		const bd = st.byDist[bucket] ??= { runs: 0, changed: 0, betterChanged: 0 }
		bd.runs++; if (changed) bd.changed++
		if (!v.horizon) {
			if (o.score > b.score + 1e-6) { st.better++; if (changed) { st.betterChanged++; bd.betterChanged++; st.gains.push(o.score - b.score) } }
			if (o.score < b.score - 1e-6) st.worse++
		}
	}
}
const pc = (a, b) => (100 * a / b).toFixed(1) + " %"
console.log(`mondes ${runs}, faisceau final unanime sur le tour 1 : ${pc(unan.final, runs)}, travail de base moyen ${(baseWork / runs).toFixed(0)}`)
for (const [name, st] of Object.entries(stat)) {
	st.gains.sort((a, b) => a - b)
	const g = st.gains
	console.log(`\n${name}\n  tour 1 changé (clé) ${pc(st.changed, st.runs)} ; actions du tour 1 changées ${pc(st.changedAction, st.runs)} ; travail x${(st.work / st.base).toFixed(2)} ; profondeur ${JSON.stringify(st.depth)}` +
		(VARIANTS[name].horizon ? "" : `\n  total meilleur ${pc(st.better, st.runs)}, dont avec un autre tour 1 ${pc(st.betterChanged, st.runs)} ; total pire ${pc(st.worse, st.runs)} ; gain médian ${g.length ? g[g.length >> 1].toFixed(1) : "-"}, p90 ${g.length ? g[Math.floor(g.length * 0.9)].toFixed(1) : "-"}`) +
		`\n  par distance : ${Object.entries(st.byDist).map(([k, v]) => `${k} : changé ${pc(v.changed, v.runs)}${VARIANTS[name].horizon ? "" : `, meilleur+changé ${pc(v.betterChanged, v.runs)}`} (n=${v.runs})`).join(" | ")}`)
}
