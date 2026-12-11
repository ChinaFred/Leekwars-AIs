// Rejeu de Kassbi (tours du chef ET de ses bulbes) avec plusieurs builds (dossiers compilés), avec ou sans compteur d'opérations.
import { spawn } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const REPO = process.env.REPO, S = process.env.S
const { readFight, pool, fightIds } = await import(join(REPO, "scripts/bench/bench.mjs"))
const { depthsOf, entriesOf } = await import(join(REPO, "scripts/bench/analysis.mjs"))
const { loadRawTables } = await import(join(REPO, "scripts/bench/items.mjs"))
const { instrumentBuild } = await import(join(REPO, "scripts/bench/instrument.mjs"))
const cache = join(S, "cache")
const [buildsArg, since, until, out, withCosts, only] = process.argv.slice(2)
await loadRawTables(cache)
const items = join(cache, "items.json"), costs = withCosts === "costs" ? join(cache, "functions.json") : undefined
const builds = buildsArg.split(",").map((dir) => {
  if (!costs) return dir
  const to = `${dir}-instr`
  if (!existsSync(join(to, "ok"))) { instrumentBuild(join(dir), join(to, "dist")); writeFileSync(join(to, "package.json"), '{"type":"module"}'); writeFileSync(join(to, "ok"), "") }
  return join(to, "dist")
})
const DIR = process.env.KASSBI_FIGHTS
const wanted = only ? new Set(only.split(",")) : null
const units = []
for (const id of fightIds()) {
  if (wanted && !wanted.has(id)) continue
  const meta = JSON.parse(readFileSync(join(DIR, id, "meta.json"), "utf8"))
  if (!wanted && (meta.date < Date.parse(since) / 1000 || meta.date >= Date.parse(until) / 1000)) continue
  const fight = readFight(id)
  const kassbi = fight.leeks.find((leek) => leek.name === "Kassbi")
  if (!kassbi) continue
  const raw = JSON.parse(readFileSync(fight.file, "utf8")).data
  if (!raw.actions.some((a) => a[0] === 9)) continue
  units.push({ fight, leek: kassbi })
}
console.error(`${units.length} combats`)
const run = (dist, fight, leek) => {
  const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
  const job = { dist, fight: fight.file, items, entries: entriesOf(leek.name), leek: leek.id, depths, costs }
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(S, "runner.mjs")], { stdio: ["pipe", "pipe", "pipe"] })
    const outb = [], err = []
    child.stdout.on("data", (c) => outb.push(c)); child.stderr.on("data", (c) => err.push(c))
    child.on("close", (code) => done(code === 0 ? JSON.parse(Buffer.concat(outb).toString("utf8")) : { unplayable: Buffer.concat(err).toString("utf8").slice(-400) }))
    child.stdin.end(JSON.stringify(job))
  })
}
const results = await pool(units.map((unit) => async () => ({ id: unit.fight.id, leek: unit.leek.id, runs: await Promise.all(builds.map((dist) => run(dist, unit.fight, unit.leek))) })))
writeFileSync(out, JSON.stringify(results))
