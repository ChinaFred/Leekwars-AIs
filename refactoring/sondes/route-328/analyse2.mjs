// Analyse des rejeux A/B/C (measure2.mjs) : route du tour 2 retenu fermée par les cases finales REJOUÉES des bulbes, dégâts perdus,
// tours de bulbe changés, soins et casques des bulbes, tours du chef changés.
import { readFileSync } from "node:fs"
import { join } from "node:path"
const REPO = process.env.REPO, DIR = process.env.KASSBI_FIGHTS
const { buildGrid } = await import(join(REPO, "scripts/bench/replay-state.mjs"))
const names = ["A", "B", "C"]
const GROUP = /\[(\d+)>(\d+) ([^\]]*)\]/g
function chainOf(line) {
  const m = /^\[Book\] beam (-?[\d.]+): (.*)$/.exec(line); if (!m) return null
  const steps = []
  for (const g of m[2].matchAll(GROUP)) {
    const body = g[3], leap = /leap:\S+@(\d+)>(\d+)/.exec(body), dmg = /\bdmg ([\d.]+)/.exec(body)
    steps.push({ text: g[0], shot: +g[1], final: +g[2], leap: leap ? { from: +leap[1], to: +leap[2] } : null, dmg: dmg ? +dmg[1] : 0, items: body.split(" dmg ")[0] })
  }
  return { score: +m[1], steps }
}
const chosenOf = (lines) => { const l = lines.find((x) => x.startsWith("[Book] chosen")); if (!l) return null; const g = /\[(\d+)>(\d+) ([^\]]*)\]/.exec(l); return g ? { shot: +g[1], final: +g[2], text: g[0] } : null }
const T1KEY = (s) => `${s.shot}>${s.final} ${s.items.replace(/ bulb [\d.]+ \([^)]*\)/, "")}`
const stats = {}
const bump = (v, k, n = 1) => { stats[v] ??= {}; stats[v][k] = Math.round(((stats[v][k] ?? 0) + n) * 10) / 10 }
const examples = []
for (const file of process.argv.slice(2)) {
  for (const r of JSON.parse(readFileSync(file, "utf8"))) {
    const fight = JSON.parse(readFileSync(join(DIR, r.id, "fight.json"), "utf8")).data
    const logs = JSON.parse(readFileSync(join(DIR, r.id, "logs.json"), "utf8"))
    const version = /Version : (\d+(?:\.\d+)?)/.exec(JSON.stringify(logs))?.[1] ?? "?"
    const grid = buildGrid(fight.map)
    const byId = new Map(); for (const c of grid.cells ?? grid) byId.set(c.id, c)
    const xy = new Map(); for (const c of byId.values()) xy.set(`${c.x},${c.y}`, c)
    const me = r.leek
    const owner = new Map(fight.leeks.map((l) => [l.id, l.summon ? l.owner : null]))
    const pos = new Map(), alive = new Map()
    for (const l of fight.leeks) { pos.set(l.id, l.cellPos); alive.set(l.id, !l.summon) }
    const starts = new Map()
    fight.actions.forEach((a, i) => {
      if (a[0] === 9) { pos.set(a[2], a[3]); alive.set(a[2], true); owner.set(a[2], a[1]) }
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
    const views = r.runs.map((run) => {
      const turns = [...(run.turns ?? [])].sort((a, b) => a.start - b.start)
      const chief = new Map(turns.filter((t) => t.entity === me).map((t) => [t.start, t]))
      return { run, turns, chief }
    })
    if (views.some((v) => v.run.unplayable)) { bump(version, "unplayable"); continue }
    const keysOf = (v) => new Set(v.turns.map((t) => `${t.entity}@${t.start}`))
    const common = views.map(keysOf).reduce((a, b) => new Set([...a].filter((k) => b.has(k))))
    for (let i = 0; i < realTurns.length; i++) {
      const start = realTurns[i], next = realTurns[i + 1]
      const now = starts.get(start)
      const myBulbs = [...now.alive].filter(([id, on]) => on && owner.get(id) === me).map(([id]) => id)
      if (myBulbs.length === 0) continue
      bump(version, "chief turns with bulbs")
      const per = views.map((v) => {
        const turn = v.chief.get(start)
        const bulbs = v.turns.filter((t) => t.entity !== me && t.start > start && (next === undefined || t.start < next) && common.has(`${t.entity}@${t.start}`))
        const all = v.turns.filter((t) => t.entity !== me && t.start > start && (next === undefined || t.start < next))
        return { turn, bulbs, all, chains: (turn?.lines ?? []).map(chainOf).filter(Boolean) }
      })
      if (per.some((p) => !p.turn || p.chains.length === 0)) { bump(version, "no beam"); continue }
      // Tours du chef et des bulbes changés (contre A).
      per.forEach((p, j) => {
        if (j === 0) return
        const a = per[0].chains[0], b = p.chains[0]
        if (T1KEY(a.steps[0]) !== T1KEY(b.steps[0])) bump(version, `${names[j]} chief T1 changed`)
        if (a.steps[1] && b.steps[1] && `${a.steps[1].shot}>${a.steps[1].final} ${a.steps[1].items}` !== `${b.steps[1].shot}>${b.steps[1].final} ${b.steps[1].items}`) bump(version, `${names[j]} chief T2 changed`)
        const finals = (q) => new Map(q.bulbs.map((t) => [t.entity, chosenOf(t.lines)?.text ?? "none"]))
        const fa = finals(per[0]), fb = finals(p)
        for (const [id, text] of fb) { bump(version, `${names[j]} bulb turns`); if (fa.get(id) !== text) bump(version, `${names[j]} bulb turns changed`) }
      })
      per.forEach((p, j) => {
        for (const t of p.bulbs) {
          const c = t.lines.find((x) => x.startsWith("[Book] chosen")) ?? ""
          const heal = /ally heal:\S+>#\d+ ([\d.]+)/.exec(c); if (heal) { bump(version, `${names[j]} bulb heals`); bump(version, `${names[j]} bulb heal HP`, +heal[1]) }
          if (/ally protect:|support:helmet/.test(c)) bump(version, `${names[j]} bulb helmets`)
          if (/ dmg [1-9]/.test(c)) bump(version, `${names[j]} bulb shots`)
          for (const l of t.lines) { const m = /\[Bulb\] exit: chief .* final (\d+) on it \(-([\d.]+)\)/.exec(l); if (m && +m[2] > 0) { bump(version, `${names[j]} bulb final on closing cell`); bump(version, `${names[j]} bulb paid dmg`, +m[2]) } }
          for (const l of t.lines) if (/^\[Bulb\] exit: chief .* start \d+ on it \(-[1-9][\d.]*\), final \d+ off/.test(l)) bump(version, `${names[j]} bulb left closing cell`)
        }
      })
      if (next === undefined) continue
      const later = starts.get(next)
      const realFinal = later.pos.get(me)
      const mpMax = (() => { const h = per[0].turn.lines.find((l) => l.startsWith("[History]")); const m = /MP \d+\/(\d+)/.exec(h ?? ""); return m ? +m[1] : 0 })()
      per.forEach((p, j) => {
        const best = p.chains[0]
        if (best.steps.length < 2) return
        if (best.steps[0].final !== realFinal) { bump(version, `${names[j]} T1 final != real`); return }
        const others = [...later.alive].filter(([id, on]) => on && id !== me).map(([id]) => id)
        const bulbFinal = new Map()
        for (const id of others.filter((id) => owner.get(id) === me)) bulbFinal.set(id, later.pos.get(id))
        for (const t of p.all) { const c = chosenOf(t.lines); if (c && bulbFinal.has(t.entity)) bulbFinal.set(t.entity, c.final) }
        const wallsWithout = new Set(others.filter((id) => owner.get(id) !== me).map((id) => later.pos.get(id)))
        const wallsWith = new Set([...wallsWithout, ...bulbFinal.values()])
        const S = realFinal, t2 = best.steps[1]
        bump(version, `${names[j]} comparable`)
        if (!(t2.dmg > 0)) return
        bump(version, `${names[j]} T2 shoots`)
        if (!feasible(S, t2, wallsWithout, mpMax)) { bump(version, `${names[j]} T2 blocked by others`); return }
        if (feasible(S, t2, wallsWith, mpMax)) return
        bump(version, `${names[j]} (b) T2 route closed by bulbs`)
        let alt = 0
        for (const chain of p.chains) if (chain.steps.length > 1 && chain.steps[0].text === best.steps[0].text && feasible(S, chain.steps[1], wallsWith, mpMax)) alt = Math.max(alt, chain.steps[1].dmg)
        const lost = Math.max(0, t2.dmg - alt)
        if (lost > 0) { bump(version, `${names[j]} (c) turns with T2 dmg lost`); bump(version, `${names[j]} (c) T2 dmg lost`, lost) }
        examples.push(`${version} ${names[j]} ${r.id} T${p.turn.round} S ${S} T2 ${t2.text.slice(0, 70)} lost ${lost.toFixed(1)} bulbs@${[...bulbFinal.values()].join(",")}`)
      })
    }
  }
}
for (const v of Object.keys(stats)) console.log(v, JSON.stringify(Object.fromEntries(Object.entries(stats[v]).sort()), null, 1))
if (process.env.EX) console.log(examples.join("\n"))
