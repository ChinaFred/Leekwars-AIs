// focusInReach (Team/TeamOrders.ts) : coût modélisé au tour d'un suiveur, cible hors de portée (état initial réel du combat 55085491).
import { makeFightWorld, meter, weaponByItem } from "./vworld.mjs"
const DIST = new URL("./inst/dist", import.meta.url).pathname
const world = makeFightWorld("55085491")
const { focusInReach } = await import(`${DIST}/Team/TeamOrders.js`)
const { computeReachableCells } = await import(`${DIST}/Classes/Context/ReachableCells.js`)
const me = Fight.me
world.states.get(0).weapon = weaponByItem(45)
const reachable = computeReachableCells(me, 5, 1)
const enemy = Fight.getAliveEnemies()[0]
meter.reset()
const result = focusInReach(me, enemy, reachable)
console.log(`focusInReach = ${result} ; natif ${meter.ops} ops, JS ${meter.js()} événements, total modélisé ${meter.total()}`)
console.log(Object.entries(meter.counts).filter(([, n]) => n > 0).map(([k, n]) => `${k} x${n}`).join(", "))
