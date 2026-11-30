// @version:5.8
// file version: 7
import { isSummon } from "../Classes/Context/Targets.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Rôles d'équipe : chef (`leader`), suiveur (`follower`, poireau allié) ou bulbe (`bulb`, invocation). Le chef est
 * ÉLU À CHAQUE TOUR par une règle déterministe sur l'état visible du combat : tous les alliés (poireaux et bulbes)
 * aboutissent au même chef sans message (`Network`, `TeamChannel.ts`) ni `Registers` (fichier de types officiel : stockage de l'entité,
 * gardé d'un combat à l'autre ; aucune IA active ne s'en sert).
 * La succession est donc automatique : un chef mort disparaît des vivants, le suivant dans la règle prend la relève.
 *
 * Règle : parmi les alliés vivants DE NOTRE ÉLEVEUR (`isOurs`) qui ne sont pas des invocations, le poireau nommé `LEADER_NAME`
 * (Kassbi) si présent, sinon le plus petit `id` (les poireaux d'origine ont les plus petits identifiants, les invocations viennent
 * après). Le poireau d'un autre éleveur n'est jamais chef : son IA n'envoie rien. Sans autre poireau à nous, je suis mon propre chef.
 * Un bulbe ne devient jamais chef : `entity.summoned` (doc officielle `leekwars.d.ts`), ou `instanceof Bulb` (classe de la doc
 * JavaScript_and_TypeScript) ; l'ordre par `id` les écarte aussi.
 */
export const LEADER_NAME = "Kassbi"

export type TeamRole = "leader" | "follower" | "bulb"

/** Vue minimale d'un allié, indépendante de l'API (testable sans moteur). */
export interface TeamMember {
	readonly id: number
	readonly name: string
	readonly alive: boolean
	readonly summon: boolean
	/** De notre éleveur (`isOurs`) : seul un poireau à nous peut être élu chef. */
	readonly ours: boolean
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

export function memberOf(entity: Entity): TeamMember {
	return { id: entity.id, name: entity.name, alive: entity.life > 0, summon: isAllySummon(entity), ours: isOurs(entity) }
}

/** Alliés du combat, moi compris (ajouté si le jeu ne le liste pas). */
export function teamMembers(): TeamMember[] {
	const members = Fight.getAllies().map(memberOf)
	const me = Fight.me
	if (!members.some((member) => member.id === me.id)) members.push(memberOf(me))
	return members
}

/** Identifiant du chef élu, ou null s'il ne reste aucun poireau vivant de notre éleveur. */
export function electLeader(members: readonly TeamMember[], leaderName: string = LEADER_NAME): number | null {
	let best: TeamMember | null = null
	for (const member of members) {
		if (!member.alive || member.summon || !member.ours) continue
		if (best === null) { best = member; continue }
		const named = member.name === leaderName
		const bestNamed = best.name === leaderName
		if (named !== bestNamed ? named : member.id < best.id) best = member
	}
	return best === null ? null : best.id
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
