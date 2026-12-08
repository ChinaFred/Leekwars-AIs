// Copie instrumentée d'un build (banc de coût) : node instr.mjs <dépôt> <dist> <copie>
import { rmSync } from "node:fs"
import { pathToFileURL } from "node:url"
const [repo, from, to] = process.argv.slice(2)
const { instrumentBuild } = await import(pathToFileURL(`${repo}/scripts/bench/instrument.mjs`).href)
rmSync(to, { recursive: true, force: true })
console.log(`${instrumentBuild(from, to)} fichiers instrumentés : ${to}`)
