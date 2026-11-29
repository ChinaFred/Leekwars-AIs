// Vérification : (1) la carte retient le meilleur plan BRUT ; (2) ce que donnerait une liste de coups par ennemi ; (3) limite : avec un bouclier, le
// meilleur plan de l'ennemi peut changer (peu de gros coups au lieu de beaucoup de petits). Valeurs officielles (API weapon/get-all, chip/get-all).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, POISON: 13, BUFF_STRENGTH: 3, RAW_BUFF_STRENGTH: 38, BUFF_TP: 8, RAW_BUFF_TP: 32 }
globalThis.Fight = { turn: 1 }
const cells = new Map()
for (let x = -20; x <= 20; x++) for (let y = -20; y <= 20; y++) cells.set(x * 4096 + y, { id: cells.size, x, y, obstacle: false, entity: null })
globalThis.Field = { cellFromXY: (x, y) => cells.get(x * 4096 + y) ?? null, lineOfSight: () => true }
const { computeReachableCells } = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ThreatMap.js")
const { planShots, toCandidate } = await import("/home/user/Leekwars-AIs/dist/Classes/Context/ShotPlan.js")
const dmg = (min, max) => ({ type: 1, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const W = (id, name, cost, minRange, maxRange, maxUses, features) => ({ id, name, cost, minRange, maxRange, launchType: 7, area: 1, maxUses, needsLos: true, features })
const C = (id, name, cost, cooldown, maxUses, features) => ({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 10, launchType: 7, area: 1, needsLos: false, maxUses, features })
const pistol = W(1, "pistol", 3, 1, 7, 4, [dmg(15, 20)])
const machineGun = W(2, "machine_gun", 4, 1, 6, 3, [dmg(10, 15), dmg(10, 15), dmg(10, 15)])
const magnum = W(5, "magnum", 5, 1, 8, 2, [dmg(25, 40)])
const spark = C(18, "spark", 3, 0, 5, [dmg(8, 16)])
const me = { id: 1, cell: Field.cellFromXY(0, 0) }
const foe = { id: 2, cell: Field.cellFromXY(4, 0) }
const mine = computeReachableCells(me, 0, 1), theirs = computeReachableCells(foe, 0, 1)
// Liste de coups du plan retenu : un montant par feature DAMAGE, un nombre = tirs ou lancers (structure minimale proposée).
function hitsOf(part, strength) {
	const scale = 1 + strength / 100, hits = []
	if (part.weapon) for (const f of part.weapon.features) if (f.type === 1) hits.push({ amount: (f.minValue + f.maxValue) / 2 * scale, count: part.weaponShots })
	const casts = new Map(); for (const c of part.chips) casts.set(c, (casts.get(c) ?? 0) + 1)
	for (const [c, n] of casts) for (const f of c.features) if (f.type === 1) hits.push({ amount: (f.minValue + f.maxValue) / 2 * scale, count: n })
	return hits
}
const net = (hits, A, R) => hits.reduce((s, h) => s + h.count * Math.max(0, h.amount * (1 - R / 100) - A), 0)
// Pire cas exact sous bouclier : même sac à dos (`planShots`) avec des candidats NETS par coup, pour chaque arme possible (changement : 1 PT).
function worst(spec, A, R) {
	const netCand = (item, isChip) => { const c = toCandidate(item, isChip, spec.strength); if (!c) return null; const d = net(item.features.filter((f) => f.type === 1).map((f) => ({ amount: (f.minValue + f.maxValue) / 2 * (1 + spec.strength / 100), count: 1 })), A, R); return d > 0 ? { ...c, damage: d, ratio: d / c.cost } : null }
	const chips = spec.chips.map((c) => netCand(c, true)).filter(Boolean)
	let best = planShots(spec.tp, null, chips).damage
	for (const [w, swap] of [[spec.weapon, 0], ...(spec.otherWeapons ?? []).map((o) => [o, 1])]) { const c = netCand(w, false); if (c) best = Math.max(best, planShots(spec.tp - swap, c, chips).damage) }
	return best
}
const cases = [
	["mitrailleuse seule, 10 PT, force 76 (6 coups de 22)", { weapon: machineGun, otherWeapons: [], chips: [], tp: 10, strength: 76 }, [[21, 0]]],
	["pistolet seul, 9 PT, force 0 (3 coups de 17,5)", { weapon: pistol, otherWeapons: [], chips: [], tp: 9, strength: 0 }, [[21, 0]]],
	["mitrailleuse + magnum (autre arme), 12 PT, force 100", { weapon: machineGun, otherWeapons: [magnum], chips: [], tp: 12, strength: 100 }, [[15, 0], [21, 0], [35, 0]]],
	["mitrailleuse + étincelle, 12 PT, force 100", { weapon: machineGun, otherWeapons: [], chips: [spark], tp: 12, strength: 100 }, [[21, 0], [35, 0]]]
]
for (const [label, spec, shields] of cases) {
	const map = buildThreatMap(me, mine, [{ id: 2, name: "foe", reachable: theirs, ...spec }], 1)
	const part = map.breakdownAt(me.cell)[0]
	const hits = hitsOf(part, spec.strength)
	console.log(`${label} : plan retenu ${part.weapon?.name ?? "-"} x${part.weaponShots} + [${part.chips.map((c) => c.name).join(",")}], danger ${part.damage.toFixed(1)}, coups ${JSON.stringify(hits)}`)
	for (const [A, R] of shields) {
		const reserve = part.damage - Math.min(part.damage, A + part.damage * R / 100)
		console.log(`   bouclier absolu ${A} : dépôt (une déduction sur le total) ${reserve.toFixed(1)} | coup par coup sur le plan retenu ${net(hits, A, R).toFixed(1)} | pire cas exact (plan re-optimisé sous bouclier) ${worst(spec, A, R).toFixed(1)}`)
	}
}
