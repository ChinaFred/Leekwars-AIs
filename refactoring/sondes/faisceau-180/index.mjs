// Index des combats : id, version (journal), test, date.   node index.mjs <sortie.json>
import { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const ROOT = process.env.KASSBI_FIGHTS
const out = []
for (const id of readdirSync(ROOT).filter((n) => /^\d+$/.test(n)).sort()) {
	const dir = join(ROOT, id)
	if (!existsSync(join(dir, "meta.json"))) continue
	const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"))
	let version = null, num = null
	if (existsSync(join(dir, "logs.json"))) {
		const text = readFileSync(join(dir, "logs.json"), "utf8")
		const m = /Version : (\d+) \(([0-9a-f]{7,40})\)/.exec(text) ?? /Version : (\S+?)"/.exec(text)
		if (m) { if (m[2]) { num = Number(m[1]); version = m[2] } else version = m[1] }
	}
	out.push({ id, version, num, test: meta.test === true, date: meta.date ?? null })
}
writeFileSync(process.argv[2], JSON.stringify(out))
const by = {}
for (const f of out) { if (f.version === null) continue; const k = `${f.num}:${f.version}:${f.test ? "test" : "classe"}`; by[k] = (by[k] ?? 0) + 1 }
console.log(Object.entries(by).sort().map(([k, v]) => `${k} ${v}`).join("\n"))
