// @version:5.8
// file version: 7
import { LeekProfile } from "../Classes/LeekProfile.js"
import { notePlannedDamage, type PlannedTurn } from "../Classes/Plannification/AllySupport.js"
import { DEFAULT_PLAN_WEIGHTS, planWeights, type PlanWeights } from "../Classes/Plannification/BookObjective.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { teamChannel } from "./TeamChannel.js"
import { isAllySummon, isKin } from "./TeamRoles.js"

/**
 * PROFILS ANNONCÉS : chaque poireau (chef ou suiveur ; pas un bulbe, qui partage le module de son invocateur) envoie à chaque tour
 * ses poids (`PlanWeights`, déclarés dans son fichier `Main/`) à l'équipe par message (`TeamChannel.ts`, `sendAll`, 40 opérations ;
 * lecture `getMessages`, 100 plus 100 par message, à sa charge), et garde dans son module le dernier profil reçu de chaque poireau allié (par `id` d'auteur ; le jeu efface un message à la fin du
 * tour de son destinataire). Les poids reçus ne servent à aucun plan : le chef ne calcule plus le plan d'un poireau allié (fiches
 * 301 et 305), chacun cherche le sien avec ses poids ; ils restent gardés et journalisés (un nouveau chef, Kassbi mort, connaît déjà ceux
 * des autres). Seul (aucun autre poireau vivant des nôtres, `TeamRoles.isKin` : notre éleveur, ou notre second compte reconnu à ses messages) ou sans canal : ni envoi ni lecture.
 * Message : étiquette puis les 9 poids dans l'ordre des clés de `DEFAULT_PLAN_WEIGHTS`, puis (fiche 130) les dégâts prévus de la chaîne
 * retenue par mon livre ce tour, à plat : [dégâts, force] de chacun de ses tours simulés après le tour 1 (`TacticalPlan.later.planned`,
 * dégâts au dixième ; absents sans plan du livre). Lus à la réception (`notePlannedDamage`, pour ce tour), ils donnent la valeur d'un boost
 * lancé sur l'auteur par moi ou mes bulbes (`AllySupport.ts`). Décodage strict (sinon ignoré). Lecture en début de tour (`receiveProfiles`),
 * annonce après la recherche (`announceProfile`) : la chaîne retenue est connue, l'exécution n'a pas commencé.
 */
const TAG = "kassbi-profile-1"
const KEYS = Object.keys(DEFAULT_PLAN_WEIGHTS) as Array<keyof PlanWeights>

export function encodeProfile(weights: PlanWeights, planned: readonly PlannedTurn[] | null = null): unknown[] {
	const out: unknown[] = [TAG, ...KEYS.map((key) => weights[key])]
	if (planned !== null) out.push(planned.flatMap((turn) => [Math.round(turn.damage * 10) / 10, turn.strength]))
	return out
}

/** Paires [dégâts ≥ 0, force] finies, à plat ; null si mal formées. */
function plannedFrom(value: unknown): PlannedTurn[] | null {
	if (!Array.isArray(value) || value.length % 2 !== 0) return null
	const out: PlannedTurn[] = []
	for (let i = 0; i < value.length; i += 2) {
		const damage: unknown = value[i]
		const strength: unknown = value[i + 1]
		if (typeof damage !== "number" || !Number.isFinite(damage) || damage < 0 || typeof strength !== "number" || !Number.isFinite(strength)) return null
		out.push({ damage, strength })
	}
	return out
}

/**
 * Annonce : étiquette, exactement 9 nombres finis ≥ 0, puis au plus un élément de dégâts prévus bien formé ; null sinon. `planned` : null
 * sans cet élément (aucun plan du livre connu).
 */
export function decodeAnnouncement(params: unknown): { weights: PlanWeights; planned: PlannedTurn[] | null } | null {
	if (!Array.isArray(params) || params[0] !== TAG || (params.length !== KEYS.length + 1 && params.length !== KEYS.length + 2)) return null
	const partial: Partial<Record<keyof PlanWeights, number>> = {}
	for (let i = 0; i < KEYS.length; i++) {
		const value: unknown = params[i + 1]
		if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null
		partial[KEYS[i]!] = value
	}
	const planned = params.length === KEYS.length + 1 ? null : plannedFrom(params[KEYS.length + 1])
	if (params.length === KEYS.length + 2 && planned === null) return null
	return { weights: planWeights(partial), planned }
}

/** Poids annoncés (`decodeAnnouncement`) ; null si l'annonce est mal formée. */
export function decodeProfile(params: unknown): PlanWeights | null {
	return decodeAnnouncement(params)?.weights ?? null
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

/** Un autre poireau vivant des nôtres : sans lui, ni envoi ni lecture. */
function hasAllyLeek(me: Entity): boolean {
	return Fight.getAllies().some((ally) => ally.id !== me.id && ally.life > 0 && !isAllySummon(ally) && isKin(ally))
}

/**
 * Début du tour d'un poireau : lit les annonces reçues (les siennes ignorées), garde la dernière de chaque auteur et note ses dégâts prévus
 * pour ce tour (`notePlannedDamage`). Ligne `[Team] profile of #… announced: <poids>` (`STRATEGY`) quand un profil est nouveau ou change, pas
 * à chaque tour.
 */
export function receiveProfiles(me: Entity): void {
	if (!hasAllyLeek(me)) return
	const channel = teamChannel()
	if (channel === null) return
	for (const message of channel.received()) {
		if (message.author === me.id) continue
		const decoded = decodeAnnouncement(message.params)
		if (decoded === null) continue
		// Liste vide (plan à la profondeur 1) : aucun tour prévu, rien à noter.
		if (decoded.planned !== null && decoded.planned.length > 0) notePlannedDamage(message.author, decoded.planned, true)
		const key = weightsText(decoded.weights)
		if (announced.get(message.author)?.key === key) continue
		announced.set(message.author, { key, profile: new LeekProfile(decoded.weights) })
		log(() => `[Team] profile of #${message.author} announced: ${key}`, LOG_CONTEXT.STRATEGY)
	}
}

/** Après la recherche du tour : annonce mon profil et les dégâts prévus de ma chaîne retenue (`planned` ; null sans plan du livre). */
export function announceProfile(me: Entity, profile: LeekProfile, planned: readonly PlannedTurn[] | null): void {
	if (!hasAllyLeek(me)) return
	teamChannel()?.sendAll(encodeProfile(profile.weights, planned))
}
