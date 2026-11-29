// Règle à seuil « aucun boost sous 50 % de PV » (bestReadyBoost) : que choisit le score quand on la retire ? Mondes Kassbi, PV < 50 %.
import { load, loadMaps, spec, world, describe } from "./kworld.mjs"
const here = new URL(".", import.meta.url).pathname
const D = await load("/home/user/Leekwars-AIs/dist")
const Q = await load(here + "Q/dist")
const maps = loadMaps(40)
let low = 0, changed = 0, boostChosen = 0, better = 0, worse = 0, high = 0, highChanged = 0, shown = 0, lethalNow = 0
for (let seed = 1; seed <= Number(process.argv[2] ?? 2000); seed++) {
	const s = spec(seed, maps)
	const wd = world(D, s); const a = D.planBeam(wd.me, wd.context, wd.profile, wd.options)
	const wq = world(Q, s); const b = Q.planBeam(wq.me, wq.context, wq.profile, wq.options)
	const x = a.result.best, y = b.result.best
	const diff = x.steps[0].key !== y.steps[0].key
	if (s.life / 567 >= 0.5) { high++; if (diff) highChanged++; continue }
	low++
	if (diff) changed++
	if (y.steps[0].boosts.length > 0) boostChosen++
	if (y.score > x.score + 1e-6) better++
	if (y.score < x.score - 1e-6) worse++
	if (diff && y.steps[0].lethal && !x.steps[0].lethal) lethalNow++
	if (diff && shown < 4) { shown++; console.log(`graine ${seed} PV ${s.life}/567 d=${s.distance}\n  avec seuil ${x.score.toFixed(1)} ${describe(a, x)}\n  sans seuil ${y.score.toFixed(1)} ${describe(b, y)}`) }
}
const pc = (a, b) => (100 * a / b).toFixed(1) + " %"
console.log({ mondesSous50: low, tour1Change: pc(changed, low), boostAuTour1SansSeuil: pc(boostChosen, low), totalMeilleur: pc(better, low), totalPire: pc(worse, low), tour1DevenuMortel: lethalNow, mondesAuDessus: high, changeAuDessus: pc(highChanged, high) })
