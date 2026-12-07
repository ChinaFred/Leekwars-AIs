// usage : node printturn.mjs <helpers/journal-turn.mjs> <combat> <poireau> <tour> [regex]
import { pathToFileURL } from "node:url"
const [helper, id, name, round, filter] = process.argv.slice(2)
const { journalTurn } = await import(pathToFileURL(helper).href)
const pattern = new RegExp(filter ?? "^\\[Book\\] (beam|chosen|profile|summon|unchosen)|next summon|later")
for (const line of journalTurn(id, name, Number(round))) if (pattern.test(line)) process.stdout.write(line.slice(0, 900) + "\n")
