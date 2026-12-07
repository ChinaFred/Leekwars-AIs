// node build.mjs <repo> <cache> <ref...> : bâtit chaque commit dans le cache (buildOf du banc) et imprime son dossier dist.
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, cache, ...refs] = process.argv.slice(2)
process.chdir(repo)
const { buildOf } = await import(pathToFileURL(join(repo, "scripts/bench/bench.mjs")).href)
for (const ref of refs) console.log(ref, JSON.stringify(buildOf(ref, cache)))
