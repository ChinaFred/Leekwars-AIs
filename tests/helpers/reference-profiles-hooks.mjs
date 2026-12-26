// Crochet de chargement des profils de référence, enregistré par `reference-profiles.mjs` (voir son en-tête).
const COMBATTANT = {
	attack: "ATTACK.principal", kill: "KILL.normal", defense: "DEFENSE.normal", shield: "SHIELD.inclus", selfHeal: "SELF_HEAL.accessoire",
	allyHeal: "ALLY_HEAL.accessoire", allyBoost: "ALLY_BOOST.accessoire", progress: "PROGRESS.normal", survival: "SURVIVAL.important"
}
const SOIGNEUR = { ...COMBATTANT, selfHeal: "SELF_HEAL.prioritaire", allyHeal: "ALLY_HEAL.prioritaire" }
const BOOSTER = { ...COMBATTANT, attack: "ATTACK.appoint", allyHeal: "ALLY_HEAL.prioritaire", allyBoost: "ALLY_BOOST.prioritaire" }
const TOURNOI = { ...COMBATTANT, allyHeal: "ALLY_HEAL.indifferent", allyBoost: "ALLY_BOOST.indifferent" }
const TOURELLE = { ...SOIGNEUR, allyBoost: "ALLY_BOOST.prioritaire", progress: "PROGRESS.aucun" }

export const REFERENCE_PROFILES = {
	Tourelle_Kassbi: TOURELLE, Tourelle_Kassbinette: TOURELLE,
	Kassbi_Book: COMBATTANT, GrosPoivreau_Book: COMBATTANT, Poireaujectile_Book: COMBATTANT, Opioleek_Book: COMBATTANT, Poireaudige_Book: COMBATTANT,
	Tournoi_Book: TOURNOI, TournoiAdaptatif_Book: TOURNOI,
	Poireautecteur_Book: SOIGNEUR, Alcoleek_Book: SOIGNEUR, Psykedeleek_Book: BOOSTER
}

const MAIN = new URL("../../dist/Main/", import.meta.url).pathname
const LITERAL = /const leekProfile = new LeekProfile\(\{([^}]*)\}\)/

/** Crochet `load` : profil de référence dans le module compilé d'une IA de `Main/`. */
export async function load(url, context, nextLoad) {
	const result = await nextLoad(url, context)
	if (!url.startsWith("file:")) return result
	const path = new URL(url).pathname
	if (!path.startsWith(MAIN) || !path.endsWith(".js")) return result
	const profile = REFERENCE_PROFILES[path.slice(MAIN.length, -3)]
	const source = String(result.source)
	const literal = LITERAL.exec(source)
	if (profile === undefined || literal === null) {
		throw new Error(`${path} : IA de Main/ sans profil de référence (tests/helpers/reference-profiles.mjs) ou sans littéral leekProfile`)
	}
	const body = Object.entries(profile).map(([key, level]) => `    ${key}: ${level}`).join(",\n")
	return { ...result, source: source.replace(literal[1], `\n${body}\n`) }
}
