// @version:5.8
// file version: 11
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { huntsColossus, isColossusFight } from "./ColossusMode.js"
import { isBattleRoyale, isCaptureFlag, isChestHunt, isFreeForAll, MELEE_DUEL } from "./Context/FightMode.js"
import { isChest, isFlag, isSummon, isTurret } from "./Context/Targets.js"
import { fightRole, isAiTournament } from "./ImposedProfile.js"
import type { LeekProfile } from "./LeekProfile.js"
import type { PlanWeights } from "./Plannification/BookObjective.js"

/**
 * PROFIL PAR SITUATION (décision de l'éleveur du 14 décembre 2026 : « on fait évoluer la tactique sans modifier le moteur »). Chaque IA déclare
 * dans son fichier `Main/` les ÉCARTS de ses poids selon la situation du combat :
 * `new LeekProfile({ … }).when(SITUATION.solo, { selfHeal: SELF_HEAL.accessoire })`. Un poids non déclaré garde sa valeur du profil.
 *
 * Situations, lues sur le type du combat (`Fight.type`, valeurs de `Context/FightMode.ts`) :
 * - `solo` (0), `eleveur` (1), `equipe` (2) et guerre (5) : deux camps de poireaux, comme en équipe ;
 * - `drapeau` : Capture du drapeau (8), deux camps qui jouent aussi les règles de l'équipe : ses écarts s'ajoutent à ceux d'`equipe`. Un poireau
 *   tué y revient 2 tours plus tard avec toute sa vie, et tuer ne gagne pas : seul le drapeau compte (`Brain/CaptureFlag.ts`) ;
 * - `colosse` (7) : chasseur du colosse seulement (`ColossusMode.huntsColossus`) ; quand je suis le colosse, aucune situation ;
 * - `battleRoyale` (3), `chasse` (6) ;
 * - `finale` : battle royale où il reste au plus `MELEE_DUEL` poireaux adverses vivants ; ses écarts s'ajoutent à ceux de `battleRoyale`.
 * Tournoi d'IA (poireaux imposés, `ImposedProfile.ts`) : aucune situation de type, sauf `battleRoyale` et `finale` ; les moments ci-dessous y valent.
 *
 * MOMENTS du combat (décision de l'éleveur du 15 décembre 2026 : les poids peuvent évoluer en cours de bataille, quel que soit le mode), relus
 * à chaque tour et ajoutés après le type du combat, type inconnu compris :
 * - `surnombre` / `inferiorite` : plus (moins) de poireaux vivants dans mon camp, moi compris, qu'en face (invocations et tourelles à part) ;
 *   jamais en mêlée générale (chacun y est seul dans son camp) ni contre le colosse ;
 * - `allieTombe` : au moins un poireau de mon camp est mort (invocations et tourelles à part) ;
 * - `retard` : mon camp perd la course aux dégâts : la part de vie qui reste à ses poireaux (vie restante sur vie maximale, morts compris) est
 *   inférieure d'au moins `RACE_GAP` à celle des poireaux d'en face ; jamais en mêlée générale ni contre le colosse ;
 * - `protege` : un poireau ennemi vivant porte au moins `PROTECTED_SHIELD` de bouclier absolu (décision de l'éleveur du 20 décembre 2026 :
 *   contre LeekWaled, 7 défaites sur 7, Kassbi sautait au contact sous un bouclier frais de 204, pour 280 dégâts et 920 reçus ensuite) ;
 * - `renforce` : l'adversaire se renforce sans me toucher. Aucun vivant de mon camp (moi, alliés, invocations) n'a perdu de PV ni disparu depuis
 *   au moins `QUIET_TURNS` de mes tours, et un poireau ennemi vivant porte un bouclier (absolu ou relatif) ou a une invocation vivante
 *   (décision de l'éleveur du 21 décembre 2026, combat 56185523 : Poireaujectile attend 11 tours hors de portée pendant que
 *   BernardLeSuperPoireau, qui ne tire pas, pose Mur et Solidification et invoque deux bulbes qui le soignent). Le premier PV perdu par mon
 *   camp l'arrête ; jamais en mêlée générale ni contre le colosse ;
 * - `blesse` : il me reste au plus `WOUNDED` de ma vie maximale.
 * Une déclaration peut réunir plusieurs situations (`when([SITUATION.battleRoyale, SITUATION.blesse], …)`) : elle ne vaut que si toutes
 * tiennent, et passe après les déclarations d'une seule situation.
 * Les écarts s'appliquent dans cet ordre, le dernier l'emporte : type, `finale`, `surnombre` ou `inferiorite`, `allieTombe`, `retard`, `renforce`, `protege`,
 * `blesse`.
 *
 * Ordre : profil de l'IA, puis la règle du mode colosse (`ColossusMode.ts`), puis les écarts déclarés, qui l'emportent sur elle ; la posture
 * d'assaut (`Team/TeamStance.ts`) s'applique ensuite. Battle royale et chasse aux coffres n'ont aucune règle à part : tout y passe par ces
 * écarts. Les bulbes gardent leur profil. Sans écart déclaré pour la situation : le profil reçu est rendu tel quel. Ligne
 * `[Profile] situation <noms>: <poids> <avant> -> <après>, …` (essentielle) à chaque changement de situation déclarée.
 */
export const SITUATION = {
	solo: "solo",
	eleveur: "eleveur",
	equipe: "equipe",
	colosse: "colosse",
	battleRoyale: "battleRoyale",
	chasse: "chasse",
	drapeau: "drapeau",
	finale: "finale",
	surnombre: "surnombre",
	inferiorite: "inferiorite",
	allieTombe: "allieTombe",
	retard: "retard",
	renforce: "renforce",
	protege: "protege",
	blesse: "blesse"
} as const

export type Situation = typeof SITUATION[keyof typeof SITUATION]

/** `FIGHT_TYPE_*` du moteur (`State.java`), en repli si `Fight.Type` est absent. */
const SOLO = 0
const FARMER = 1
const TEAM = 2
const WAR = 5

/** Situation `blesse` : part de ma vie maximale, au plus. */
export const WOUNDED = 0.5

/** Situation `protege` : bouclier absolu d'un poireau ennemi, au moins (casque, bouclier et armure d'un poireau à 240 de résistance : 204). */
export const PROTECTED_SHIELD = 150

/** Situation `retard` : écart de part de vie restante, au moins, entre les poireaux d'en face et ceux de mon camp. */
export const RACE_GAP = 0.15

/** Situation `renforce` : nombre de mes tours, au moins, depuis la dernière perte de PV de mon camp (le début du combat compte comme une perte). */
export const QUIET_TURNS = 3

/** Vie de mon camp au dernier tour observé, tour de cette observation et tour de la dernière perte (`renforce`). */
let campLife = new Map<number, number>()
let campSeenTurn = -1
let campHurtTurn = 0

/** Tours depuis la dernière perte de PV ou disparition d'un vivant de mon camp ; observé une fois par tour (idempotent). null : tour inconnu. */
function quietTurns(me: Entity): number | null {
	const turn = Fight.turn
	if (typeof turn !== "number") return null
	if (turn !== campSeenTurn) {
		const camp = new Map<number, number>()
		for (const entity of [...Fight.getAllies(), me]) if (entity.life > 0) camp.set(entity.id, entity.life)
		if (campSeenTurn >= 0) {
			for (const [id, life] of campLife) {
				const now = camp.get(id)
				if (now === undefined || now < life) campHurtTurn = turn
			}
		}
		campLife = camp
		campSeenTurn = turn
	}
	return turn - campHurtTurn
}

/** Un poireau ennemi vivant porte un bouclier, ou une invocation ennemie est vivante. */
function foesReinforced(): boolean {
	return Fight.getEnemies().some((enemy) => enemy.life > 0 && !isChest(enemy) && !isTurret(enemy) &&
		!isFlag(enemy) && (isSummon(enemy) || (enemy.absoluteShield ?? 0) > 0 || (enemy.relativeShield ?? 0) > 0))
}

/** Poireau vivant (ni invocation, ni tourelle, ni drapeau). */
const leek = (entity: Entity): boolean => entity.life > 0 && !isSummon(entity) && !isTurret(entity) && !isFlag(entity)

/** Poireau, vivant ou mort (ni invocation, ni tourelle, ni coffre, ni drapeau). */
const anyLeek = (entity: Entity): boolean => !isSummon(entity) && !isTurret(entity) && !isChest(entity) && !isFlag(entity)

/** Part de vie restante de ces poireaux, morts compris (vie 0) ; null : aucun. */
function lifeShare(entities: readonly Entity[]): number | null {
	let life = 0
	let max = 0
	for (const entity of entities) {
		if (!anyLeek(entity)) continue
		life += Math.max(0, entity.life)
		max += entity.maxLife
	}
	return max > 0 ? life / max : null
}

/** Poireaux adverses vivants (ni invocation, ni tourelle, ni coffre : `Targets.isChest`). */
function livingFoes(): number {
	return Fight.getEnemies().filter((enemy) => leek(enemy) && !isChest(enemy)).length
}

/** Situations du type de combat ; vide : type inconnu, ou colosse quand je suis le colosse. */
function modeSituations(me: Entity, type: number): Situation[] {
	if (isColossusFight()) return huntsColossus(me) ? [SITUATION.colosse] : []
	if (isBattleRoyale()) return livingFoes() <= MELEE_DUEL ? [SITUATION.battleRoyale, SITUATION.finale] : [SITUATION.battleRoyale]
	if (isChestHunt()) return [SITUATION.chasse]
	if (isCaptureFlag()) return [SITUATION.equipe, SITUATION.drapeau]
	if (type === (Fight.Type?.SOLO ?? SOLO)) return [SITUATION.solo]
	if (type === (Fight.Type?.FARMER ?? FARMER)) return [SITUATION.eleveur]
	if (type === (Fight.Type?.TEAM ?? TEAM) || type === (Fight.Type?.WAR ?? WAR)) return [SITUATION.equipe]
	return []
}

/** Moments du combat ce tour (nombres des deux camps, pertes de mon camp, boucliers ennemis, ma vie), dans l'ordre d'application. */
function moments(me: Entity): Situation[] {
	const found: Situation[] = []
	if (!isFreeForAll() && !isColossusFight()) {
		const foes = livingFoes()
		const mine = Fight.getAllies().filter((ally) => ally.id !== me.id && leek(ally)).length + 1
		if (foes > 0 && mine > foes) found.push(SITUATION.surnombre)
		else if (mine < foes) found.push(SITUATION.inferiorite)
		const allies = Fight.getAllies().filter((ally) => ally.id !== me.id)
		if (allies.some((ally) => anyLeek(ally) && ally.life <= 0)) found.push(SITUATION.allieTombe)
		const ours = lifeShare([me, ...allies])
		const theirs = lifeShare(Fight.getEnemies())
		if (ours !== null && theirs !== null && ours <= theirs - RACE_GAP) found.push(SITUATION.retard)
		const quiet = quietTurns(me)
		if (quiet !== null && quiet >= QUIET_TURNS && foesReinforced()) found.push(SITUATION.renforce)
	}
	if (Fight.getEnemies().some((enemy) => leek(enemy) && !isChest(enemy) && (enemy.absoluteShield ?? 0) >= PROTECTED_SHIELD)) found.push(SITUATION.protege)
	if (me.life <= WOUNDED * me.maxLife) found.push(SITUATION.blesse)
	return found
}

/**
 * Combat d'équipe, guerre ou Capture du drapeau (types 2, 5 et 8), tournoi d'IA compris : l'ennemi partage ses tirs entre plusieurs poireaux de mon camp. Lu par la
 * courbe de mort du livre (`LEEK_DEATH_TEAM`, `BookPlanner.ts`).
 */
export function isTeamFight(): boolean {
	if (typeof Fight === "undefined") return false
	const type = Fight.type
	return type === (Fight.Type?.TEAM ?? TEAM) || type === (Fight.Type?.WAR ?? WAR) || isCaptureFlag()
}

/**
 * `me` joue-t-il les règles du combat d'équipe : carte de danger réduite aux ennemis qui me visent (`Context/ThreatTargets.ts`) et camp passif
 * (`BookLead.campPassiveScale`) ? Hors tournoi d'IA : les situations `equipe` et `eleveur`. En tournoi d'IA (manches Équipe et Guerre, 18 décembre 2026 : 304
 * combats de guerre à 8 contre 8, poireaux à 4 cœurs), la carte des 8 ennemis coûtait 0,8 à 1 M d'opérations sur 4 M et le livre était coupé avant
 * la fin de son premier niveau à un tour sur trois : 28 % de tours sans puce ni tir, contre 4 % au top 10. Les frappeurs et les renforts
 * (`ImposedProfile.fightRole`) et les invocations y jouent donc ces règles ; le soigneur garde la carte entière (il reste à l'abri et soigne :
 * au rejeu, la carte réduite lui faisait soigner moins et sauter plus). Les écarts de poids par situation restent hors du tournoi d'IA.
 */
export function playsTeamRules(me: Entity): boolean {
	// Combat d'éleveur (quatre contre quatre, contre l'équipe d'EdRawaled, 22 décembre 2026) : l'adversaire concentre ses coups sur notre
	// frappeur, mais la carte de nos soutiens comptait tous ses poireaux ; ils posaient un bouclier dans 40 % de leurs tours, suivi d'un coup reçu
	// une fois sur dix. Hors tournoi d'IA, la situation `eleveur` joue donc aussi ces règles.
	if (!isAiTournament() && situationsOf(me).includes(SITUATION.eleveur)) return true
	if (!isTeamFight()) return false
	if (!isAiTournament()) return situationsOf(me).includes(SITUATION.equipe)
	if (isSummon(me)) return true
	const role = fightRole(me)
	return role === "frappeur" || role === "renfort"
}

/**
 * Situations de `me` ce tour : type du combat puis moments, de la plus générale à la plus précise (les écarts de la dernière l'emportent). En
 * tournoi d'IA, les moments seuls : le type y est imposé, et seule une entrée qui déclare des écarts pour un moment change de jeu. Exception :
 * la manche Battle royale y garde ses situations `battleRoyale` et `finale`. C'est le seul mode du tournoi où chacun joue seul contre tous, et
 * le classement y compte le rang de mort : un profil réglé pour les combats à deux camps y fait mourir tôt (manche du 26 décembre 2026).
 */
export function situationsOf(me: Entity): Situation[] {
	if (typeof Fight === "undefined") return []
	const type = Fight.type
	if (isAiTournament()) return isBattleRoyale() && typeof type === "number" ? [...modeSituations(me, type), ...moments(me)] : moments(me)
	if (typeof type !== "number") return []
	return [...modeSituations(me, type), ...moments(me)]
}

/**
 * Déclarations de `profile` qui valent dans ces situations, dans l'ordre d'application : d'abord celles d'une seule situation (ordre de
 * `situations`), puis celles de plusieurs situations toutes réunies (ordre des déclarations).
 */
export function declaredKeys(profile: LeekProfile, situations: readonly Situation[]): string[] {
	const keys: string[] = situations.filter((situation) => profile.situations.has(situation))
	for (const key of profile.situations.keys()) {
		if (key.includes("+") && key.split("+").every((part) => (situations as readonly string[]).includes(part))) keys.push(key)
	}
	return keys
}

/** Écarts déclarés par `profile` pour ces situations, fusionnés dans l'ordre de `declaredKeys` ; null : aucun. */
export function declaredWeights(profile: LeekProfile, situations: readonly Situation[]): Partial<PlanWeights> | null {
	let merged: Partial<PlanWeights> | null = null
	for (const key of declaredKeys(profile, situations)) merged = { ...(merged ?? {}), ...profile.situations.get(key) }
	return merged
}

/** Profil joué par profil reçu et par situations (clé : leurs noms) : construit une fois ; dernière clé journalisée par entité. */
let played = new WeakMap<LeekProfile, Map<string, LeekProfile>>()
let told = new Map<number, string>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetSituationProfiles(): void {
	played = new WeakMap()
	told = new Map()
	campLife = new Map()
	campSeenTurn = -1
	campHurtTurn = 0
}

/**
 * Profil joué ce tour par `me` : `profile` (celui de l'IA, déjà passé par la règle du mode) avec les écarts qu'il déclare pour la situation
 * du tour ; `profile` lui-même sans écart déclaré. La copie dit le récit de `profile` (même curseur).
 */
export function situationProfile(profile: LeekProfile, me: Entity): LeekProfile {
	const situations = situationsOf(me)
	const declared = declaredWeights(profile, situations)
	const key = declared === null ? "" : declaredKeys(profile, situations).join(", ")
	if ((told.get(me.id) ?? "") !== key) {
		told.set(me.id, key)
		if (declared === null) {
			log(`[Profile] situation: none declared, profile of the AI`, LOG_CONTEXT.STRATEGY, { essential: true })
		} else {
			const before = profile.weights
			const changes = (Object.keys(declared) as Array<keyof PlanWeights>).map((name) => `${name} ${before[name]} -> ${declared[name]}`)
			log(`[Profile] situation ${key}: ${changes.join(", ")}`, LOG_CONTEXT.STRATEGY, { essential: true })
		}
	}
	if (declared === null) return profile
	let byKey = played.get(profile)
	if (byKey === undefined) played.set(profile, byKey = new Map())
	let copy = byKey.get(key)
	if (copy === undefined) byKey.set(key, copy = profile.withWeights(declared).tellsLike(profile))
	return copy
}
