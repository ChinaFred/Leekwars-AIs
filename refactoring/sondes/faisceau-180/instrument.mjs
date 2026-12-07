// Copie instrumentée (banc de coût) d'un build : node instrument.mjs <dist> <sortie>
import { writeFileSync } from "node:fs"
import { join } from "node:path"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_6128c334-f81-1"
const { instrumentBuild } = await import(`${REPO}/scripts/bench/instrument.mjs`)
const [from, to] = process.argv.slice(2)
instrumentBuild(from, join(to, "dist"))
writeFileSync(join(to, "package.json"), JSON.stringify({ type: "module" }))
console.log(`instrumenté : ${join(to, "dist")}`)
