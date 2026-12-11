// Tours du chef où le tour 1 change (A contre D) : contexte (allies block de D), dégâts du tour 1 et du tour 2 prévus.
import { readFileSync } from "node:fs"
const GROUP = /\[(\d+)>(\d+) ([^\]]*)\]/g
const chain = (line) => { const m = /^\[Book\] beam (-?[\d.]+): (.*)$/.exec(line); if (!m) return null
  return [...m[2].matchAll(GROUP)].map((g) => ({ shot: +g[1], final: +g[2], items: g[3].split(" dmg ")[0].replace(/ bulb [\d.]+ \([^)]*\)/, ""), dmg: +(/\bdmg ([\d.]+)/.exec(g[3])?.[1] ?? 0) })) }
const out = { t1: 0, t1Block: 0, t1NoBlock: 0, t2: 0, t2Block: 0, t2NoBlock: 0, turnsBlock: 0, turns: 0, dT1: 0, dT2: 0, t1dmgUp: 0, t1dmgDown: 0 }
const rows = []
for (const file of process.argv.slice(2)) for (const r of JSON.parse(readFileSync(file, "utf8"))) {
  const [A, , D] = r.runs
  if (A.unplayable || D.unplayable) continue
  const dm = new Map(D.turns.filter((t) => t.entity === r.leek).map((t) => [t.start, t]))
  for (const a of A.turns.filter((t) => t.entity === r.leek)) {
    const d = dm.get(a.start); if (!d) continue
    const ca = a.lines.map(chain).find(Boolean), cd = d.lines.map(chain).find(Boolean); if (!ca || !cd) continue
    const block = d.lines.find((l) => l.startsWith("[Book] allies block"))
    const bulbsNear = block !== undefined
    out.turns++; if (bulbsNear) out.turnsBlock++
    const k1 = (c) => `${c[0].shot}>${c[0].final} ${c[0].items}`
    if (k1(ca) !== k1(cd)) {
      out.t1++; bulbsNear ? out.t1Block++ : out.t1NoBlock++
      out.dT1 += cd[0].dmg - ca[0].dmg; if (cd[0].dmg > ca[0].dmg) out.t1dmgUp++; if (cd[0].dmg < ca[0].dmg) out.t1dmgDown++
      out.dT2 += (cd[1]?.dmg ?? 0) - (ca[1]?.dmg ?? 0)
      rows.push(`${r.id} T${a.round} block=${bulbsNear ? block.replace(/^\[Book\] allies block: /, "") : "-"} A ${k1(ca)} d${ca[0].dmg}/${ca[1]?.dmg ?? 0} | D ${k1(cd)} d${cd[0].dmg}/${cd[1]?.dmg ?? 0}`)
    } else if (ca[1] && cd[1] && `${ca[1].shot}>${ca[1].final} ${ca[1].items}` !== `${cd[1].shot}>${cd[1].final} ${cd[1].items}`) { out.t2++; bulbsNear ? out.t2Block++ : out.t2NoBlock++ }
  }
}
console.log(JSON.stringify(out))
if (process.env.EX) console.log(rows.join("\n"))
