// @version:5.8
// file version: 3

/**
 * Mêlées générales du jeu, lues sur le type du combat (`Fight.type`, pont `objects.js` : `getFightType` ; valeurs de `State.java` du moteur
 * leek-wars-generator : solo 0, éleveur 1, équipe 2, battle royale 3, guerre 5, chasse aux coffres 6, colosse 7). Chaque poireau y a son
 * propre camp (`State.addEntity`, `Entity.side`) : le jeu rend donc tous les autres dans `getEnemies`. Le livre garde sa question (« qui est
 * mon ennemi ? ») et ses poids, que chaque IA déclare par situation (`LeekProfile.when`, `SituationProfile.ts`) : aucune règle à part.
 * - battle royale : le dernier vivant gagne tout ; +2 de puissance à tous par tour, +10 (+ la moitié de celle de sa victime) à qui porte le
 *   coup de grâce (`State.onEntityDie`, `giveBRPower`). Tous les autres sont des ennemis : cibles et sources de danger.
 * - chasse aux coffres : tous les vivants gagnent quand le dernier coffre s'ouvre (`Fight.computeWinner`), personne sinon. Les coffres sont
 *   les cibles (`Targets.livingTargets`) ; les autres joueurs ne sont que des sources de danger.
 * Capture du drapeau (type 8) n'est pas une mêlée : deux camps, chacun avec son drapeau (`CaptureFlag.ts`).
 * Type absent (objet factice, ancien moteur) : aucun mode, jeu inchangé.
 */
const BATTLE_ROYALE = 3
const CHEST_HUNT = 6
/** Types complets du moteur (`State.FULL_TYPE_BATTLE_ROYALE` ; `FULL_TYPE_CHEST_HUNT_GARDEN`, `_AUTO`) : acceptés aussi, aucun type court ne les vaut. */
const FULL_BATTLE_ROYALE = 15
const FULL_CHEST_HUNT: readonly number[] = [22, 23]
/** Capture du drapeau (`State.TYPE_CAPTURE_FLAG` = 8 ; types complets `FULL_TYPE_CAPTURE_FLAG_GARDEN` 26 et `_AUTO` 27). */
const CAPTURE_FLAG = 8
const FULL_CAPTURE_FLAG: readonly number[] = [26, 27]

function fightType(): number | null {
	if (typeof Fight === "undefined") return null
	const type = Fight.type
	return typeof type === "number" ? type : null
}

const royal = (type: number | null): boolean => type !== null && (type === (Fight.Type?.BATTLE_ROYALE ?? BATTLE_ROYALE) || type === FULL_BATTLE_ROYALE)
const hunt = (type: number | null): boolean => type !== null && (type === (Fight.Type?.CHEST_HUNT ?? CHEST_HUNT) || FULL_CHEST_HUNT.includes(type))

/** Battle royale (`FIGHT_TYPE_BATTLE_ROYALE`). Lecture absente (mocks, moteur ancien) : faux. */
export function isBattleRoyale(): boolean {
	return royal(fightType())
}

/** Chasse aux coffres (`FIGHT_TYPE_CHEST_HUNT`). */
export function isChestHunt(): boolean {
	return hunt(fightType())
}

/**
 * Capture du drapeau (`FIGHT_TYPE_CAPTURE_FLAG`, mise à jour 3.07) : deux équipes, un drapeau invincible par équipe posé au centre de sa zone
 * (13 cases) ; gagne l'équipe qui fait s'arrêter le drapeau adverse dans sa propre zone, sinon nul au bout de 64 tours. Un poireau tué revient
 * dans sa zone 2 tours plus tard avec toute sa vie (`State.respawnDeadLeeks`).
 */
export function isCaptureFlag(): boolean {
	const type = fightType()
	return type !== null && (type === (Fight.Type?.CAPTURE_FLAG ?? CAPTURE_FLAG) || FULL_CAPTURE_FLAG.includes(type))
}

/** Mêlée générale : battle royale ou chasse aux coffres. */
export function isFreeForAll(): boolean {
	const type = fightType()
	return royal(type) || hunt(type)
}

/** Finale d'une battle royale : il reste au plus ce nombre de poireaux adverses (situation `finale`, `SituationProfile.ts`). */
export const MELEE_DUEL = 4
