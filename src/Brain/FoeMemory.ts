// @version:5.8
// file version: 1
import { isChest, isSummon, isTurret } from "../Classes/Context/Targets.js"
import { reportError } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT, setBulbTurnLogging } from "../Toolbox/Logger.js"

/**
 * Mémoire des adversaires, tenue entre les combats dans un registre du jeu (persistant par poireau : clé de 100 caractères au plus,
 * valeur de 5 000 au plus) : pour chaque poireau ennemi croisé, son type et les résultats contre lui. Trois moments :
 * - tour 1 d'un poireau (`noteFoes`, `BookTurn.ts`), caractéristiques lisibles : le type de chaque poireau ennemi est noté ;
 * - `beforeFight()` (`applyFoeLoadout`) : le moteur y masque caractéristiques, armes, puces et effets des autres (leek-wars-generator,
 *   `EntityClass.resolveStatTarget` : null) ; nom, niveau et id de poireau restent lisibles. Un mage ne se reconnaît donc qu'à son id,
 *   noté à un combat précédent : contre lui, l'équipement `Anti_Mage_<mon nom>` est enfilé. Limite : le premier combat contre un
 *   mage inconnu se joue avec l'équipement porté ;
 * - `afterFight()` (`recordFightResult`) : le résultat du combat est compté pour chaque poireau ennemi noté.
 * Seul le type M agit sur le jeu (équipement) ; le reste est de l'observation.
 */

/** Magie à partir de laquelle un poireau ennemi est noté mage (M) : le seul seuil qui agit sur le jeu (équipement anti-mage). */
export const MAGE_MAGIC_MIN = 150
/** Sagesse à partir de laquelle un non-mage est noté soigneur (S). Seuil d'observation, sans effet sur le jeu hors M. */
export const HEALER_WISDOM_MIN = 200
/** Résistance à partir de laquelle un poireau ni mage ni soigneur est noté tank (T). Seuil d'observation, sans effet sur le jeu hors M. */
export const TANK_RESISTANCE_MIN = 200
/**
 * Registre des adversaires : entrées `id:T:v.d.n:v.d.n` séparées par des virgules, de la plus anciennement vue à la plus récemment vue.
 * `id` : id de poireau ; `T` : type (`FoeType`) ; 1er triplet : victoires.défaites.nuls avec mon équipement porté ; 2e : avec l'équipement
 * anti-mage appliqué.
 */
export const FOES_REGISTER = "foes"
/** Longueur maximale écrite dans le registre (le jeu en accepte 5 000) : au-delà, les entrées les plus anciennes sortent. */
export const FOES_REGISTER_MAX = 4800
/** Plafond de chaque compteur de résultats. */
export const FOE_COUNT_MAX = 99
/** Ancien registre (ids de mages séparés par des virgules) : lu tant que `FOES_REGISTER` est absent, repris puis supprimé par `noteFoes`. */
export const MAGES_REGISTER = "mages"
/** Préfixe du nom, sur le site, de l'équipement enfilé contre un mage connu : suivi du nom du poireau (`Anti_Mage_Kassbi`). */
export const MAGE_LOADOUT_PREFIX = "Anti_Mage_"

/** Nom exact (casse comprise) de l'équipement contre les mages de ce poireau : un équipement par poireau, créé par l'éleveur. */
export function mageLoadoutName(leekName: string): string {
	return MAGE_LOADOUT_PREFIX + leekName
}

const FILE = "src/Brain/FoeMemory.ts"

/** Type d'un poireau ennemi : M mage, S soigneur, T tank, F force ou autre. */
export type FoeType = "M" | "S" | "T" | "F"
/** Résultat d'un combat pour mon camp : victoire, défaite, nul. */
export type FightResult = "V" | "D" | "N"
/** Victoires, défaites, nuls. */
export type Tally = readonly [number, number, number]

/** Entrée du registre : un poireau ennemi, son type à la dernière rencontre, les résultats par équipement joué. */
export interface FoeEntry {
	readonly id: number
	readonly type: FoeType
	readonly normal: Tally
	readonly antiMage: Tally
}

/** Poireau ennemi du combat. `leekId` null : inconnu (combat anonyme). */
export interface EnemyLeek {
	readonly leekId: number | null
	readonly name: string
}

/** Poireau ennemi vu au tour 1. `type` null : caractéristiques illisibles. */
export interface SightedFoe extends EnemyLeek {
	readonly type: FoeType | null
}

/** Type d'après les caractéristiques, dans cet ordre : magie (M), sagesse (S), résistance (T), sinon F. */
export function foeType(magic: number, wisdom: number, resistance: number): FoeType {
	if (magic >= MAGE_MAGIC_MIN) return "M"
	if (wisdom >= HEALER_WISDOM_MIN) return "S"
	if (resistance >= TANK_RESISTANCE_MIN) return "T"
	return "F"
}

function validId(id: number | null): id is number {
	return typeof id === "number" && Number.isInteger(id) && id > 0
}

/** Valeur lue dans un registre, ramenée à une chaîne : un registre absent ou illisible vaut la liste vide. */
function registerText(value: unknown): string {
	return typeof value === "string" ? value : ""
}

export function formatFoe(entry: FoeEntry): string {
	return `${entry.id}:${entry.type}:${entry.normal.join(".")}:${entry.antiMage.join(".")}`
}

const ENTRY = /^(\d+):([MSTF]):(\d+)\.(\d+)\.(\d+):(\d+)\.(\d+)\.(\d+)$/

/** Entrée lue d'un morceau du registre, null s'il n'a pas le format `id:T:v.d.n:v.d.n`. */
export function parseFoe(token: string): FoeEntry | null {
	const match = ENTRY.exec(token)
	if (match === null) return null
	const count = (index: number): number => Math.min(FOE_COUNT_MAX, Number(match[index]))
	return { id: Number(match[1]), type: match[2] as FoeType, normal: [count(3), count(4), count(5)], antiMage: [count(6), count(7), count(8)] }
}

/** Morceau du registre qui commence par cet id, null s'il n'y est pas : recherche de `,id:` dans la chaîne, sans la découper. */
function tokenOf(text: string, id: number): string | null {
	const start = `,${text}`.indexOf(`,${id}:`)
	if (start < 0) return null
	const end = text.indexOf(",", start)
	return end < 0 ? text.slice(start) : text.slice(start, end)
}

/** Entrée de ce poireau dans la valeur du registre, null s'il n'y est pas ou si son entrée est illisible. */
export function findFoe(value: unknown, id: number): FoeEntry | null {
	const token = tokenOf(registerText(value), id)
	return token === null ? null : parseFoe(token)
}

/**
 * Types connus des ennemis présents (ceux qui ont une entrée lisible), dans l'ordre des ennemis. Lue par `beforeFight()` pour l'équipement
 * (type M). Point d'extension d'un futur choix de profil selon l'adversaire : aujourd'hui le profil ne change PAS. Exigence de l'éleveur :
 * tout changement de profil écrit une ligne de journal « raison, ancien -> nouveau ».
 */
export function foeTypes(value: unknown, enemies: readonly EnemyLeek[]): { enemy: EnemyLeek; type: FoeType }[] {
	const text = registerText(value)
	const known: { enemy: EnemyLeek; type: FoeType }[] = []
	if (text === "") return known
	for (const enemy of enemies) {
		if (!validId(enemy.leekId)) continue
		const entry = findFoe(text, enemy.leekId)
		if (entry !== null) known.push({ enemy, type: entry.type })
	}
	return known
}

/** Entrées valides du registre dans l'ordre, sans doublon d'id (la plus récente gagne sa place). */
function entriesOf(text: string): Map<number, FoeEntry> {
	const entries = new Map<number, FoeEntry>()
	if (text === "") return entries
	for (const token of text.split(",")) {
		const entry = parseFoe(token)
		if (entry === null) continue
		entries.delete(entry.id)
		entries.set(entry.id, entry)
	}
	return entries
}

/** Registre écrit depuis ces entrées : au-delà de `FOES_REGISTER_MAX` caractères, les plus anciennes (en tête) sortent. */
function registerOf(entries: Map<number, FoeEntry>): string {
	const tokens = [...entries.values()].map(formatFoe)
	let length = tokens.reduce((sum, token) => sum + token.length + 1, -1)
	let first = 0
	while (length > FOES_REGISTER_MAX && first < tokens.length - 1) {
		length -= (tokens[first] as string).length + 1
		first++
	}
	return tokens.slice(first).join(",")
}

const NO_RESULT: Tally = [0, 0, 0]

/** Ce que le tour 1 a lu d'un ennemi : `previous` null pour un nouveau venu, sinon son entrée avant la mise à jour. */
export interface FoeNote {
	readonly foe: SightedFoe
	readonly type: FoeType
	readonly previous: FoeEntry | null
}

/**
 * Registre après la lecture des ennemis du tour 1. Chaque ennemi d'id connu et de type lu y a son entrée, en queue (revu = en queue), type
 * réécrit, compteurs gardés. `legacyMages` (ancien registre « mages », null s'il n'est pas à reprendre) : ses ids entrent d'abord comme
 * `id:M:0.0.0:0.0.0` s'ils n'y sont pas. Au-delà de `FOES_REGISTER_MAX`, les plus anciennes entrées sortent.
 */
export function updateFoes(value: unknown, legacyMages: unknown, foes: readonly SightedFoe[]): { value: string; notes: FoeNote[] } {
	const entries = entriesOf(registerText(value))
	for (const token of registerText(legacyMages).split(",")) {
		if (!/^\d+$/.test(token)) continue
		const id = Number(token)
		if (validId(id) && !entries.has(id)) entries.set(id, { id, type: "M", normal: NO_RESULT, antiMage: NO_RESULT })
	}
	const notes: FoeNote[] = []
	const noted = new Set<number>()
	for (const foe of foes) {
		const id = foe.leekId
		if (!validId(id) || foe.type === null || noted.has(id)) continue
		noted.add(id)
		const previous = entries.get(id) ?? null
		entries.delete(id)
		entries.set(id, { id, type: foe.type, normal: previous?.normal ?? NO_RESULT, antiMage: previous?.antiMage ?? NO_RESULT })
		notes.push({ foe, type: foe.type, previous })
	}
	return { value: registerOf(entries), notes }
}

/**
 * Résultat pour mon camp. Moteur leek-wars-generator : `Fight.winner` (pont `objects.js` : `F.getWinner()`, `FightClass.getWinner` →
 * `Fight.getWinner()` = `mWinteam`) est l'indice de l'équipe gagnante, calculé par `Fight.computeWinner` juste avant les hooks
 * `afterFight` ; −1 : aucun gagnant (nul) ; −2 : chasse au coffre réussie (tous les vivants gagnent). `Entity.side`
 * (`EntityClass.getSide` → `Entity.getTeam()`) est ce même indice d'équipe. Null : indéterminable (valeur illisible, ou −2).
 */
export function fightResult(winner: unknown, side: unknown): FightResult | null {
	if (typeof winner !== "number" || !Number.isInteger(winner) || winner < -1) return null
	if (winner === -1) return "N"
	if (typeof side !== "number" || !Number.isInteger(side) || side < 0) return null
	return winner === side ? "V" : "D"
}

const RESULT_INDEX: Record<FightResult, number> = { V: 0, D: 1, N: 2 }

/**
 * Registre après un combat : le compteur du résultat (plafonné à `FOE_COUNT_MAX`) monte dans le triplet de l'équipement joué, pour
 * chaque ennemi qui a une entrée lisible (les autres sont laissés : leur type n'a pas été lu). Les entrées gardent leur place.
 */
export function recordResult(value: unknown, enemies: readonly EnemyLeek[], result: FightResult, antiMage: boolean): { value: string; recorded: EnemyLeek[] } {
	let text = registerText(value)
	const recorded: EnemyLeek[] = []
	const done = new Set<number>()
	for (const enemy of enemies) {
		const id = enemy.leekId
		if (!validId(id) || done.has(id)) continue
		const token = tokenOf(text, id)
		const entry = token === null ? null : parseFoe(token)
		if (token === null || entry === null) continue
		done.add(id)
		const bump = (tally: Tally): Tally => tally.map((count, index) => (index === RESULT_INDEX[result] ? Math.min(FOE_COUNT_MAX, count + 1) : count)) as unknown as Tally
		const next = formatFoe({ ...entry, normal: antiMage ? entry.normal : bump(entry.normal), antiMage: antiMage ? bump(entry.antiMage) : entry.antiMage })
		const start = `,${text}`.indexOf(`,${token}`)
		text = text.slice(0, start) + next + text.slice(start + token.length)
		recorded.push(enemy)
	}
	return { value: text, recorded }
}

function isLeek(entity: Entity): boolean {
	return !(isSummon(entity) || isTurret(entity) || isChest(entity) || entity.summoned === true)
}

/** Poireaux parmi ces entités (ni invocation, ni tourelle, ni coffre), avec leur id de poireau. */
export function enemyLeeks(entities: readonly Entity[]): EnemyLeek[] {
	return entities.filter(isLeek).map((entity) => ({ leekId: entity.leekID ?? null, name: entity.name }))
}

/** Poireaux parmi ces entités, avec leur type lu de leurs caractéristiques (null si l'une est illisible : masquée ou objet factice). */
export function sightedFoes(entities: readonly Entity[]): SightedFoe[] {
	const readable = (stat: unknown): stat is number => typeof stat === "number" && Number.isFinite(stat)
	return entities.filter(isLeek).map((entity) => {
		const { magic, wisdom, resistance } = entity
		const type = readable(magic) && readable(wisdom) && readable(resistance) ? foeType(magic, wisdom, resistance) : null
		return { leekId: entity.leekID ?? null, name: entity.name, type }
	})
}

/** Équipement anti-mage appliqué par `beforeFight()` pour ce combat : dit à `afterFight()` quel triplet compter. */
let antiMageApplied = false

/** Premier ennemi dont l'id est dans l'ancien registre « mages » (ids séparés par des virgules), null sinon. */
function legacyMage(value: unknown, enemies: readonly EnemyLeek[]): EnemyLeek | null {
	const text = registerText(value)
	if (text === "") return null
	return enemies.find((enemy) => validId(enemy.leekId) && `,${text},`.includes(`,${enemy.leekId},`)) ?? null
}

/**
 * Corps de `beforeFight()` : si un poireau ennemi a une entrée de type M, enfile l'équipement `mageLoadoutName(mon nom)`, toujours sans ses
 * caractéristiques (`changeStats` faux : aucune potion consommée). Sinon aucun appel : l'équipement porté reste. `setLoadout` rend faux
 * quand l'équipement n'existe pas sur le site : rien d'autre n'est tenté. Tant que `FOES_REGISTER` est absent (avant la reprise de
 * l'ancien registre par `noteFoes`), l'ancien « mages » est lu à sa place. Ne lève jamais (une exception est journalisée, l'équipement
 * porté reste). Coût pris sur le budget du tour 1 : une lecture de registre ; puis, seulement s'il n'est pas vide, id et nom de chaque
 * ennemi et une recherche de sous-chaîne par ennemi.
 */
export function applyFoeLoadout(): void {
	antiMageApplied = false
	try {
		if (typeof Registers === "undefined" || typeof Fight === "undefined") return
		const value = Registers.get(FOES_REGISTER)
		const migrated = typeof value === "string"
		const text = migrated ? value : Registers.get(MAGES_REGISTER)
		if (typeof text !== "string" || text === "") return
		const enemies = enemyLeeks(Fight.getEnemies())
		const mage = migrated ? (foeTypes(text, enemies).find((known) => known.type === "M")?.enemy ?? null) : legacyMage(text, enemies)
		if (mage === null) return
		const me = Fight.me
		const loadout = mageLoadoutName(me.name)
		antiMageApplied = typeof me.setLoadout === "function" && me.setLoadout(loadout, false) === true
		log(`[Loadout] ${loadout}: ${mage.name} known -> ${antiMageApplied ? "applied" : "refused"}`, LOG_CONTEXT.SYSTEM)
	} catch (error) {
		reportError(FILE, "applyFoeLoadout", error)
	}
}

function tallyText(entry: FoeEntry): string {
	return `${entry.normal.join(".")} | ${entry.antiMage.join(".")}`
}

/**
 * Premier tour d'un poireau (`BookTurn.ts`, une fois par combat), caractéristiques lisibles : met à jour le registre des adversaires
 * (`updateFoes`) et ne l'écrit que s'il change. Registre absent : l'ancien « mages » est repris, puis supprimé une fois le nouveau écrit.
 * Une ligne par ennemi : `seen k` = combats déjà comptés contre lui. Ne lève jamais (une exception est journalisée) ; aucune décision de
 * jeu n'en dépend.
 */
export function noteFoes(): void {
	try {
		if (typeof Registers === "undefined") return
		const before = Registers.get(FOES_REGISTER)
		const legacy = typeof before === "string" ? null : Registers.get(MAGES_REGISTER)
		const update = updateFoes(before, legacy, sightedFoes(Fight.getEnemies()))
		let written = true
		if (update.value !== registerText(before)) written = Registers.set(FOES_REGISTER, update.value) !== false
		if (written && typeof legacy === "string") Registers.delete(MAGES_REGISTER)
		for (const { foe, type, previous } of update.notes) {
			if (previous === null) {
				log(`[Foes] +${foe.name} ${type}`, LOG_CONTEXT.SYSTEM)
				continue
			}
			const seen = previous.normal.reduce((sum, count) => sum + count, 0) + previous.antiMage.reduce((sum, count) => sum + count, 0)
			log(`[Foes] ${foe.name} ${type} seen ${seen} (${tallyText(previous)})`, LOG_CONTEXT.SYSTEM)
			if (previous.type !== type) log(`[Foes] ${foe.name} ${previous.type}->${type}`, LOG_CONTEXT.SYSTEM)
		}
		if (!written) log(`[Foes] register write refused`, LOG_CONTEXT.SYSTEM)
	} catch (error) {
		reportError(FILE, "noteFoes", error)
	}
}

/**
 * Corps de `afterFight()` (le moteur le joue aussi pour un poireau mort, registres inscriptibles : `Fight.runHooks`, `TestHooksFight`) :
 * compte le résultat (`fightResult`) pour chaque poireau ennemi du combat, morts compris (`Fight.getEnemies` : `State.getEnemiesEntities(…,
 * true)`), dans le triplet de l'équipement joué. Résultat indéterminable ou aucun ennemi noté : rien n'est écrit. Ne lève jamais.
 */
export function recordFightResult(): void {
	try {
		if (typeof Registers === "undefined" || typeof Fight === "undefined") return
		const result = fightResult(Fight.winner, Fight.me.side)
		if (result === null) return
		const before = Registers.get(FOES_REGISTER)
		if (typeof before !== "string" || before === "") return
		const update = recordResult(before, enemyLeeks(Fight.getEnemies()), result, antiMageApplied)
		if (update.recorded.length === 0) return
		const written = update.value === before || Registers.set(FOES_REGISTER, update.value) !== false
		const names = update.recorded.map((enemy) => enemy.name).join(", ")
		// Journal entier : le dernier tour joué a pu être celui d'un de mes bulbes, qui laisse son journal réduit ouvert (`BookTurn.ts`).
		setBulbTurnLogging(false)
		log(`[Foes] result ${result} vs ${names} (loadout ${antiMageApplied ? "anti-mage" : "normal"})${written ? "" : " (write refused)"}`, LOG_CONTEXT.SYSTEM)
	} catch (error) {
		reportError(FILE, "recordFightResult", error)
	}
}
