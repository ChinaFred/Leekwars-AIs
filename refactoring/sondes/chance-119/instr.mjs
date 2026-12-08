// Copie instrumentée d'un build (banc de coût) : node instr.mjs <dist> <copie>
import { rmSync } from "node:fs"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_d0ec223c-ac2-1"
const { instrumentBuild } = await import(pathToFileURL(`${REPO}/scripts/bench/instrument.mjs`).href)
const [from, to] = process.argv.slice(2)
rmSync(to, { recursive: true, force: true })
console.log(`${instrumentBuild(from, to)} fichiers instrumentés : ${to}`)
