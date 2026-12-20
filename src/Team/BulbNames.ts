// @version:5.8
// file version: 2
/**
 * Noms des bulbes invoqués (demande de l'éleveur du 15 décembre 2026). `Me.summon(chip, cell, callback, name?)` prend un nom
 * (doc officielle `leekwars.d.ts` ; moteur leek-wars-generator `Bulb.create` : nom vide ignoré, coupé à `BULB_NAME_MAX` = 20
 * caractères ; sans nom, le bulbe porte celui de son modèle). Avant ce fichier, aucun nom n'était passé.
 * Liste : en combat d'équipe (`Fight.type` 2), celle de l'équipe « Les Poireaux Anonymes » ; sinon celle du poireau qui invoque, lue
 * par son NOM comme son récit (`Speeches.ts`, même ton) ; nom inconnu : celle de Kassbi.
 * Tour de liste (`nextBulbName`) : départ variable d'un combat à l'autre, puis un nom après l'autre, toute la liste avant de
 * reboucler ; un nom porté par un allié vivant est sauté (deux invocateurs d'une même équipe lisent la même liste).
 */
export const BULB_NAME_MAX = 20

/** Kassbi, prédateur du potager : ses bulbes sont ses en-cas. */
export const BULB_NAMES_KASSBI = ["Amuse-bouche", "Casse-croûte", "Petit Creux", "Croque-Bulbe", "Mise en Bouche", "Quatre-heures",
	"Rondelle", "Garniture", "Fringale", "Bouchée", "Dent Creuse", "Hors-d'œuvre", "Grignote", "Rab", "Fond de Marmite", "Dessert"]
/** Poireautecteur : la mangeaille et la fête. */
export const BULB_NAMES_POIREAUTECTEUR = ["Vol-au-vent", "Petit Four", "Pot-au-feu", "Vinaigrette", "Flan", "Sandwich", "Gougère",
	"Rillettes", "Cornichon", "Blanquette", "Raclette", "Tartiflette", "Brioche", "Mouillette", "Croûton", "Part de Tarte"]
/** Poireaujectile : la balistique. */
export const BULB_NAMES_POIREAUJECTILE = ["Douille", "Ricochet", "Plomb", "Chevrotine", "Lance-pierre", "Calibre", "Mire", "Gâchette",
	"Culasse", "Balle Perdue", "Noyau", "Cartouche", "Rafale", "Dans le Mille", "Recul", "Patate Chaude"]
/** GrosPoivreau : le colosse affamé, tout le reste est minuscule. */
export const BULB_NAMES_GROSPOIVREAU = ["Cure-dent", "Demi-portion", "Miette", "Poids Plume", "Grain de Poivre", "Crevette",
	"Moucheron", "Rase-mottes", "Petit Gabarit", "Minus", "Brindille", "Casse-dalle", "Microbe", "Éternuement", "Pigeon", "Crêpe"]
/** AIcoleek : la bibine et le comptoir. */
export const BULB_NAMES_ALCOLEEK = ["Glaçon", "Bouchon", "Tire-bouchon", "Petit Jaune", "Demi", "Gnôle", "Tord-boyaux", "Cacahuète",
	"Dernier Verre", "Pousse-café", "Rhum Arrangé", "Ardoise", "Gueule de Bois", "Tournée", "Pichet", "Sous-bock"]
/** PsyKeDiLeek : les visions. */
export const BULB_NAMES_PSYKEDELEEK = ["Spore", "Mirage", "Kaléidoscope", "Champi", "Buvard", "Hallu", "Éléphant Rose", "Fractale",
	"Lutin Fluo", "Arc-en-ciel", "Troisième Œil", "Flaque", "Écho", "Vortex", "Papillon Mou", "Double"]
/** Opioleek : le pavot et l'ordonnance. */
export const BULB_NAMES_OPIOLEEK = ["Pavot", "Gélule", "Cachet", "Ordonnance", "Posologie", "Coquelicot", "Sirop", "Comprimé",
	"Somnifère", "Marchand de Sable", "Abonnement", "Dose", "Goutte", "Flacon", "Oreiller", "Sieste"]
/** Poireaudige : l'école et les bons points. */
export const BULB_NAMES_POIREAUDIGE = ["Bon Point", "Image", "Cartable", "Taille-crayon", "Gomme", "Premier Rang", "Tableau d'Honneur",
	"Dictée", "Compas", "Règle Graduée", "Bulletin", "Récréation", "Cahier de Brouillon", "Petit Génie", "Médaille", "Sixième Sens"]
/** Équipe « Les Poireaux Anonymes » : le groupe de parole. */
export const BULB_NAMES_TEAM = ["Parrain", "Marraine", "Jour Un", "Rechute", "Bonjour Bulbe", "Abstinent", "Sevrage", "Jeton",
	"Douze Étapes", "Anonyme", "Thérapie", "Sobriété", "Promis J'arrête", "Dernière Fois", "Cercle", "Témoignage", "Tisane",
	"Chaise Pliante"]

/** Listes par nom de poireau en minuscules (noms réels du site compris), comme `LIFE_BY_NAME` de `Speeches.ts`. */
const NAMES_BY_LEEK: ReadonlyMap<string, readonly string[]> = new Map([
	["kassbi", BULB_NAMES_KASSBI],
	["poireautecteur", BULB_NAMES_POIREAUTECTEUR],
	["poireaujectile", BULB_NAMES_POIREAUJECTILE],
	["grospoivreau", BULB_NAMES_GROSPOIVREAU],
	["alcoleek", BULB_NAMES_ALCOLEEK],
	["aicoleek", BULB_NAMES_ALCOLEEK],
	["psykedeleek", BULB_NAMES_PSYKEDELEEK],
	["psykedileek", BULB_NAMES_PSYKEDELEEK],
	["opioleek", BULB_NAMES_OPIOLEEK],
	["poireaudige", BULB_NAMES_POIREAUDIGE]
])

/** `FIGHT_TYPE_TEAM` du moteur (`State.java`), en repli si `Fight.Type` est absent. */
const TEAM = 2

/** Liste du combat : celle de l'équipe en combat d'équipe, sinon celle du poireau (nom inconnu : Kassbi). */
export function bulbNamesOf(leekName: string, fightType: number | undefined, teamType: number = TEAM): readonly string[] {
	if (fightType === teamType) return BULB_NAMES_TEAM
	return NAMES_BY_LEEK.get(leekName.toLowerCase()) ?? BULB_NAMES_KASSBI
}

let list: readonly string[] | null = null
let next = 0

/** Remet le tour de liste à zéro (tests). */
export function resetBulbNames(): void {
	list = null
	next = 0
}

/**
 * Nom du prochain bulbe de `me`. Départ (à la première invocation, ou si la liste change) : PV + case + tour, modulo la taille,
 * pour ne pas ouvrir chaque combat par le même nom ; ensuite l'indice avance d'un nom par appel, même si l'invocation échoue.
 */
export function nextBulbName(me: Me): string {
	const names = bulbNamesOf(me.name, Fight.type, Fight.Type?.TEAM ?? TEAM)
	if (list !== names) {
		list = names
		next = Math.abs(Math.trunc(me.life + 7 * me.cell.x + 13 * me.cell.y + Fight.turn)) % names.length
	}
	const taken = new Set<string>()
	if (typeof Fight.getAllies === "function") for (const ally of Fight.getAllies()) if (ally.life > 0) taken.add(ally.name)
	for (let tries = 0; tries < names.length; tries++) {
		const name = names[next++ % names.length]
		if (!taken.has(name)) return name
	}
	return names[next++ % names.length]
}
