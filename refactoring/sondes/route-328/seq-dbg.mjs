// Rejeu séquentiel (comme les tests) d'un combat de fixture avec un build donné ; imprime les lignes choisies des tours demandés.
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const R = process.env.WORKTREE ?? new URL("../../..", import.meta.url).pathname
const { entriesOf } = await import(R + "/scripts/bench/analysis.mjs")
const { readFight } = await import(R + "/tests/helpers/fixture-fights.mjs")
const { tablesFrom } = await import(R + "/scripts/bench/items.mjs")
const { causesOf, createReplay, nextTurn } = await import(R + "/scripts/bench/replay-state.mjs")
const { installWorld } = await import(R + "/scripts/bench/world.mjs")
const [dist, id, from, to, pattern] = process.argv.slice(2)
const fight = readFight(id)
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(R + "/tests/data/items-" + id + ".json", "utf8"))))
let lines = []
const world = installWorld(replay, (text) => lines.push(text), null)
const load = (path) => import(pathToFileURL(dist + "/" + path).href)
let turn
for (const entry of entriesOf(leek.name)) { try { ({ turn } = await load("Main/" + entry + ".js")); break } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e } }
const { playBulbTurn } = await load("Team/BulbTurn.js")
const { LeekProfile } = await load("Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await load("Classes/Plannification/BookObjective.js")
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
const re = new RegExp(pattern ?? "^\\[Book\\] (chosen|route|allies)|^\\[Bulb\\]|^\\[Team\\] objective")
for (let now = nextTurn(replay); now !== null && now.round <= +to; now = nextTurn(replay)) {
  if (replay.state.entities.get(now.entity)?.alive !== true) continue
  let ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
  if (ai === undefined && fight.owners.get(now.entity) === leek.id) { process.stdout.write("fallback T" + now.round + " #" + now.entity + " keys " + [...world.bulbAIs.keys()].join(",") + "\n"); world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile)) }
  if (ai === undefined) continue
  const causes = causesOf(replay.state)
  lines = []
  const run = world.play(now.entity, ai)
  if (now.round >= +from) {
    process.stdout.write(["== T" + now.round, "#" + now.entity, "causes", JSON.stringify(causes), "calls", run.calls.join(" "), "diverged", run.diverged].join(" ") + "\n")
    for (const l of lines) if (re.test(l)) process.stdout.write(["  ", l.slice(0, 260)].join(" ") + "\n")
  }
}
