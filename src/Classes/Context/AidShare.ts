// @version:5.8
// file version: 2
import { featuresOf } from "./ShotPlan.js"
import { signedValueOf, statEffectOf } from "./StatEffects.js"

/**
 * Aides apprises (fiche 153) : part du crédit d'une aide lancée sur une entité de mon camp qui la sert vraiment, par sorte d'aide et par
 * entité. Elle multiplie le crédit que le modèle donne à l'aide : protection (`AllyGuard.guardCredit`, sa part bouclier, lue sur
 * `GuardFacts.served`) et boost (`AllySupport.allyBoostGain` : part PT et part dégâts). Sans observation, l'a priori mesuré ; aucun seuil.
 * Trois sortes, lues sur les effets (type, valeur, lanceur ; jamais un nom de puce) :
 * - garde : bouclier (points ou %, bruts compris) d'un autre lanceur ; il ne sert que si l'entité est touchée pendant qu'il dure ;
 * - dégâts : boost de force ou d'agilité d'un autre lanceur ; il ne sert que si l'entité inflige des dégâts à son tour ;
 * - PT : boost de PT d'un autre lanceur ; servi à hauteur de ses PT réellement dépensés.
 * Mesure (J9 `de569fe` et J9.2 `d4edf84`, 190 combats ; crédit lu sur la ligne `[Book] chosen` du lanceur, servi lu dans `fight.json`) :
 * - garde : 538 boucliers sur un poireau, Σ PV absorbés (borne basse : un coup passé a retiré tout le bouclier, un coup arrêté 0) / Σ crédit
 *   (en PV : valeur ÷ poids `allyHeal`) = 0,386 (borne haute 0,40) ; fenêtres entre deux tours de la cible sous le bouclier d'un autre où elle
 *   a perdu des PV : 190 / 855 = 0,222 ;
 * - dégâts : 313 boosts de force, Σ dégâts en plus (dégâts infligés × gain / (100 + force + gain)) / Σ crédit = 0,587 ; tours couverts où la
 *   cible a infligé des dégâts : 296 / 559 = 0,53 ;
 * - PT : 44 boosts de PT sur un poireau allié, PT du boost dépensés / donnés = 81 / 240 = 0,338.
 * Poids des observations : validation croisée J9 / J9.2 (chaque version jugée avec l'a priori de l'autre, fraction apprise sur les fenêtres de la
 * cible avant le lancer, erreur quadratique du servi prévu par aide) : garde 50,4 PV (crédit entier) → 35,3 (a priori seul) → 34,8 (poids 8) ;
 * dégâts 43,6 → 34,6 → 34,2 (poids 8, 16 équivalent) ; PT 4,1 → 1,63 → 1,48 PT (poids 2).
 * Observation : par le module de l'entité seulement (mon poireau à ses tours : `observeAidPhase` au début, `observeAidTurn` à la fin) ; un
 * bulbe ou le poireau d'un autre module garde l'a priori.
 */
export const GUARD_SHARE = 0.386
export const GUARD_HIT_SHARE = 0.222
export const GUARD_WEIGHT = 8
export const DAMAGE_SHARE = 0.587
export const DAMAGE_TURN_SHARE = 0.53
export const DAMAGE_WEIGHT = 8
export const TP_SHARE = 0.338
export const TP_WEIGHT = 2

/** Ce qu'une entité a fait des aides des autres : fenêtres sous un bouclier (touchée ou non), tours sous un boost de dégâts, PT donnés et dépensés. */
export interface AidRecord {
	guardPhases: number
	guardHits: number
	damageTurns: number
	damageDealt: number
	tpTurns: number
	tpGiven: number
	tpSpent: number
}

/** Part servie de chaque sorte d'aide sur une entité ; 1 : le crédit du modèle tel quel. */
export interface AidServed { readonly guard: number; readonly tp: number; readonly damage: number }

/** Crédit du modèle tel quel (tests, lecture du modèle seul). */
export const FULL_SERVICE: AidServed = { guard: 1, tp: 1, damage: 1 }

/** Part d'une sorte à événement (forme de `EnemyProfile.lossFraction` de la fiche 116) : a priori × part apprise des fenêtres servies / sa valeur a priori. */
function eventShare(share: number, rate: number, weight: number, phases: number, served: number): number {
	return phases > 0 ? share * (rate * weight + served) / (rate * (weight + phases)) : share
}

/**
 * Part servie de chaque sorte d'aide sur une entité, d'après ce qu'elle en a fait (`record`, null : rien observé, l'a priori exactement) :
 * garde et dégâts, a priori × (part des fenêtres où l'aide a pu servir, moyenne de son a priori et de l'observé pesés par le poids) / son
 * a priori ; PT, moyenne de l'a priori et des PT dépensés / donnés, pesés par le poids en tours.
 */
export function aidServedOf(record: AidRecord | null): AidServed {
	if (record === null) return { guard: GUARD_SHARE, tp: TP_SHARE, damage: DAMAGE_SHARE }
	const tp = record.tpTurns > 0 && record.tpGiven > 0
		? TP_SHARE + record.tpTurns * (record.tpSpent / record.tpGiven - TP_SHARE) / (TP_WEIGHT + record.tpTurns) : TP_SHARE
	return {
		guard: eventShare(GUARD_SHARE, GUARD_HIT_SHARE, GUARD_WEIGHT, record.guardPhases, record.guardHits),
		tp, damage: eventShare(DAMAGE_SHARE, DAMAGE_TURN_SHARE, DAMAGE_WEIGHT, record.damageTurns, record.damageDealt)
	}
}

/** Ce que chaque entité de ce module a fait des aides reçues (une entrée par entité observée). */
const records = new Map<number, AidRecord>()

/** Part servie des aides sur l'entité `entityId` : apprise si ce module l'observe, sinon l'a priori. */
export function aidServed(entityId: number): AidServed {
	return aidServedOf(records.get(entityId) ?? null)
}

/** Ce que l'entité a fait des aides reçues (journal, tests) ; null : rien observé. */
export function aidRecordOf(entityId: number): Readonly<AidRecord> | null {
	return records.get(entityId) ?? null
}

/** Tests : chaque combat repart de zéro. */
export function resetAidShare(): void {
	records.clear()
}

function recordOf(entityId: number): AidRecord {
	let record = records.get(entityId)
	if (record === undefined) {
		records.set(entityId, record = { guardPhases: 0, guardHits: 0, damageTurns: 0, damageDealt: 0, tpTurns: 0, tpGiven: 0, tpSpent: 0 })
	}
	return record
}

/** Aides d'un autre lanceur actives sur `entity` : un bouclier positif, les PT de ses boosts de PT, un boost de force ou d'agilité. */
function othersAids(entity: Entity): { guard: boolean; tp: number; damage: boolean } {
	const found = { guard: false, tp: 0, damage: false }
	for (const effect of entity.effects ?? []) {
		const caster = typeof effect.caster === "number" ? effect.caster : effect.caster?.id
		if (!(effect.turns > 0) || caster === entity.id) continue
		const stat = statEffectOf(effect.type)?.stat
		const value = signedValueOf(effect)
		if (stat === undefined || !(value > 0)) continue
		if (stat === "absolute" || stat === "relative") found.guard = true
		else if (stat === "tp") found.tp += value
		else if (stat === "strength" || stat === "agility") found.damage = true
	}
	return found
}

/**
 * Au début du tour de `entity` (mon poireau, après `EnemyMemory.observeLosses`) : `lost`, PV perdus depuis la fin de son tour précédent. Un
 * bouclier d'un autre lanceur encore actif a couvert la phase adverse : une fenêtre de garde, servie si `lost` > 0.
 */
export function observeAidPhase(entity: Entity, lost: number): void {
	if (!othersAids(entity).guard) return
	const record = recordOf(entity.id)
	record.guardPhases++
	if (lost > 0) record.guardHits++
}

/**
 * À la fin du tour de `entity` (mon poireau, historique clos) : `tp` PT disponibles du tour, `tpUsed` employés, `dealt` dégâts infligés. Boost
 * de PT d'un autre : ses PT dépensés = min(gain, max(0, employés − (disponibles − gain))) ; boost de dégâts d'un autre : servi si `dealt` > 0.
 */
export function observeAidTurn(entity: Entity, tp: number, tpUsed: number, dealt: number): void {
	const aids = othersAids(entity)
	if (aids.tp > 0) {
		const record = recordOf(entity.id)
		record.tpTurns++
		record.tpGiven += aids.tp
		record.tpSpent += Math.min(aids.tp, Math.max(0, tpUsed - (tp - aids.tp)))
	}
	if (aids.damage) {
		const record = recordOf(entity.id)
		record.damageTurns++
		if (dealt > 0) record.damageDealt++
	}
}

/**
 * Journal : `[Team] aid share #<id>: guard <part> (<touchée>/<fenêtres>), damage <part> (<servis>/<tours>), tp <part> (<dépensés>/<donnés>)`,
 * null sans observation.
 */
export function aidShareLine(entityId: number): string | null {
	const record = records.get(entityId)
	if (record === undefined) return null
	const served = aidServedOf(record)
	return `[Team] aid share #${entityId}: guard ${served.guard.toFixed(2)} (${record.guardHits}/${record.guardPhases}), ` +
		`damage ${served.damage.toFixed(2)} (${record.damageDealt}/${record.damageTurns}), tp ${served.tp.toFixed(2)} (${record.tpSpent}/${record.tpGiven})`
}

/**
 * Part appliquée au crédit d'une aide de la puce `chip` sur l'entité `allyId`, pour le journal (` x<part>`) : protection qui porte un
 * bouclier, `guard` (celle de ses faits, `GuardFacts.served` ; absente : aucune, un bulbe ; vie max seule : aucune, elle n'est pas
 * multipliée) ; boost, celles des sortes que la puce porte (PT, dégâts : ` x<PT>/<dégâts>` si les deux) ; rien pour un soin.
 */
export function aidShareText(kind: "heal" | "boost" | "protect", chip: Chip, allyId: number, guard?: number): string {
	if (kind === "heal") return ""
	let shield = false
	let tp = false
	let damage = false
	for (const feature of featuresOf(chip)) {
		const line = statEffectOf(feature.type)
		if (line === null || line.sign < 0) continue
		if (line.stat === "absolute" || line.stat === "relative") shield = true
		else if (line.stat === "tp") tp = true
		else if (line.stat === "strength" || line.stat === "agility") damage = true
	}
	if (kind === "protect") return guard === undefined || !shield ? "" : ` x${guard.toFixed(2)}`
	const served = aidServed(allyId)
	const parts = [...(tp ? [served.tp] : []), ...(damage ? [served.damage] : [])]
	return parts.length === 0 ? "" : ` x${parts.map((part) => part.toFixed(2)).join("/")}`
}
