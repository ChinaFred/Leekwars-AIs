const tree = process.argv[2]
const { journalTurn, chosenOf } = await import(tree + "/tests/helpers/journal-turn.mjs")
const lines = journalTurn("55627339", "GrosPoivreau", 4, { 1: "216>216 - summon:iced_bulb@182", 3: "132>60 iceberg* leap:jump@182>131" })
process.stdout.write(chosenOf(lines) + "\n")
for (const l of lines) if (/^\[Book\] (beam|allies|route)/.test(l)) process.stdout.write(l.slice(0, 260) + "\n")
