// node instr.mjs <dépôt> <build> <sortie> : copie instrumentée d'un build (scripts/bench/instrument.mjs), pour le compteur d'ops modélisé.
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, from, to] = process.argv.slice(2)
const { instrumentBuild } = await import(pathToFileURL(join(repo, "scripts/bench/instrument.mjs")).href)
console.log(instrumentBuild(from, to), "fichiers")
