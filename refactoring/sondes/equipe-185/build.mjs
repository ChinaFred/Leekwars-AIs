// Compile des commits dans le cache du banc (scripts/bench/bench.mjs, buildOf), hors du dépôt.
// node build.mjs <dépôt> <cache> <ref>...
import { pathToFileURL } from "node:url"
const [repo, cache, ...refs] = process.argv.slice(2)
const bench = await import(pathToFileURL(`${repo}/scripts/bench/bench.mjs`).href)
for (const ref of refs) console.log(ref, JSON.stringify(bench.buildOf(ref, cache)))
