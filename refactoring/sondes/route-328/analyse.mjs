// Analyse de la mesure (fiche 328, étape 1) : (a) meilleur tour 2 changé, (b) route du tour 2 retenu fermée par les cases finales des bulbes,
// (c) dégâts du tour 2 perdus. Les rejeux viennent de measure.mjs.
import { readFileSync } from "node:fs"
import { join } from "node:path"
const REPO = process.env.REPO
const DIR = process.env.KASSBI_FIGHTS
const { buildGrid } = await import(join(REPO, "scripts/bench/replay-state.mjs"))
const files = process.argv.slice(2)
const GROUP = /\[(\d+)>(\d+) ([^\]]*)\]/g
function chainOf(line) {
  const m = /^\[Book\] beam (-?[\d.]+): (.*)$/.exec(line)
  if (!m) return null
  const steps = []
  for (const g of m[2].matchAll(GROUP)) {
    const body = g[3]
    const leap = /leap:\S+@(\d+)>(\d+)/.exec(body)
    const dmg = /\bdmg ([\d.]+)/.exec(body)
    const items = body.split(" dmg ")[0]
    steps.push({ text: g[0], shot: +g[1], final: +g[2], leap: leap ? { from: +leap[1], to: +leap[2] } : null, dmg: dmg ? +dmg[1] : 0, items })
  }
  return { score: +m[1], steps }
}
const T1KEY = (s) => `${s.shot}>${s.final} ${s.items.replace(/ bulb [\d.]+ \([^)]*\)/, "")}`
const T2KEY = (s) => `${s.shot}>${s.final} ${s.items}`
const stats = {}
const bump = (v, k, n = 1) => { stats[v] ??= {}; stats[v][k] = (stats[v][k] ?? 0) + n }
const examples = []
const lostList = { A: [], B: [] }
for (const file of files) {
  const data = JSON.parse(readFileSync(file, "utf8"))
  for (const r of data.results) {
    const unit = data.units.find((u) => u.id === r.id)
    const meta = JSON.parse(readFileSync(join(DIR, r.id, "meta.json"), "utf8"))
    const fight = JSON.parse(readFileSync(join(DIR, r.id, "fight.json"), "utf8")).data
    const logs = JSON.parse(readFileSync(join(DIR, r.id, "logs.json"), "utf8"))
    const version = /Version : (\d+(?:\.\d+)?)/.exec(JSON.stringify(logs))?.[1] ?? "?"
    const grid = buildGrid(fight.map)
    const byId = new Map(); for (const c of grid.cells ?? grid) byId.set(c.id, c)
    const xy = new Map(); for (const c of byId.values()) xy.set(`${c.x},${c.y}`, c)
    const me = unit.leek
    const team = new Map(fight.leeks.map((l) => [l.id, l.team]))
    const owner = new Map(fight.leeks.map((l) => [l.id, l.summon ? l.owner : null]))
    // Positions au début de chaque tour du chef (indice de l'action 7).
    const pos = new Map(), alive = new Map()
    for (const l of fight.leeks) { pos.set(l.id, l.cellPos); alive.set(l.id, !l.summon) }
    const starts = new Map()
    fight.actions.forEach((a, i) => {
      if (a[0] === 9) { pos.set(a[2], a[3]); alive.set(a[2], true); owner.set(a[2], a[1]); team.set(a[2], team.get(a[1])) }
      if (a[0] === 10) pos.set(a[1], a[2])
      if (a[0] === 5) alive.set(a[1], false)
      if (a[0] === 7 && a[1] === me) starts.set(i, { pos: new Map(pos), alive: new Map(alive) })
    })
    const realTurns = [...starts.keys()].sort((a, b) => a - b)
    const dist = (from, walls, maxCost) => {
      const seen = new Map([[from, 0]]); const q = [from]
      for (let h = 0; h < q.length; h++) { const id = q[h]; const c = byId.get(id); const k = seen.get(id); if (k >= maxCost) continue
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const n = xy.get(`${c.x+dx},${c.y+dy}`); if (!n || n.obstacle || seen.has(n.id) || walls.has(n.id)) continue; seen.set(n.id, k + 1); q.push(n.id) } }
      return seen
    }
    const feasible = (start, step, walls, mp) => {
      if (step.leap) {
        if (walls.has(step.leap.to) || (walls.has(step.shot) && step.shot !== start)) return false
        const a = dist(start, walls, mp).get(step.leap.from); if (a === undefined) return false
        const b = dist(step.leap.to, walls, mp - a).get(step.shot); return b !== undefined && a + b <= mp
      }
      if (step.shot === start) return true
      if (walls.has(step.shot)) return false
      const c = dist(start, walls, mp).get(step.shot); return c !== undefined && c <= mp
    }
    for (const side of ["A", "B"]) {
      const run = side === "A" ? r.ra : r.rb
      if (run.unplayable) { bump(version, `unplayable${side}`); continue }
    }
    const byStart = (run) => new Map((run.turns ?? []).map((t) => [t.start, t]))
    const ta = byStart(r.ra), tb = byStart(r.rb)
    for (let i = 0; i < realTurns.length; i++) {
      const start = realTurns[i], next = realTurns[i + 1]
      const now = starts.get(start)
      const myBulbs = [...now.alive].filter(([id, on]) => on && owner.get(id) === me).map(([id]) => id)
      if (myBulbs.length === 0) continue
      const a = ta.get(start), b = tb.get(start)
      if (!a || !b) continue
      bump(version, "turnsWithBulbs")
      const ca = a.lines.map(chainOf).filter(Boolean), cb = b.lines.map(chainOf).filter(Boolean)
      if (ca.length === 0 || cb.length === 0) { bump(version, "noBeam"); continue }
      const bestA = ca[0], bestB = cb[0]
      const t1Changed = T1KEY(bestA.steps[0]) !== T1KEY(bestB.steps[0])
      if (t1Changed) bump(version, "(a) T1 changed")
      if (bestA.steps.length > 1 && bestB.steps.length > 1) {
        const t2Changed = T2KEY(bestA.steps[1]) !== T2KEY(bestB.steps[1])
        if (t2Changed) bump(version, "(a) T2 changed")
        if (t2Changed && !t1Changed) bump(version, "(a) T2 changed, same T1")
        if (bestB.steps[1].dmg > bestA.steps[1].dmg + 0.05) bump(version, "(a) T2 dmg up")
        if (bestB.steps[1].dmg < bestA.steps[1].dmg - 0.05) bump(version, "(a) T2 dmg down")
      }
      if (next === undefined) continue
      const later = starts.get(next)
      const mpMax = (() => { const h = a.lines.find((l) => l.startsWith("[History]")); const m = /MP \d+\/(\d+)/.exec(h ?? ""); return m ? +m[1] : 0 })()
      const realFinal = later.pos.get(me)
      for (const [side, best, chains] of [["A", bestA, ca], ["B", bestB, cb]]) {
        if (best.steps.length < 2) continue
        if (best.steps[0].final !== realFinal) { bump(version, `${side} T1 final != real`); continue }
        const others = [...later.alive].filter(([id, on]) => on && id !== me).map(([id]) => id)
        const bulbsNext = others.filter((id) => owner.get(id) === me)
        const wallsWithout = new Set(others.filter((id) => owner.get(id) !== me).map((id) => later.pos.get(id)))
        const wallsWith = new Set(others.map((id) => later.pos.get(id)))
        const S = realFinal
        const t2 = best.steps[1]
        bump(version, `${side} comparable`)
        if (t2.dmg > 0) bump(version, `${side} T2 shoots`)
        const free = feasible(S, t2, wallsWithout, mpMax)
        if (!free) { bump(version, `${side} T2 route blocked by enemies/others`); continue }
        if (feasible(S, t2, wallsWith, mpMax)) continue
        bump(version, `(b) ${side} T2 route closed by bulbs`)
        let alt = 0
        for (const chain of chains) {
          if (chain.steps.length < 2 || chain.steps[0].text !== best.steps[0].text) continue
          if (feasible(S, chain.steps[1], wallsWith, mpMax)) alt = Math.max(alt, chain.steps[1].dmg)
        }
        const lost = Math.max(0, t2.dmg - alt)
        if (lost > 0) { bump(version, `(c) ${side} turns with T2 dmg lost`); bump(version, `(c) ${side} T2 dmg lost (sum)`, Math.round(lost)); lostList[side].push(lost) }
        examples.push(`${version} ${side} ${r.id} T${a.round} S ${S} T2 ${t2.text.slice(0, 80)} lost ${lost.toFixed(1)} bulbs@${bulbsNext.map((id) => later.pos.get(id)).join(",")}`)
      }
    }
  }
}
console.log(JSON.stringify(stats, null, 1))
console.log(examples.join("\n"))
