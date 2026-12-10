// Fiche 204 : tour d'un poireau d'un combat des fixtures rejoué par le dist du dépôt (aide des tests), lignes du livre.
// node --import <dépôt>/tests/helpers/reference-profiles.mjs probe339.mjs <dépôt> <combat> <poireau> <tour> [regex]
import { pathToFileURL } from "node:url"
const [repo, id, name, round, grep, changed] = process.argv.slice(2)
const { journalTurn } = await import(pathToFileURL(`${repo}/tests/helpers/journal-turn.mjs`).href)
const lines = journalTurn(id, name, Number(round), changed ? JSON.parse(changed) : {})
const re = new RegExp(grep || "^\\[Book\\] (beam|chosen|unchosen)")
for (const l of lines) if (re.test(l)) process.stdout.write(l.slice(0, 900) + "\n")
