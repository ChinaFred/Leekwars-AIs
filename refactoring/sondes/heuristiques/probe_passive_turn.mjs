// Tour complet (turn()) dans le monde du test 55039476 : que journalise le plan B après la marche passive dans le code ACTUEL ?
import { installGlobals } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
import { cells, at, world, KASSBI_STUCK, ENEMY_CORNER } from "/home/user/Leekwars-AIs/tests/helpers/fight-54940819-world.mjs"
installGlobals()
const { turn } = await import("/home/user/Leekwars-AIs/dist/Main/Kassbi_Book.js")
const { stagnation } = await import("/home/user/Leekwars-AIs/dist/Brain/TurnObservation.js")
const east = at(cells[ENEMY_CORNER].x + 1, cells[ENEMY_CORNER].y)
const OTHER = east && !east.obstacle ? east.id : at(cells[ENEMY_CORNER].x, cells[ENEMY_CORNER].y + 1).id
let k = KASSBI_STUCK
for (let t = 11; t <= 22; t++) {
	const w = world({ turn: t, k, e: t % 2 === 0 ? ENEMY_CORNER : OTHER, enemyLife: 60 })
	const lines = [], original = console.log
	try { console.log = (message) => lines.push(String(message)); turn() } finally { console.log = original }
	k = w.me.cell.id
	console.log(`T${t} passifs ${stagnation.passiveTurns} case ${k} événements ${w.me.events.join(",")}`)
	for (const l of lines) for (const s of l.split("\n")) if (/passive approach|\[Reserve\] start|\[Reserve\] attack|\[Book\] planning|\[Book\] chosen|does nothing|fallback:/.test(s)) console.log("    ", s.trim().slice(0, 230))
}
