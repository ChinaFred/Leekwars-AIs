// @version:5.8
// file version: 1
import { isChest, isSummon, isTurret } from "../Classes/Context/Targets.js"
import { reportError } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Équipement contre les mages, choisi avant le combat (`beforeFight()` des fichiers de `Main/`) d'après une mémoire tenue entre les combats.
 * Pendant `beforeFight()`, le moteur masque les caractéristiques, armes, puces et effets des autres entités (leek-wars-generator,
 * `EntityClass.resolveStatTarget` : null) ; nom, niveau, type et id de poireau restent lisibles. Un mage ne se reconnaît donc qu'à son id,
 * noté au premier tour d'un combat précédent (`noteMages`) dans un registre du jeu (persistant par poireau : clé de 100 caractères au
 * plus, valeur de 5 000 au plus). Limite : le premier combat contre un mage inconnu se joue avec l'équipement porté.
 */

/** Magie à partir de laquelle un poireau ennemi est noté comme mage. */
export const MAGE_MAGIC_MIN = 150
/** Registre des mages connus : ids de poireau séparés par des virgules, du plus ancien au plus récent, sans doublon. */
export const MAGES_REGISTER = "mages"
/** Préfixe du nom, sur le site, de l'équipement enfilé contre un mage connu : suivi du nom du poireau (`Anti_Mage_Kassbi`). */
export const MAGE_LOADOUT_PREFIX = "Anti_Mage_"

/** Nom exact (casse comprise) de l'équipement contre les mages de ce poireau : un équipement par poireau, créé par l'éleveur. */
export function mageLoadoutName(leekName: string): string {
	return MAGE_LOADOUT_PREFIX + leekName
}
/** Longueur maximale écrite dans le registre (le jeu en accepte 5 000) : au-delà, les ids les plus anciens sortent. */
export const MAGES_REGISTER_MAX = 4800

const FILE = "src/Brain/MageLoadout.ts"

/** Poireau ennemi vu par la mémoire des mages. `leekId` null : inconnu (combat anonyme) ; `magic` null : masquée (`beforeFight()`). */
export interface EnemyLeek {
	readonly leekId: number | null
	readonly magic: number | null
	readonly name: string
}

function validId(id: number | null): id is number {
	return typeof id === "number" && Number.isInteger(id) && id > 0
}

/** Vrai si l'id est dans la valeur du registre (recherche dans la chaîne, sans la découper : coût constant en instructions). */
function listed(value: string, id: number): boolean {
	return `,${value},`.includes(`,${id},`)
}

/** Valeur lue dans le registre, ramenée à une chaîne : un registre absent ou illisible vaut la liste vide. */
function registerText(value: unknown): string {
	return typeof value === "string" ? value : ""
}

/** Premier ennemi dont l'id est dans le registre des mages, null sinon : décision de `beforeFight()`. */
export function knownMage(value: unknown, enemies: readonly EnemyLeek[]): EnemyLeek | null {
	const text = registerText(value)
	if (text === "") return null
	for (const enemy of enemies) {
		if (validId(enemy.leekId) && listed(text, enemy.leekId)) return enemy
	}
	return null
}

/**
 * Registre des mages après la lecture des ennemis du premier tour : un ennemi d'id connu et de magie ≥ `MAGE_MAGIC_MIN` y entre (en
 * queue, sans doublon), un ennemi déjà noté dont la magie est passée dessous en sort (il a changé de build) ; magie illisible : rien.
 * Au-delà de `MAGES_REGISTER_MAX` caractères, les ids les plus anciens (en tête) sortent. `value` rendue telle quelle si rien ne change.
 */
export function updateMages(value: unknown, enemies: readonly EnemyLeek[]): { value: string; added: EnemyLeek[]; removed: EnemyLeek[] } {
	const text = registerText(value)
	const added: EnemyLeek[] = []
	const removed: EnemyLeek[] = []
	const addedIds = new Set<number>()
	const removedIds = new Set<string>()
	for (const enemy of enemies) {
		const id = enemy.leekId
		if (!validId(id) || typeof enemy.magic !== "number" || !Number.isFinite(enemy.magic)) continue
		const known = listed(text, id)
		if (enemy.magic >= MAGE_MAGIC_MIN && !known && !addedIds.has(id)) {
			addedIds.add(id)
			added.push(enemy)
		} else if (enemy.magic < MAGE_MAGIC_MIN && known && !removedIds.has(String(id))) {
			removedIds.add(String(id))
			removed.push(enemy)
		}
	}
	if (added.length === 0 && removed.length === 0) return { value: text, added, removed }
	// Le registre n'est découpé que s'il change : ids valides seulement, sans doublon, dans l'ordre d'entrée.
	const ids: string[] = []
	const seen = new Set<string>()
	for (const token of text.split(",")) {
		if (!/^\d+$/.test(token) || seen.has(token) || removedIds.has(token)) continue
		seen.add(token)
		ids.push(token)
	}
	for (const id of addedIds) ids.push(String(id))
	let next = ids.join(",")
	let first = 0
	let length = next.length
	while (length > MAGES_REGISTER_MAX && first < ids.length - 1) {
		length -= (ids[first] as string).length + 1
		first++
	}
	if (first > 0) next = ids.slice(first).join(",")
	return { value: next, added, removed }
}

/** Poireaux parmi ces entités (ni invocation, ni tourelle, ni coffre), avec leur id de poireau et leur magie telle que le moteur la donne. */
export function enemyLeeks(entities: readonly Entity[]): EnemyLeek[] {
	const leeks: EnemyLeek[] = []
	for (const entity of entities) {
		if (isSummon(entity) || isTurret(entity) || isChest(entity) || entity.summoned === true) continue
		leeks.push({ leekId: entity.leekID ?? null, magic: entity.magic ?? null, name: entity.name })
	}
	return leeks
}

/**
 * Corps de `beforeFight()` : si un poireau ennemi est dans le registre des mages, enfile l'équipement `mageLoadoutName(mon nom)`, toujours sans ses
 * caractéristiques (`changeStats` faux : aucune potion consommée). Sinon aucun appel : l'équipement porté reste. `setLoadout` rend faux
 * quand l'équipement n'existe pas sur le site : rien d'autre n'est tenté. Ne lève jamais (une exception est journalisée, l'équipement porté
 * reste). Coût pris sur le budget du tour 1 : une lecture de registre ; puis, seulement si le registre n'est pas vide, id, magie (masquée) et nom
 * de chaque ennemi.
 */
export function applyMageLoadout(): void {
	try {
		if (typeof Registers === "undefined" || typeof Fight === "undefined") return
		const value = Registers.get(MAGES_REGISTER)
		if (typeof value !== "string" || value === "") return
		const mage = knownMage(value, enemyLeeks(Fight.getEnemies()))
		if (mage === null) return
		const me = Fight.me
		const loadout = mageLoadoutName(me.name)
		const applied = typeof me.setLoadout === "function" && me.setLoadout(loadout, false) === true
		log(`[Loadout] ${loadout}: ${mage.name} known -> ${applied ? "applied" : "refused"}`, LOG_CONTEXT.SYSTEM)
	} catch (error) {
		reportError(FILE, "applyMageLoadout", error)
	}
}

/**
 * Premier tour d'un poireau (`BookTurn.ts`, une fois par combat), caractéristiques lisibles : met à jour le registre des mages
 * (`updateMages`) et ne l'écrit que s'il change. Ne lève jamais (une exception est journalisée) ; aucune décision de jeu n'en dépend.
 */
export function noteMages(): void {
	try {
		if (typeof Registers === "undefined") return
		const before = Registers.get(MAGES_REGISTER)
		const update = updateMages(before, enemyLeeks(Fight.getEnemies()))
		if (update.added.length === 0 && update.removed.length === 0) return
		// Liste vidée : le registre est supprimé plutôt qu'écrit vide.
		const written = update.value === "" ? Registers.delete(MAGES_REGISTER) : Registers.set(MAGES_REGISTER, update.value)
		const changes = [
			...update.added.map((enemy) => `+${enemy.name} (magic ${enemy.magic})`),
			...update.removed.map((enemy) => `-${enemy.name}`)
		].join(" ")
		log(`[Loadout] mages register: ${changes}${written === false ? " (write refused)" : ""}`, LOG_CONTEXT.SYSTEM)
	} catch (error) {
		reportError(FILE, "noteMages", error)
	}
}
