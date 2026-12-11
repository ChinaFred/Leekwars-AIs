const tree = process.argv[2]
const { journalTurn } = await import(tree + "/tests/helpers/journal-turn.mjs")
const lines = journalTurn("55627339", "GrosPoivreau", 3, { 1: "216>216 - summon:iced_bulb@182" })
for (const l of lines) if (/^\[Book\] (profile|ops|route|allies|chosen)|SEARCH CUT|COUPURE/.test(l)) process.stdout.write(l.slice(0, 300) + "\n")
