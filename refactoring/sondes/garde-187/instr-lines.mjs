// Copie instrumentée par ligne (compteur __L[site], site = fichier × 100000 + ligne du dist) : node instr-lines.mjs <dist> <copie>
import { rmSync } from "node:fs"
const [from, to] = process.argv.slice(2)
const { instrumentBuild } = await import(new URL("./instrument-lines.mjs", import.meta.url).href)
rmSync(to, { recursive: true, force: true })
console.log(`${instrumentBuild(from, to)} fichiers instrumentés par ligne : ${to}`)
