// @version:5.8
// file version: 4
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { isChest, isSummon, isTurret } from "./Context/Targets.js"
import type { LeekProfile } from "./LeekProfile.js"
import type { PlanWeights } from "./Plannification/BookObjective.js"
import { DEFENSE, PROGRESS, SURVIVAL } from "./Plannification/WeightLevels.js"

/**
 * MODE COLOSSE (`Fight.type` = `Fight.Type.COLOSSUS`, 7 ; décision de l'éleveur du 14 décembre 2026 : « garder le concept du livre, jouer sur
 * qui est un ennemi et qui ne l'est pas »). Règles du moteur (`State.java`, `EffectMultiplyStats.java`) : une vingtaine de poireaux d'éleveurs
 * différents, tous alliés, contre le poireau d'un joueur dont toutes les caractéristiques (vie, force, PT, PM, résistance…) sont multipliées
 * par 3 au départ, puis par 4 au tour 6, 5 au tour 11, +1 tous les 5 tours. Combat 55826129 (GrosPoivreau, v79) : danger 2 722 sur toutes
 * les cases pour 1 258 PV, le livre a fui dans un coin au tour 1 (un plan à 341 dégâts écarté), s'y est enfermé (5 à 7 cases atteignables),
 * a passé 4 tours sans un PT et est mort au tour 7 sans un dégât.
 *
 * Le livre joue tel quel ; seuls changent, pour le camp des chasseurs (jamais quand je suis le colosse) :
 * - mes POIDS (`colossusWeights`) : `defense` indifferent (aucune case n'est sûre, se cacher ne sauve rien et le colosse grossit tous les 5
 *   tours : chaque tour sans tir joue contre nous), `survival` kamikaze (16 décembre 2026, combat 55918431 : à 26 cases du colosse, danger 5 806, le coût de mort à `temeraire` valait 1 157 points par case mortelle contre 18 de progrès ; GrosPoivreau a reculé vers la seule case non mortelle et y est resté 3 tours sans un PT), `progress` au moins fonceur ; les autres poids restent ceux
 *   du profil. Les bulbes gardent leur profil.
 * - QUI EST UN ALLIÉ du livre (`colossusAllies`) : les poireaux d'un autre éleveur ne sont ni soignés, ni boostés, ni comptés comme mes
 *   soigneurs (ils jouent leur IA, sans nos messages) ; ils restent des obstacles et des corps que mes tirs de zone épargnent
 *   (`friendsOf` lit `Fight.getAllies()`), et partagent toujours les tirs de l'ennemi (`teamLeeks`). Au tour 1 du combat 55826129, 19 alliés
 *   coûtaient 9 M d'opérations et coupaient la recherche au niveau 1.
 * - QUI EST UN CORPS TUABLE de la carte de danger (`TurnObservation.observeThreatMap`) : les nôtres seuls. La carte reste calculée, avec le
 *   colosse pour seule source de danger ; un poireau d'un autre éleveur y reste un obstacle en place, comme un rocher, au lieu d'ouvrir une
 *   option « le colosse le tue d'abord, puis tire » par corps (le colosse peut tuer chacun d'eux : mesuré, 4,5 M d'opérations au tour 1
 *   avec 22 alliés, 1,9 M sans, même danger sur les cases lues).
 * Ligne `[Colossus] hunters' mode: …` (essentielle) au premier tour joué. Non mesuré en combat.
 */

/** `FIGHT_TYPE_COLOSSUS` du moteur (`State.TYPE_COLOSSUS`), en repli si `Fight.Type` est absent. */
const COLOSSUS = 7
/** Types complets du moteur (`State.FULL_TYPE_COLOSSUS_GARDEN`, `_AUTO`) : acceptés aussi, aucun type court ne vaut 24 ou 25. */
const FULL_COLOSSUS: readonly number[] = [24, 25]

/** Combat de colosse. Lecture absente (mocks, moteur ancien) : faux. */
export function isColossusFight(): boolean {
	const type = Fight.type
	return typeof type === "number" && (type === (Fight.Type?.COLOSSUS ?? COLOSSUS) || FULL_COLOSSUS.includes(type))
}

/** Poireau : ni invocation, ni tourelle, ni coffre (un coffre du colosse est dans le camp d'en face pour le jeu, `Fight.getEnemies`). */
const isLeek = (entity: Entity): boolean => !isSummon(entity) && !isTurret(entity) && !isChest(entity)

/** Camp des chasseurs : combat de colosse où le camp d'en face compte un seul poireau et le mien plusieurs (le colosse joue seul). */
function huntingNow(me: Entity): boolean {
	if (!isColossusFight()) return false
	const foes = Fight.getEnemies().filter(isLeek).length
	const friends = Fight.getAllies().filter((ally) => ally.id !== me.id && isLeek(ally)).length + 1
	return foes === 1 && friends > 1
}

/** Poids des chasseurs, depuis ceux du profil : seuls la défense, la survie et le progrès bougent. */
export function colossusWeights(base: PlanWeights): PlanWeights {
	return {
		...base,
		defense: DEFENSE.indifferent,
		survival: SURVIVAL.kamikaze,
		progress: Math.max(base.progress, PROGRESS.fonceur)
	}
}

/** Verdict par entité (`id`), lu une fois par combat : les effectifs du tour 1 désignent le colosse. */
let hunters = new Map<number, boolean>()
/** Profil des chasseurs par profil de base (un par IA : construit une fois). */
let profiles = new WeakMap<LeekProfile, LeekProfile>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetColossusMode(): void {
	hunters = new Map()
	profiles = new WeakMap()
}

/** `me` chasse le colosse dans ce combat (verdict du premier appel, gardé). */
export function huntsColossus(me: Entity): boolean {
	let known = hunters.get(me.id)
	if (known === undefined) hunters.set(me.id, known = huntingNow(me))
	return known
}

/**
 * Profil joué par `me` : `base` hors colosse (et quand je suis le colosse), sa copie aux poids des chasseurs sinon ; une ligne de journal au
 * premier appel du combat.
 */
export function colossusProfile(base: LeekProfile, me: Entity): LeekProfile {
	const first = !hunters.has(me.id)
	if (!huntsColossus(me)) return base
	let played = profiles.get(base)
	if (played === undefined) profiles.set(base, played = base.withWeights(colossusWeights(base.weights)))
	if (first) {
		const before = base.weights
		const after = played.weights
		log(`[Colossus] hunters' mode: defense ${before.defense} -> ${after.defense}, survival ${before.survival} -> ${after.survival}, ` +
			`progress ${before.progress} -> ${after.progress}; allies of other farmers are not supported`, LOG_CONTEXT.STRATEGY, { essential: true })
	}
	return played
}

/** Alliés que le livre soutient et dont il attend des soins : tous hors colosse, ceux que `kin` reconnaît (les nôtres) en chasse au colosse. */
export function colossusAllies(me: Entity, allies: readonly Entity[], kin: (ally: Entity) => boolean): Entity[] {
	return huntsColossus(me) ? allies.filter(kin) : [...allies]
}
