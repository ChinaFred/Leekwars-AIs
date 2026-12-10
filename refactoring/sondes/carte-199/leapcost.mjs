// Fiche 199 (hors dépôt) : coût modélisé (événements JavaScript) de computeLeapCells sur la grille du test, réparti entre la boucle des paires
// (départ × décalage) et la marche après le saut. node leapcost.mjs <dépôt>
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const repo = process.argv[2]
const { instrumentSource } = await import(pathToFileURL(join(repo, "scripts/bench/instrument.mjs")).href)
globalThis.Effect = { DAMAGE: 1 }
globalThis.Fight = { turn: 1 }
const out = mkdtempSync(join(tmpdir(), "leapcost-"))
cpSync(join(repo, "dist"), out, { recursive: true, dereference: true })
const file = join(out, "Classes", "Context", "Movement.js")
let code = instrumentSource(readFileSync(file, "utf8"), "Movement.js")
// Sonde : événements au début de la marche après le saut.
code = code.replace(/(\n\s*)(const reached = )/, "$1globalThis.__mid = __J.n;$1$2")
writeFileSync(file, code)
globalThis.__J = { n: 0 }
const counted = await import(pathToFileURL(file).href)
const { computeReachableCells } = await import(pathToFileURL(join(out, "Classes/Context/ReachableCells.js")).href)
const cells = new Map()
for (let x = 0; x <= 30; x++) for (let y = 0; y <= 30; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, obstacle: (x * 7 + y * 3) % 11 === 0, entity: null })
let reads = 0
globalThis.Field = { cellFromXY: (x, y) => { reads++; return cells.get(`${x},${y}`) ?? null }, lineOfSight: () => true }
const shooter = { id: 2, cell: cells.get("15,16") }
shooter.cell.entity = shooter
const walk = computeReachableCells(shooter, 6, 1)
const teleportation = { id: 59, name: "teleportation", cost: 9, cooldown: 10, minRange: 1, maxRange: 12, launchType: 7, needsLos: false, area: 1,
	maxUses: -1, features: [{ type: 10, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }] }
const leap = counted.leapOf(teleportation)
const first0 = globalThis.__J.n
counted.computeLeapCells(shooter, 6, 1, leap, {}, walk)
console.log(`1er appel ${globalThis.__J.n - first0}`)
const start = globalThis.__J.n
const zone = counted.computeLeapCells(shooter, 6, 1, leap, {}, walk)
const end = globalThis.__J.n
console.log(`walk ${walk.size}, zone ${zone.size}, events ${end - start} (paires ${globalThis.__mid - start}, marche ${end - globalThis.__mid}), cellFromXY ${reads}`)
rmSync(out, { recursive: true, force: true })
