// Longueur (unités JS) de chaque ligne d'un fichier texte : node len.mjs <fichier>
import { readFileSync } from "node:fs"
for (const line of readFileSync(process.argv[2], "utf8").split("\n")) if (line) console.log(line.length, line.slice(0, 70))
