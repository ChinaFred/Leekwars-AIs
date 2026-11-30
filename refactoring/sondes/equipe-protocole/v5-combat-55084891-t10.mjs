// Combat réel 55084891, manche 10 : le bulbe #2 exécute le plan du chef (bandage sur le chef depuis 408) et le jeu refuse la puce.
// Reconstitution de la ligne de vue avec l'algorithme du moteur (tests/helpers/engine-sight.mjs = Map.verifyLoS) sur la carte du combat.
import { readFileSync } from "node:fs"
import { engineLineOfSight } from "/home/user/Leekwars-AIs/tests/helpers/engine-sight.mjs"
const fight = JSON.parse(readFileSync("/home/user/Leekwars-AIs/LWGarden/Data/fights/55084891/fight.json", "utf8"))
const data = (fight.fight ?? fight).data
const W = data.map.width
const xy = (id) => { const x = id % (2 * W - 1), y = Math.floor(id / (2 * W - 1)); const Y = y - (x % W); return { x: (id - (W - 1) * Y) / W, y: Y } }
const obstacles = new Set(Object.keys(data.map.obstacles).map(Number))
const cells = new Map()
for (let id = 0; id < (2 * W - 1) * W - (W - 1); id++) { const c = xy(id); cells.set(`${c.x},${c.y}`, { id, ...c, obstacle: obstacles.has(id), entity: null }) }
const at = (id) => { const c = xy(id); return cells.get(`${c.x},${c.y}`) }
const place = (positions) => { for (const c of cells.values()) c.entity = null; for (const [name, id] of Object.entries(positions)) at(id).entity = { name, life: 1 } }
const los = (callerCell) => engineLineOfSight((x, y) => cells.get(`${x},${y}`) ?? null, () => callerCell)
console.log("cases : 408 =", xy(408), "; 391 =", xy(391), "; 321 =", xy(321), "; 443 =", xy(443), "; 460 =", xy(460))
// État vu par le chef quand il calcule les plans (fin de son tour, action 194) : chef 321, #4 270, #3 443, #2 460, ennemi 309.
place({ chef: 321, b4: 270, b3: 443, b2: 460, ennemi: 309 })
console.log("plan de #2 calculé par le chef : ligne 408 -> chef (321) =", los(at(321))(at(408), at(321)), " (bulbe #3 encore en 443)")
// État réel au tour de #2 (action 207) : #4 en 253, #3 a joué son plan et se tient en 391, #2 arrive en 408.
place({ chef: 321, b4: 253, b3: 391, b2: 408, ennemi: 309 })
console.log("au tour de #2, après le déplacement de #3 en 391 : ligne 408 -> chef (321) =", los(at(408))(at(408), at(321)))
place({ chef: 321, b4: 253, b2: 408, ennemi: 309 })
console.log("même état sans le bulbe #3 sur 391 : ligne =", los(at(408))(at(408), at(321)), "; obstacle en 391 ?", obstacles.has(391))
