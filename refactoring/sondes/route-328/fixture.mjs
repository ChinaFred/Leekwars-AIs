// Copie un combat de l'archive vers tests/fixtures/fights/<id>/ et sa table d'items réduite vers tests/data/items-<id>.json.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs"
import { join } from "node:path"
const [repo, src, cache, id] = process.argv.slice(2)
const dir = join(src, id), out = join(repo, "tests/fixtures/fights", id)
mkdirSync(out, { recursive: true })
copyFileSync(join(dir, "meta.json"), join(out, "meta.json"))
copyFileSync(join(dir, "logs.json"), join(out, "logs.json"))
const fight = JSON.parse(readFileSync(join(dir, "fight.json"), "utf8"))
writeFileSync(join(out, "fight.json"), JSON.stringify({ id: fight.id, date: fight.date, data: fight.data }))
const raw = JSON.parse(readFileSync(join(cache, "items.json"), "utf8"))
const chips = new Set(), weapons = new Set(), chipT = new Set(), weaponT = new Set(), summons = new Set()
for (const l of fight.data.leeks) { for (const c of l.equipment?.chips ?? []) chips.add(c); for (const w of l.equipment?.weapons ?? []) weapons.add(w) }
for (const a of fight.data.actions) { if (a[0] === 12) chipT.add(a[1]); if (a[0] === 13) weaponT.add(a[1]) }
const sub = { chips: { chips: {} }, weapons: { weapons: {} }, summons: { summon_templates: {} } }
for (const [k, c] of Object.entries(raw.summons.summon_templates)) {
  const used = [...chips].some((id) => { const chip = raw.chips.chips[id]; return chip && (chip.effects ?? []).some((e) => e.id === 14 && e.value1 === c.id) })
  if (used) { sub.summons.summon_templates[k] = c; for (const x of c.chips) chips.add(x) }
}
for (const [k, c] of Object.entries(raw.chips.chips)) if (chips.has(c.id) || chipT.has(c.template)) sub.chips.chips[k] = c
for (const [k, w] of Object.entries(raw.weapons.weapons)) if (weapons.has(w.item) || weaponT.has(w.template)) sub.weapons.weapons[k] = w
writeFileSync(join(repo, "tests/data", `items-${id}.json`), JSON.stringify(sub))
console.log(Object.keys(sub.chips.chips).length, "chips", Object.keys(sub.weapons.weapons).length, "weapons", Object.keys(sub.summons.summon_templates))
