// Paliers des entraves et des buffs de PT et de PM : magie (entraves) ou science (buffs) qu'il faut pour ôter ou donner 1, 2, 3… points.
// Écrit `docs/paliers-entraves-et-buffs.md` depuis le catalogue du jeu figé (`catalogue-du-jeu.json`). `npm run paliers` le régénère ;
// un test refuse un document qui ne suit plus le catalogue.
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const CATALOGUE_FILE = join(here, "catalogue-du-jeu.json")
export const DOC_FILE = join(here, "..", "..", "docs", "paliers-entraves-et-buffs.md")

/** Caractéristique la plus haute qu'un poireau peut avoir dans une stat (niveau 301). */
export const STAT_MAX = 960
const CRITICAL = 1.3
const AREA_STEP = 0.2
/** Distance la plus grande touchée par chaque zone d'effet du jeu (`area`) : point, laser, cercles 1 à 3, croix 2 et 3. */
const AREA_REACH = { 1: 0, 2: 0, 3: 1, 4: 2, 5: 3, 6: 2, 7: 3 }

/** Effets suivis : entraves (magie) et buffs (science) de PT et de PM. */
const EFFECTS = {
	18: { label: "entrave de PT", stat: "magie", unit: "PT" },
	17: { label: "entrave de PM", stat: "magie", unit: "PM" },
	8: { label: "buff de PT", stat: "science", unit: "PT" },
	7: { label: "buff de PM", stat: "science", unit: "PM" }
}

const NAMES = {
	katana: "Katana", axe: "Hache", plutonium_bazooka: "Bazooka au plutonium", firework: "Feu d'artifice",
	slow_down: "Ralentissement", ball_and_chain: "Boulet", tranquilizer: "Tranquillisant", soporific: "Somnifère",
	acceleration: "Accélération", seven_league_boots: "Bottes de sept lieues", rage: "Rage", whip: "Fouet"
}

const num = (value) => String(value).replace(".", ",")

/** Plus petite stat (0 à STAT_MAX) où `base × (1 + stat / 100) × facteur` atteint `k - 0,5`, donc s'arrondit à `k` au moins ; null au-delà. */
function statFor(base, factor, k) {
	const need = (k - 0.5) / (base * factor)
	const stat = Math.max(0, Math.ceil(100 * (need - 1) - 1e-9))
	return stat <= STAT_MAX ? stat : null
}

/** Cellule d'un palier : stat où `k` devient possible / stat où au moins `k` est sûr. */
function cell(min, max, factor, k) {
	const possible = statFor(max, factor, k)
	if (possible === null) return null
	const sure = statFor(min, factor, k)
	return `${possible} / ${sure === null ? "—" : sure}`
}

function rows(min, max, reach) {
	const cases = []
	for (let distance = 0; distance <= reach; distance++) {
		const area = 1 - AREA_STEP * distance
		const where = distance === 0 ? "Cible au centre" : `Zone, distance ${distance}`
		cases.push([`${where}, sans critique`, area], [`${where}, critique`, area * CRITICAL])
	}
	const top = Math.round(max * (1 + STAT_MAX / 100) * CRITICAL)
	return cases.map(([label, factor]) => [label, ...Array.from({ length: top }, (_, i) => cell(min, max, factor, i + 1))])
}

function table(item, effect) {
	const kind = EFFECTS[effect.id]
	const min = effect.value1
	const max = Math.round((effect.value1 + effect.value2) * 1000) / 1000
	const body = rows(min, max, AREA_REACH[item.area] ?? 0)
	const width = Math.max(...body.map((row) => row.findLastIndex((value) => value !== null)))
	const lines = [
		`### ${NAMES[item.name] ?? item.name}`,
		"",
		`${kind.label[0].toUpperCase()}${kind.label.slice(1)} : de ${num(min)} à ${num(max)} ${kind.unit}, multipliés par (1 + ${kind.stat} / 100) ; ` +
			`${item.level ? `niveau ${item.level}, ` : ""}${item.cost} PT${effect.modifiers & 1 ? ", cumulable" : ", non cumulable"}, ${effect.turns} tour${effect.turns > 1 ? "s" : ""}.`,
		"",
		`| Cas | ${Array.from({ length: width }, (_, i) => `${i + 1} ${kind.unit}`).join(" | ")} |`,
		`|---|${"---|".repeat(width)}`
	]
	for (const [label, ...cells] of body) lines.push(`| ${label} | ${cells.slice(0, width).map((value) => value ?? "—").join(" | ")} |`)
	return lines
}

export function render(catalogue) {
	const items = [...catalogue.weapons, ...catalogue.chips]
	const sections = []
	for (const id of [18, 17, 8, 7]) {
		for (const item of items) {
			const effect = item.effects.find((candidate) => candidate.id === id)
			if (effect && NAMES[item.name]) sections.push(...table(item, effect), "")
		}
	}
	return [
		"# Paliers des entraves et des buffs de PT et de PM",
		"",
		"Le jeu décrit une entrave ou un buff par une fourchette, par exemple « ôte de 0,3 à 0,4 PT ». Ce document dit combien de magie ou de science il faut pour ôter ou donner vraiment 1, 2, 3 points. Les valeurs sont tirées du catalogue des armes et des puces que le jeu publie (`scripts/compat/catalogue-du-jeu.json`) ; `npm run paliers` régénère ce document.",
		"",
		"## Comment le jeu calcule",
		"",
		"- Le jeu tire un nombre au hasard, uniformément, dans la fourchette de l'objet. Il le multiplie par (1 + stat / 100), puis par 1,3 en cas de coup critique, puis par le facteur de zone. Il arrondit enfin à l'entier le plus proche : 0,5 donne 1.",
		"- La stat est la **magie** du lanceur pour une entrave (puces violettes et armes qui entravent) et sa **science** pour un buff (puces bleues).",
		"- Le facteur de zone vaut 1 sur la case visée, puis perd 0,2 par case de distance : 0,8 à une case, 0,6 à deux, 0,4 à trois.",
		`- Une stat ne dépasse pas ${STAT_MAX} (niveau 301). Une valeur au-delà est marquée « — ».`,
		"- Les buffs à valeur fixe (Bottes ailées, Bottes en cuir, Adrénaline, Motivation, Affranchissement) ne dépendent d'aucune stat : ils ne sont pas dans ce document.",
		"",
		"## Lire un tableau",
		"",
		"Chaque case donne deux stats : « possible dès / sûr dès ». La première est la stat à partir de laquelle un bon tirage atteint ce nombre de points. La seconde est la stat à partir de laquelle même le plus mauvais tirage l'atteint. Entre les deux, le résultat dépend du tirage ; au milieu, les deux valeurs sont à peu près équiprobables.",
		"",
		"Exemple : le Ralentissement sur la cible, sans critique, affiche « 25 / 67 » pour 1 PM. Sous 25 de magie, il n'ôte rien. De 25 à 67, il ôte 0 ou 1 PM selon le tirage. À partir de 67, il ôte au moins 1 PM.",
		"",
		"## Tableaux",
		"",
		...sections
	].join("\n").replace(/\n+$/, "\n")
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	writeFileSync(DOC_FILE, render(JSON.parse(readFileSync(CATALOGUE_FILE, "utf8"))))
	console.log(`Écrit : ${DOC_FILE}`)
}
