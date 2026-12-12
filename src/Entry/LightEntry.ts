// @version:5.8
// file version: 2

/**
 * Corps commun des entrées légères `Entry/<Nom>.ts` : AUCUN import statique ici non plus (ce fichier est chargé avant le combat avec
 * l'entrée). Raison d'être : dès qu'un fichier du compte nomme un hook du jeu, le moteur charge l'entrée de chaque poireau et ses imports
 * statiques AVANT le combat, sous 5 s et sans opérations pour payer ce chargement (coupures des versions 49 et 50) ; le livre
 * (`Main/<Nom>_Book.ts`) est donc chargé au premier tour par un import dynamique, dont la suite se joue dans le même tour.
 *
 * Mémoire des mages, par poireau : registre `mages` (ids de poireaux séparés par des virgules), plus les entrées de type M de l'ancien
 * registre `foes` (version 50, lu seulement). Au tour 1, caractéristiques lisibles : tout poireau ennemi de magie ≥ 150 y entre. Au combat
 * suivant contre lui, le hook enfile l'équipement `Anti_Mage_<mon nom>` créé sur le site, sans ses caractéristiques (aucune potion) ;
 * équipement absent : refus du jeu, l'équipement porté reste. Lignes de journal, émises une fois le logger chargé : `[Loadout] …`, `[Mages] …`.
 * Version 57 : plus aucune entrée ne déclare de hook (une IA coupée au chargement, combat 55755635) ; `applyMageLoadout` reste, sans appelant.
 */

const MAGE_MAGIC_MIN = 150
const MAGES_REGISTER = "mages"
const FOES_REGISTER = "foes"
const REGISTER_MAX = 4800
const LOADOUT_PREFIX = "Anti_Mage_"

interface Loaded {
	turn: () => void
	say: (text: string) => void
}

let loaded: Loaded | null = null
let loading = false
let noted = false
const pending: string[] = []

function registerText(name: string): string {
	const value = Registers.get(name)
	return typeof value === "string" ? value : ""
}

function enemyLeeks(): Entity[] {
	return Fight.getEnemies().filter((entity) => entity.summoned !== true && typeof entity.leekID === "number" && entity.leekID > 0)
}

function isKnownMage(id: number, mages: string, foes: string): boolean {
	return `,${mages},`.includes(`,${id},`) || new RegExp(`(^|[^0-9])${id}:M:`).test(foes)
}

/** Hook du jeu, avant le tour 1 : caractéristiques, armes et puces des ennemis masquées ; nom et id de poireau lisibles. Ne lève jamais. */
export function applyMageLoadout(): void {
	try {
		const mages = registerText(MAGES_REGISTER)
		const foes = registerText(FOES_REGISTER)
		if (mages === "" && foes === "") return
		const mage = enemyLeeks().find((entity) => isKnownMage(entity.leekID as number, mages, foes))
		if (mage === undefined) return
		const me = Fight.me
		const loadout = LOADOUT_PREFIX + me.name
		const applied = typeof me.setLoadout === "function" && me.setLoadout(loadout, false) === true
		pending.push(`[Loadout] ${loadout}: ${mage.name} known -> ${applied ? "applied" : "refused"}`)
	} catch (error) {
		pending.push(`[Loadout] error: ${String(error)}`)
	}
}

/** Tour 1, une fois : ajoute au registre `mages` les poireaux ennemis de magie ≥ 150 qui n'y sont pas. Ne lève jamais. */
function noteMages(): void {
	try {
		const before = registerText(MAGES_REGISTER)
		const ids = before === "" ? [] : before.split(",")
		for (const entity of enemyLeeks()) {
			const id = String(entity.leekID)
			if (typeof entity.magic !== "number" || entity.magic < MAGE_MAGIC_MIN || ids.includes(id)) continue
			ids.push(id)
			pending.push(`[Mages] +${entity.name}`)
		}
		let text = ids.join(",")
		while (text.length > REGISTER_MAX && ids.length > 1) {
			ids.shift()
			text = ids.join(",")
		}
		if (text !== before && Registers.set(MAGES_REGISTER, text) === false) pending.push("[Mages] register write refused")
	} catch (error) {
		pending.push(`[Mages] error: ${String(error)}`)
	}
}

function play(book: Loaded): void {
	if (!noted) {
		noted = true
		noteMages()
	}
	book.turn()
	while (pending.length > 0) book.say(pending.shift() as string)
}

/**
 * Tour du poireau. `loadBook` : l'import dynamique du livre du poireau, écrit en clair dans son entrée (`import("../Main/<Nom>_Book.js")`,
 * que le moteur transpile d'avance). Au premier appel, charge le livre puis joue le tour dans la suite de l'import.
 */
export function playTurn(loadBook: () => Promise<{ turn: () => void }>): void {
	if (loaded !== null) {
		play(loaded)
		return
	}
	if (loading) return
	loading = true
	void loadBook()
		.then((book) =>
			// Le logger est déjà chargé par le livre : ce second import ne relit rien.
			import("../Toolbox/Logger.js").then((logger) => {
				loaded = { turn: book.turn, say: (text) => logger.log(text, logger.LOG_CONTEXT.SYSTEM, { essential: true }) }
				play(loaded)
			})
		)
		.catch((error: unknown) => {
			// Chargement échoué : le tour suivant réessaie, et le jeu rapporte l'erreur relancée.
			loading = false
			throw error
		})
}
