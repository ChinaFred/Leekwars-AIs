// Modèle de coût en opérations du banc (`ops.mjs`) : compteur, table des coûts officiels et facturation des fonctions natives.
// Total modélisé = opérations hôte + partie entière de (0,6 × événements JavaScript) (`PolyglotEntityAI.java` du moteur officiel ;
// contrat des fiches, section 8). Les opérations hôte sont :
// - chaque fonction du jeu appelée par l'IA, accesseur compris (`cell.x` = `getCellX`, `me.id` = `getEntity`), à son coût officiel
//   (`https://leekwars.com/api/function/get-all`, champ `operations`). Un coût de −1 veut dire « coût variable » (`getMessages`,
//   `getPathLength`…) : le modèle le compte 0. C'est le simulacre (`world.mjs`) qui dit quelle fonction chaque appel facture ;
// - les fonctions natives de tableau et de chaîne gardées par le moteur (`JS_CHARGE_GUARD`) : 1 opération par élément du tableau
//   pour `sort`, `fill`, `reverse`, `join`, `copyWithin`, `splice` ; du résultat pour `slice`, `concat`, `flat`, `Array.from`,
//   `JSON.stringify`, `repeat`, `padStart`, `padEnd` ;
// - une ligne de journal : `debug` (100) plus 1 par caractère. `console.log` est facturé comme `Debug.log` (supposé : le moteur
//   ne le dit pas).
// Les événements JavaScript viennent de la copie instrumentée du build (`instrument.mjs`, compteur `globalThis.__J.n`).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export const FUNCTIONS_URL = "https://leekwars.com/api/function/get-all"
export const JS_FACTOR = 0.6

/** Familles du détail : coordonnées, caractéristiques fixes des items, grille, lignes de vue, état, fonctions natives, journal. */
export const FAMILIES = ["coords", "items", "grid", "los", "state", "builtin", "log"]
const ITEM_FUNCTION = /^(getWeapon|getChip)(Cost|MinRange|MaxRange|Name|Area|LaunchType|MaxUses|Effects|Cooldown)$|NeedLos$|^getBulb(Chips|Stats)$/
export const BUILTIN = "(fonctions natives)"
export const LOG_CHARS = "(caractères du journal)"
export function familyOf(name) {
	if (name === "getCellX" || name === "getCellY") return "coords"
	if (ITEM_FUNCTION.test(name)) return "items"
	if (name === "isObstacle" || name === "getCellFromXY") return "grid"
	if (name === "lineOfSight") return "los"
	if (name === BUILTIN) return "builtin"
	if (name === "debug" || name === "debugC" || name === LOG_CHARS) return "log"
	return "state"
}

/** Table `nom → coût` : `<cacheDir>/functions.json`, sinon lue par GET puis gardée dans ce fichier (hors de Git). */
export async function loadCosts(cacheDir) {
	const file = join(cacheDir, "functions.json")
	if (!existsSync(file)) {
		let response
		try { response = await fetch(FUNCTIONS_URL) }
		catch (error) { throw new Error(`table des coûts absente du cache (${file}) et ${FUNCTIONS_URL} injoignable : ${error.message}`) }
		if (!response.ok) throw new Error(`${FUNCTIONS_URL} : réponse ${response.status}`)
		const { functions } = await response.json()
		mkdirSync(cacheDir, { recursive: true })
		writeFileSync(file, JSON.stringify(Object.fromEntries(functions.map((fn) => [fn.name, fn.operations]))))
	}
	return JSON.parse(readFileSync(file, "utf8"))
}

/**
 * Compteur d'un tour. `call(nom)` facture une fonction du jeu appelée par l'IA : seulement quand le compteur est actif (`active`,
 * pendant un tour de nos entités) et hors d'un autre appel (`depth` 0 : ce que le simulacre fait à l'intérieur d'un appel est natif
 * dans le moteur). Une fonction absente de la table est comptée 0 et listée dans `unknown`.
 */
export function createMeter(costs) {
	globalThis.__J ??= { n: 0 }
	const meter = {
		active: false, depth: 0, native: 0, js0: globalThis.__J.n, counts: new Map(), unknown: new Set(),
		/** Facture `ops` opérations au nom `name` (ligne de la famille de ce nom). */
		bill(name, ops) {
			if (!meter.active) return
			meter.native += ops
			const count = meter.counts.get(name)
			if (count === undefined) meter.counts.set(name, { calls: 1, ops })
			else { count.calls++; count.ops += ops }
		},
		/** `always` : facturé même pendant un autre appel (le prélude du moteur, `objects.js`, appelle aussi des fonctions du jeu). */
		call(name, always = false) {
			if (!meter.active || (meter.depth > 0 && !always)) return
			const cost = costs[name]
			if (cost === undefined) meter.unknown.add(name)
			meter.bill(name, Math.max(0, cost ?? 0))
		},
		/** Ligne de journal : `debug` ou `debugC`, plus 1 par caractère. */
		log(text, colored = false) {
			if (!meter.active || meter.depth > 0) return
			meter.call(colored ? "debugC" : "debug")
			meter.bill(LOG_CHARS, String(text).length)
		},
		js: () => globalThis.__J.n - meter.js0,
		total: () => meter.native + Math.floor(JS_FACTOR * meter.js()),
		/** Nouveau tour de poireau : tout repart de zéro. */
		reset() { meter.native = 0; meter.counts = new Map(); meter.js0 = globalThis.__J.n },
		/** Tour d'un bulbe : il garde les opérations hôte de son invocateur, ses instructions JavaScript repartent de zéro. */
		resetJs() { meter.js0 = globalThis.__J.n },
		/** État du compteur : total, part native, événements JavaScript, opérations natives par famille. */
		snapshot() {
			const families = Object.fromEntries(FAMILIES.map((family) => [family, 0]))
			for (const [name, { ops }] of meter.counts) families[familyOf(name)] += ops
			return { total: meter.total(), native: meter.native, js: meter.js(), families }
		}
	}
	return meter
}

/** Facture au compteur les fonctions natives gardées par le moteur (une fois par processus : les prototypes sont modifiés). */
export function installBuiltinCharges(meter) {
	const add = (n) => { if (meter.depth === 0 && n > 0) meter.bill(BUILTIN, n) }
	const byReceiver = (owner, name) => {
		const original = owner[name]
		Object.defineProperty(owner, name, { value: function (...args) { add(this?.length ?? 0); return Reflect.apply(original, this, args) }, writable: true, configurable: true })
	}
	const byResult = (owner, name) => {
		const original = owner[name]
		Object.defineProperty(owner, name, {
			value: function (...args) { const result = Reflect.apply(original, this, args); add(result?.length ?? 0); return result }, writable: true, configurable: true
		})
	}
	for (const name of ["sort", "fill", "reverse", "join", "copyWithin", "splice"]) byReceiver(Array.prototype, name)
	for (const name of ["slice", "concat", "flat"]) byResult(Array.prototype, name)
	byResult(Array, "from")
	byResult(JSON, "stringify")
	for (const name of ["repeat", "padStart", "padEnd"]) byResult(String.prototype, name)
}
