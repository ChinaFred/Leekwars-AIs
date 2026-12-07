// node instrument.mjs <repo> <from dist> <to dir>
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, from, to] = process.argv.slice(2)
const { instrumentBuild } = await import(pathToFileURL(join(repo, "scripts/bench/instrument.mjs")).href)
instrumentBuild(from, to)
