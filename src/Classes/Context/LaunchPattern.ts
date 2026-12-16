// @version:5.8
// file version: 4

/**
 * Types de lancer (constantes officielles LAUNCH_TYPE_*, `Item.LaunchType.*` en TypeScript). Les valeurs
 * numériques sont documentées (LAUNCH_TYPE_LINE = 1) ; elles sont recopiées ici pour ne pas dépendre
 * d'un global absent des mocks de test.
 */
export const LAUNCH_TYPE = {
	LINE: 1,
	DIAGONAL: 2,
	STAR: 3,
	STAR_INVERTED: 4,
	DIAGONAL_INVERTED: 5,
	LINE_INVERTED: 6,
	CIRCLE: 7
} as const

/** Bits du masque (moteur `Map.verifyRange`, voir `isCellInLaunchPattern`). */
const BIT_LINE = 1
const BIT_DIAGONAL = 2
const BIT_OTHER = 4

/** Masque de chaque type de lancer valide (indice 1..7) ; appelé pour chaque case de tir, une lecture au lieu de la vérification du type. */
const PATTERN_MASKS: readonly (number | undefined)[] = [undefined, 1, 2, 3, 4, 5, 6, 7]

/** Type de lancer par défaut quand il est absent ou invalide : tout est permis (CIRCLE). */
export const DEFAULT_LAUNCH_TYPE = LAUNCH_TYPE.CIRCLE

/**
 * Le décalage (dx, dy) de la cible par rapport au lanceur est-il permis par le type de lancer ?
 *
 * Moteur officiel (`Map.verifyRange`, leek-wars-generator, lu) : `launchType` est un masque de bits : 1 = cases alignées en ligne
 * (dx == 0 ou dy == 0), 2 = diagonales (|dx| == |dy|), 4 = toutes les autres cases ; la case du lanceur (0, 0) est TOUJOURS permise,
 * quel que soit le motif (« Même cellule, OK »), la portée restant vérifiée à part (`ItemReach.launchAllowed`). LINE=1 → lignes ;
 * DIAGONAL=2 → diagonales ; STAR=3 → lignes + diagonales ; STAR_INVERTED=4 → autres cases (prisme : lancé sur soi) ; DIAGONAL_INVERTED=5 →
 * lignes + autres ; LINE_INVERTED=6 → diagonales + autres ; CIRCLE=7 → tout.
 *
 * `launchType` absent, non entier ou hors de 1..7 : traité comme CIRCLE (tout permis), sans lever. CIRCLE : vrai sans calcul (fiche 187 : la
 * plupart des lancers ; appelé pour chaque case de tir, c'était 2 % des opérations du tour).
 */
export function isCellInLaunchPattern(launchType: number | null | undefined, dx: number, dy: number): boolean {
	if (launchType === LAUNCH_TYPE.CIRCLE) return true
	// Masque du type (`PATTERN_MASKS`) : absent pour un type absent, non entier ou hors de 1..7, alors CIRCLE.
	const mask = PATTERN_MASKS[launchType as number] ?? DEFAULT_LAUNCH_TYPE
	// Ligne (dont la case du lanceur, toujours permise : dx === dy === 0), puis diagonale (|dx| == |dy|), puis les autres cases.
	if (dx === 0 || dy === 0) return dx === dy || (mask & BIT_LINE) !== 0
	if (dx === dy || dx === -dy) return (mask & BIT_DIAGONAL) !== 0
	return (mask & BIT_OTHER) !== 0
}
