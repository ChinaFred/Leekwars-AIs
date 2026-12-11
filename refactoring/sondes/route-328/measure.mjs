// Mesure de la fiche 328 (étape 1) : chef rejoué avec A (code de départ) et B (ses bulbes mobiles ne sont plus des murs aux tours simulés).
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const REPO = process.env.REPO
const { buildOf, readFight, replay, pool, fightIds } = await import(join(REPO, "scripts/bench/bench.mjs"))
const { loadRawTables } = await import(join(REPO, "scripts/bench/items.mjs"))
const { buildGrid } = await import(join(REPO, "scripts/bench/replay-state.mjs"))
const cache = process.env.CACHE
const [refA, refB, since, until, out] = process.argv.slice(2)
await loadRawTables(cache)
const items = join(cache, "items.json")
const A = buildOf(refA, cache), B = buildOf(refB, cache)
if (A.unplayable || B.unplayable) throw new Error(JSON.stringify([A, B]))
const DIR = process.env.KASSBI_FIGHTS
const ids = fightIds().filter((id) => {
  const meta = JSON.parse(readFileSync(join(DIR, id, "meta.json"), "utf8"))
  return meta.date >= Date.parse(since) / 1000 && meta.date < Date.parse(until) / 1000
})
const units = []
for (const id of ids) {
  const fight = readFight(id)
  const kassbi = fight.leeks.find((leek) => leek.name === "Kassbi")
  if (!kassbi) continue
  const raw = JSON.parse(readFileSync(fight.file, "utf8")).data
  if (!raw.actions.some((a) => a[0] === 9)) continue
  units.push({ fight, leek: kassbi, raw })
}
console.error(`${units.length} combats`)
const results = await pool(units.map((unit) => async () => {
  const [ra, rb] = await Promise.all([replay(A, unit.fight, unit.leek, items), replay(B, unit.fight, unit.leek, items)])
  return { id: unit.fight.id, ra, rb }
}))
writeFileSync(out, JSON.stringify({ units: units.map((u) => ({ id: u.fight.id, leek: u.leek.id })), results }))
