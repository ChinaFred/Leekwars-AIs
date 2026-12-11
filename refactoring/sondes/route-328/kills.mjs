import { readFileSync } from "node:fs"
// Tours du chef (A contre D, mêmes tours) : retenu qui gagne (« win »/won) ou tue (« kill ») au tour joué, perdu ou gagné.
const tag = (line) => line === undefined ? "" : (/\bwin [\d.]+/.exec(line)?.[0] ?? "") + (/kill/.test(line) ? " kill" : "") + (/ won\b|wins the fight/.test(line) ? " won" : "")
let lost = 0, gained = 0, changed = 0; const ex = []
for (const file of process.argv.slice(2)) for (const r of JSON.parse(readFileSync(file, "utf8"))) {
  const [A, , D] = r.runs
  if (A.unplayable || D.unplayable) continue
  const dm = new Map(D.turns.filter((t) => t.entity === r.leek).map((t) => [t.start, t]))
  for (const a of A.turns.filter((t) => t.entity === r.leek)) {
    const d = dm.get(a.start); if (!d) continue
    const ca = a.lines.find((l) => l.startsWith("[Book] chosen")), cd = d.lines.find((l) => l.startsWith("[Book] chosen"))
    if (!ca || !cd || ca === cd) continue
    changed++
    const ta = tag(ca), td = tag(cd)
    if (ta && !td) { lost++; ex.push(`PERDU ${r.id} T${a.round} A:${ca.slice(15, 140)} | D:${cd.slice(15, 140)}`) }
    if (td && !ta) { gained++; ex.push(`GAGNÉ ${r.id} T${a.round} A:${ca.slice(15, 140)} | D:${cd.slice(15, 140)}`) }
  }
}
console.log({ changed, lost, gained }); console.log(ex.join("\n"))
