// @version:5.8
// file version: 2
import { isSummon } from "../Classes/Context/Targets.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Rôles d'équipe : chef (`leader`), suiveur (`follower`, poireau allié) ou bulbe (`bulb`, invocation). Le chef est
 * ÉLU À CHAQUE TOUR par une règle déterministe sur l'état visible du combat : tous les alliés (poireaux et bulbes)
 * aboutissent au même chef sans message ni `Registers` (non confirmés en TypeScript, voir `Main/Probe_Team.ts`).
 * La succession est donc automatique : un chef mort disparaît des vivants, le suivant dans la règle prend la relève.
 *
 * Règle : parmi les alliés vivants qui ne sont pas des invocations, le poireau nommé `LEADER_NAME` (Kassbi) si présent,
 * sinon le plus petit `id` (les poireaux d'origine ont les plus petits identifiants, les invocations viennent après).
 * Un bulbe ne devient jamais chef : invocation = `instanceof Bulb` (classe de la doc JavaScript_and_TypeScript) ou indicateur
 * `summon` vrai (fichiers de combat, tests). Dans l'API, `me.summon` est la méthode d'invocation, jamais `true` ; si rien ne
 * marque un bulbe, l'ordre par `id` l'écarte quand même.
 */
export const LEADER_NAME = "Kassbi"

export type TeamRole = "leader" | "follower" | "bulb"

/** Vue minimale d'un allié, indépendante de l'API (testable sans moteur). */
export interface TeamMember {
	readonly id: number
	readonly name: string
	readonly alive: boolean
	readonly summon: boolean
}

/** Invocation alliée : classe `Bulb`, ou indicateur `summon` à `true` (jamais la méthode `me.summon`). */
export function isAllySummon(entity: Entity): boolean {
	return isSummon(entity) || entity.summon === true
}

export function memberOf(entity: Entity): TeamMember {
	return { id: entity.id, name: entity.name, alive: entity.life > 0, summon: isAllySummon(entity) }
}

/** Alliés du combat, moi compris (ajouté si le jeu ne le liste pas). */
export function teamMembers(): TeamMember[] {
	const members = Fight.getAllies().map(memberOf)
	const me = Fight.me
	if (!members.some((member) => member.id === me.id)) members.push(memberOf(me))
	return members
}

/** Identifiant du chef élu, ou null s'il ne reste aucun poireau vivant. */
export function electLeader(members: readonly TeamMember[], leaderName: string = LEADER_NAME): number | null {
	let best: TeamMember | null = null
	for (const member of members) {
		if (!member.alive || member.summon) continue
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
