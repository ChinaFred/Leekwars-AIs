// @version:5.8
// file version: 9
import { isSummon } from "../Classes/Context/Targets.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { teamChannel } from "./TeamChannel.js"

/**
 * Rôles d'équipe : chef (`leader`), suiveur (`follower`, poireau allié) ou bulbe (`bulb`, invocation). Le chef est
 * ÉLU À CHAQUE TOUR par une règle déterministe sur l'état visible du combat : tous les alliés (poireaux et bulbes)
 * aboutissent au même chef sans message (`Network`, `TeamChannel.ts`) ni `Registers` (fichier de types officiel : stockage de l'entité,
 * gardé d'un combat à l'autre ; aucune IA active ne s'en sert).
 * La succession est donc automatique : un chef mort disparaît des vivants, le suivant dans la règle prend la relève.
 *
 * Règle : parmi les alliés vivants DES NÔTRES (`isKin`) qui ne sont pas des invocations, d'abord ceux qui ont PLUS DE 7 CŒURS
 * (`LEADER_MIN_CORES`, décision de l'éleveur du 14 décembre 2026 : un chef a le budget d'opérations de sa carte et de ses ordres) : le
 * PREMIER À JOUER d'entre eux (`turnOrder`), pour que le plus de poireaux possible aient ses consignes dès le tour 1 ; à égalité ou sans
 * ordre lisible, le plus de cœurs. Si aucun n'a plus de 7 cœurs, l'ancienne règle : le poireau nommé `LEADER_NAME`
 * (Kassbi) si présent, sinon le plus haut niveau, à égalité le plus petit `id` (les poireaux d'origine ont les plus petits identifiants, les
 * invocations viennent après). Des nôtres : de notre éleveur (`isOurs`), ou poireau allié d'un autre compte qui parle nos messages
 * (`hearSpeakers`, 13 décembre 2026 : en équipe 6 contre 6, nos deux comptes avaient chacun leur chef et deux cibles différentes à 13 tours
 * sur 24, combats 55786360, 55786859 et 55788771). Le poireau d'un éleveur qui ne parle pas nos messages n'est jamais chef : son IA n'envoie
 * rien. Sans autre poireau des nôtres, je suis mon propre chef.
 * Un bulbe ne devient jamais chef : `entity.summoned` (doc officielle `leekwars.d.ts`), ou `instanceof Bulb` (classe de la doc
 * JavaScript_and_TypeScript) ; l'ordre par `id` les écarte aussi.
 */
export const LEADER_NAME = "Kassbi"
/** Cœurs à partir desquels un poireau des nôtres passe devant pour l'élection du chef : plus de 7. */
export const LEADER_MIN_CORES = 8

export type TeamRole = "leader" | "follower" | "bulb"

/** Vue minimale d'un allié, indépendante de l'API (testable sans moteur). */
export interface TeamMember {
	readonly id: number
	readonly name: string
	readonly alive: boolean
	readonly summon: boolean
	/** De notre éleveur (`isOurs`) : quota de journal partagé. */
	readonly ours: boolean
	/** Des nôtres (`isKin`) : seul un poireau des nôtres peut être élu chef ; absent : vaut `ours`. */
	readonly kin?: boolean
	/** Niveau : sans le poireau nommé, le plus haut niveau est chef ; absent : l'`id` seul départage. */
	readonly level?: number
	/** Cœurs (poireau des nôtres vivant seulement) : plus de 7, il passe devant pour l'élection ; absent : ancienne règle. */
	readonly cores?: number
	/** Rang dans l'ordre de jeu (poireau des nôtres vivant seulement) : le premier à jouer des poireaux à plus de 7 cœurs est chef. */
	readonly turnOrder?: number | null
}

/** Invocation alliée : `Entity.summoned` (doc officielle), ou classe `Bulb`. */
export function isAllySummon(entity: Entity): boolean {
	return entity.summoned === true || isSummon(entity)
}

/** Poireau propriétaire d'une entité : elle-même, ou son invocateur pour un bulbe (null s'il est inconnu). */
function ownerOf(entity: Entity): Entity | null {
	return isAllySummon(entity) ? entity.summoner ?? null : entity
}

/**
 * Entité de notre éleveur : même poireau propriétaire que moi (moi, mes bulbes, mon invocateur et ses bulbes), sinon même `farmerID`
 * LU des deux côtés (15 opérations la lecture). Un bulbe est à nous si son invocateur l'est. `farmerID` absent ou null (combat anonyme :
 * le moteur rend null pour un autre éleveur, la vraie valeur pour le nôtre), invocateur inconnu : pas à nous, chacun joue son livre.
 * Lu seulement sur `Fight.getAllies()`, que le moteur construit par camp (`side`) : en battle royale, un poireau du même éleveur mais
 * d'un autre camp n'y figure pas (fiche 213).
 */
export function isOurs(entity: Entity): boolean {
	const mine = ownerOf(Fight.me)
	const theirs = ownerOf(entity)
	if (mine === null || theirs === null) return false
	if (mine.id === theirs.id) return true
	const farmer = mine.farmerID
	return typeof farmer === "number" && theirs.farmerID === farmer
}

/** Étiquette commune de nos messages (`TeamOrders.ts`, `TeamProfiles.ts`). */
const TAG_PREFIX = "kassbi-"

/** Poireaux alliés d'un autre éleveur dont un message porte notre étiquette (par `id`), et dernier tour d'écoute par entité. */
const speakers = new Set<number>()
const heard = new Map<number, number>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetSpeakers(): void {
	speakers.clear()
	heard.clear()
}

/** Poireau d'un éleveur (pas une tourelle, `farmerID` -1, ni un éleveur illisible) : seul lui reconnaît des alliés à leurs messages. */
function hasFarmer(entity: Entity | null): boolean {
	return entity !== null && typeof entity.farmerID === "number" && entity.farmerID > 0
}

/**
 * Début du tour d'un poireau (une fois par entité et par tour, jamais un bulbe ni une tourelle) : note les poireaux alliés qui ne sont pas de
 * notre éleveur et dont un message reçu porte notre étiquette (notre second compte, qui joue la même IA). `sendTo` ne contrôle pas le camp :
 * l'auteur doit figurer dans `Fight.getAllies()`. Ligne `[Team] ally #<id> speaks our messages` à la première écoute. Coût : `getMessages`.
 */
export function hearSpeakers(me: Entity): void {
	if (heard.get(me.id) === Fight.turn || isAllySummon(me) || !hasFarmer(me)) return
	heard.set(me.id, Fight.turn)
	const channel = teamChannel()
	if (channel === null) return
	let allies: Entity[] | null = null
	for (const message of channel.received()) {
		if (speakers.has(message.author) || message.author === me.id) continue
		const tag: unknown = Array.isArray(message.params) ? message.params[0] : null
		if (typeof tag !== "string" || !tag.startsWith(TAG_PREFIX)) continue
		allies ??= Fight.getAllies()
		const author = allies.find((ally) => ally.id === message.author)
		if (author === undefined || isAllySummon(author) || !hasFarmer(author) || isOurs(author)) continue
		speakers.add(author.id)
		log(() => `[Team] ally #${author.id} speaks our messages: one leader, one focus`, LOG_CONTEXT.STRATEGY)
	}
}

/** Des nôtres : de notre éleveur (`isOurs`), ou entité d'un poireau allié entendu avec notre étiquette (`hearSpeakers`), si j'ai un éleveur. */
export function isKin(entity: Entity): boolean {
	if (isOurs(entity)) return true
	if (speakers.size === 0) return false
	const theirs = ownerOf(entity)
	return theirs !== null && speakers.has(theirs.id) && hasFarmer(ownerOf(Fight.me))
}

export function memberOf(entity: Entity): TeamMember {
	const ours = isOurs(entity)
	const kin = ours || isKin(entity)
	const alive = entity.life > 0
	const summon = isAllySummon(entity)
	const member: TeamMember = { id: entity.id, name: entity.name, alive, summon, ours, kin, level: entity.level }
	// Cœurs et ordre de jeu : lus seulement pour un candidat à l'élection (15 et 30 opérations la lecture).
	return alive && !summon && kin ? { ...member, cores: entity.cores, turnOrder: entity.turnOrder } : member
}

/** Alliés du combat, moi compris (ajouté si le jeu ne le liste pas) ; les alliés qui parlent nos messages sont d'abord écoutés (`hearSpeakers`). */
export function teamMembers(): TeamMember[] {
	hearSpeakers(Fight.me)
	const members = Fight.getAllies().map(memberOf)
	const me = Fight.me
	if (!members.some((member) => member.id === me.id)) members.push(memberOf(me))
	return members
}

/** Niveau lu pour l'élection : 0 s'il est absent. */
const levelOf = (member: TeamMember): number => typeof member.level === "number" && Number.isFinite(member.level) ? member.level : 0

/** Nombre lu, ou la valeur de repli s'il est absent. */
const numberOr = (value: number | null | undefined, fallback: number): number => typeof value === "number" && Number.isFinite(value) ? value : fallback

/** Vrai si `member` passe devant `best` parmi les poireaux à plus de 7 cœurs : premier à jouer, puis le plus de cœurs, niveau, plus petit `id`. */
function strongerLeader(member: TeamMember, best: TeamMember): boolean {
	const order = numberOr(member.turnOrder, Number.POSITIVE_INFINITY)
	const bestOrder = numberOr(best.turnOrder, Number.POSITIVE_INFINITY)
	if (order !== bestOrder) return order < bestOrder
	const cores = numberOr(member.cores, 0)
	const bestCores = numberOr(best.cores, 0)
	if (cores !== bestCores) return cores > bestCores
	const level = levelOf(member)
	const bestLevel = levelOf(best)
	return level !== bestLevel ? level > bestLevel : member.id < best.id
}

/** Identifiant du chef élu, ou null s'il ne reste aucun poireau vivant des nôtres. */
export function electLeader(members: readonly TeamMember[], leaderName: string = LEADER_NAME): number | null {
	let best: TeamMember | null = null
	let strong: TeamMember | null = null
	for (const member of members) {
		if (!member.alive || member.summon || !(member.kin ?? member.ours)) continue
		if (numberOr(member.cores, 0) >= LEADER_MIN_CORES && (strong === null || strongerLeader(member, strong))) strong = member
		if (best === null) { best = member; continue }
		const named = member.name === leaderName
		const bestNamed = best.name === leaderName
		const level = levelOf(member)
		const bestLevel = levelOf(best)
		if (named !== bestNamed ? named : level !== bestLevel ? level > bestLevel : member.id < best.id) best = member
	}
	return strong !== null ? strong.id : best === null ? null : best.id
}

export function roleOf(selfId: number, members: readonly TeamMember[], leaderName: string = LEADER_NAME): TeamRole {
	if (members.find((member) => member.id === selfId)?.summon === true) return "bulb"
	return electLeader(members, leaderName) === selfId ? "leader" : "follower"
}

let lastLeader: number | null | undefined

/** Chef du tour, avec une ligne de journal quand il change (premier tour exclu : « succession » = changement réel). */
export function observeLeader(members: readonly TeamMember[]): number | null {
	const leader = electLeader(members)
	if (lastLeader !== undefined && lastLeader !== leader) {
		log(`[Team] succession: leader #${lastLeader ?? "none"} -> #${leader ?? "none"}`, LOG_CONTEXT.STRATEGY)
	}
	lastLeader = leader
	return leader
}

/** Ligne de journal du tour : mon rôle et le chef en place. */
export function logRole(me: Entity): void {
	const members = teamMembers()
	const leader = observeLeader(members)
	log(() => `[Team] role: ${roleOf(me.id, members)} (#${me.id}), leader #${leader ?? "none"}`, LOG_CONTEXT.STRATEGY)
}
