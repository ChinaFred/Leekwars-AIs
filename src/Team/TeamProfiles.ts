// @version:5.8
// file version: 5
import { LeekProfile } from "../Classes/LeekProfile.js"
import { DEFAULT_PLAN_WEIGHTS, planWeights, type PlanWeights } from "../Classes/Plannification/BookObjective.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { teamChannel } from "./TeamChannel.js"
import { isAllySummon, isOurs } from "./TeamRoles.js"

/**
 * PROFILS ANNONCÉS : chaque poireau (chef ou suiveur ; pas un bulbe, qui partage le module de son invocateur) envoie à chaque tour
 * ses poids (`PlanWeights`, déclarés dans son fichier `Main/`) à l'équipe par message (`TeamChannel.ts`, `sendAll`, 40 opérations ;
 * lecture `getMessages`, 100 plus 100 par message, à sa charge), et garde dans son module le dernier profil reçu de chaque poireau allié (par `id` d'auteur ; le jeu efface un message à la fin du
 * tour de son destinataire). Ces profils ne servent plus à aucun plan : le chef ne calcule plus le plan d'un poireau allié (fiches
 * 301 et 305), chacun cherche le sien avec ses poids. L'échange reste en place et journalisé ; un nouveau chef (Kassbi mort)
 * connaît déjà ceux des autres. Seul (aucun autre poireau vivant de notre éleveur, `isOurs`) ou sans canal : ni envoi ni lecture.
 * Message : étiquette puis les 9 poids dans l'ordre des clés de `DEFAULT_PLAN_WEIGHTS` ; décodage strict (sinon ignoré).
 */
const TAG = "kassbi-profile-1"
const KEYS = Object.keys(DEFAULT_PLAN_WEIGHTS) as Array<keyof PlanWeights>

export function encodeProfile(weights: PlanWeights): unknown[] {
	return [TAG, ...KEYS.map((key) => weights[key])]
}

/** Poids annoncés : étiquette, exactement 9 nombres finis ≥ 0 ; null sinon. */
export function decodeProfile(params: unknown): PlanWeights | null {
	if (!Array.isArray(params) || params[0] !== TAG || params.length !== KEYS.length + 1) return null
	const partial: Partial<Record<keyof PlanWeights, number>> = {}
	for (let i = 0; i < KEYS.length; i++) {
		const value: unknown = params[i + 1]
		if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null
		partial[KEYS[i]!] = value
	}
	return planWeights(partial)
}

/** Poids pour le journal : `attack 1, kill 0.5, …` (ordre de `DEFAULT_PLAN_WEIGHTS`). */
export function weightsText(weights: PlanWeights): string {
	return KEYS.map((key) => `${key} ${weights[key]}`).join(", ")
}

/** Dernier profil annoncé par poireau allié : profil construit une fois par annonce nouvelle (`key` : ses poids). */
const announced = new Map<number, { readonly key: string; readonly profile: LeekProfile }>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetTeamProfiles(): void {
	announced.clear()
}

/** Profil annoncé par le poireau allié `allyId`, null s'il n'en a encore annoncé aucun. */
export function announcedProfile(allyId: number): LeekProfile | null {
	return announced.get(allyId)?.profile ?? null
}

/**
 * Tour d'un poireau : lit les annonces reçues (les siennes ignorées) et garde la dernière de chaque auteur, puis annonce son profil.
 * Ligne `[Team] profile of #… announced: <poids>` (`STRATEGY`) quand un profil est nouveau ou change, pas à chaque tour.
 */
export function exchangeProfiles(me: Entity, profile: LeekProfile): void {
	if (!Fight.getAllies().some((ally) => ally.id !== me.id && ally.life > 0 && !isAllySummon(ally) && isOurs(ally))) return
	const channel = teamChannel()
	if (channel === null) return
	for (const message of channel.received()) {
		if (message.author === me.id) continue
		const weights = decodeProfile(message.params)
		if (weights === null) continue
		const key = weightsText(weights)
		if (announced.get(message.author)?.key === key) continue
		announced.set(message.author, { key, profile: new LeekProfile(weights) })
		log(() => `[Team] profile of #${message.author} announced: ${key}`, LOG_CONTEXT.STRATEGY)
	}
	channel.sendAll(encodeProfile(profile.weights))
}
