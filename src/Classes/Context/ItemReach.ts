// @version:5.8
// file version: 1
import { isCellInLaunchPattern } from "./LaunchPattern.js"

/**
 * Lancer légal et cibles exactes d'un item, comme le moteur (leek-wars-generator) : où il se lance (`Map.verifyRange`), quelles entités
 * de sa zone chaque effet atteint (`Attack.filterTarget`, `MODIFIER_ON_CASTER`) et avec quel facteur (`Attack.getPowerForCell`). Un seul
 * code pour mes items, ceux de mes bulbes, de mes alliés et des ennemis (fiche 141). La valeur d'un item sur une entité est la somme des
 * effets qui l'atteignent : un item qui ne l'atteint pas ne lui apporte rien.
 */

/** Cibles d'une feature (`Effect.java`, constantes `EFFECT_TARGET_*`) : le moteur exige le bit de CHAQUE critère que l'entité remplit. */
export const TARGET_ENEMIES = 1
export const TARGET_ALLIES = 2
export const TARGET_CASTER = 4
export const TARGET_NON_SUMMONS = 8
export const TARGET_SUMMONS = 16
/** Effet appliqué au seul lanceur, d'où qu'il vise (`EFFECT_MODIFIER_ON_CASTER`, `Attack.applyOnCell`) ; il n'atteint personne d'autre. */
export const MODIFIER_ON_CASTER = 4

/**
 * Bits qu'une entité exige des cibles d'une feature (`filterTarget`) : son camp vu du lanceur (`enemy`), le lanceur lui-même (`self` : alliés
 * et lanceur), invocation ou non (`summoned`). Le lanceur poireau : 14 ; bulbe : 22 ; poireau allié : 10 ; bulbe allié : 18 ; ennemi : 9, 17.
 */
export function targetBits(enemy: boolean, self: boolean, summoned: boolean): number {
	return (enemy ? TARGET_ENEMIES : TARGET_ALLIES) | (self ? TARGET_CASTER : 0) | (summoned ? TARGET_SUMMONS : TARGET_NON_SUMMONS)
}

/** Le lanceur lui-même, poireau ou invocation (`summoned`). */
export const selfBits = (summoned: boolean): number => targetBits(false, true, summoned)
/** Un allié du lanceur autre que lui, poireau ou invocation. */
export const allyBits = (summoned: boolean): number => targetBits(false, false, summoned)
/** Le lanceur poireau (14 : alliés, lanceur, non-invocations) : cible par défaut des gains de boost (`ShotPlan.strengthBoostOf`…). */
export const SELF_LEEK = selfBits(false)

/** Les cibles `targets` d'une feature retiennent-elles une entité de bits `bits` (tous exigés) ? Illisibles (non entières, < 0) : oui. */
export function targetsKeep(targets: number, bits: number): boolean {
	return !Number.isInteger(targets) || targets < 0 || (targets & bits) === bits
}

/**
 * La feature atteint-elle une entité de bits `bits` placée dans la zone du lancer ? « Sur le lanceur » (`ON_CASTER`) : le lanceur seul
 * (bit `TARGET_CASTER`), d'où qu'il vise ; sinon ses cibles (`targetsKeep`). Modificateurs illisibles (objets factices) : aucun.
 */
export function featureReaches(feature: Feature, bits: number): boolean {
	const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
	if ((modifiers & MODIFIER_ON_CASTER) !== 0) return (bits & TARGET_CASTER) !== 0
	return targetsKeep(feature.targets, bits)
}

/**
 * Une feature multipliée de cibles `mask` (`multipliedTargets`) compte-t-elle une entité du camp du tireur (`allied`) ou de l'autre,
 * invocation ou non (`summoned`) ? `mask` < 0 (cibles illisibles) : toute entité. Le tireur à part (`TARGET_CASTER`). Carte de danger
 * (`ThreatMap.targetCount`) et livre (`BookBeam.ts`, `countsOf`).
 */
export function countsEntity(mask: number, allied: boolean, summoned: boolean): boolean {
	return targetsKeep(mask, targetBits(!allied, false, summoned))
}

/**
 * La feature d'un item atteint-elle sa cible, un ennemi de son lanceur (invocation : `summoned`) ? Items ennemis (carte de danger) et les
 * miens (livre, `BookItem.bookItemOf`). « Sur le lanceur » : non. Cibles ou modificateurs illisibles (objets factices des tests) : oui.
 */
export function reachesTarget(feature: Feature, summoned: boolean): boolean {
	return featureReaches(feature, targetBits(true, false, summoned))
}

/**
 * La feature d'un de mes items atteint-elle une entité de MON camp autre que moi (allié poireau, bulbe ; `summoned`) dans sa zone ? Mes coups
 * de zone sur mes alliés (fiche 128, `BookItem.bookItemOf`), mes soutiens d'allié.
 */
export function reachesAlly(feature: Feature, summoned: boolean): boolean {
	return featureReaches(feature, allyBits(summoned))
}

/** Portées et motif d'un lancer (`ItemInfo`, valeurs brutes de l'item). */
export interface LaunchInfo {
	readonly minRange: number
	readonly maxRange: number
	readonly launchType: number | undefined
}

/**
 * Lancer permis de la case du lanceur vers la case de décalage (dx, dy) (moteur `Map.verifyRange`) : distance de Manhattan entre la portée
 * min et la portée max, puis la case du lanceur toujours permise par le motif, sinon le motif (`isCellInLaunchPattern`). Ligne de vue :
 * vérifiée par l'appelant (aucune sur sa propre case). Sur soi (0, 0) : `castsOnSelf`.
 */
export function launchAllowed(info: LaunchInfo, dx: number, dy: number): boolean {
	const distance = Math.abs(dx) + Math.abs(dy)
	return distance >= info.minRange && distance <= info.maxRange && isCellInLaunchPattern(info.launchType, dx, dy)
}

/**
 * L'item se lance-t-il sur la propre case du lanceur (`launchAllowed` en (0, 0) : portée min 0, motif toujours permis, aucune ligne de vue) ?
 * Mes boosts et soutiens sur moi (`useChip(chip, me)`), ceux d'un ennemi sur lui. Portée min illisible (objets factices) : oui.
 */
export function castsOnSelf(info: Pick<LaunchInfo, "minRange">): boolean {
	return !(info.minRange > 0)
}

/** Décalage (dx, dy) d'une case de la zone d'effet par rapport à la case visée. */
export type AreaOffset = readonly [number, number]

/** Décalages non nuls du carré de rayon `radius` gardés par `keep`, par distance de Manhattan croissante (tri stable). */
function areaMask(radius: number, keep: (dx: number, dy: number) => boolean): AreaOffset[] {
	const offsets: AreaOffset[] = []
	for (let dx = -radius; dx <= radius; dx++) {
		for (let dy = -radius; dy <= radius; dy++) {
			if ((dx !== 0 || dy !== 0) && keep(dx, dy)) offsets.push([dx, dy])
		}
	}
	return offsets.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]))
}

const circleMask = (radius: number): AreaOffset[] => areaMask(radius, (dx, dy) => Math.abs(dx) + Math.abs(dy) <= radius)
const plusMask = (radius: number): AreaOffset[] => areaMask(radius, (dx, dy) => dx === 0 || dy === 0)
const crossMask = (radius: number): AreaOffset[] => areaMask(radius, (dx, dy) => Math.abs(dx) === Math.abs(dy))

/**
 * Zones d'effet du moteur (leek-wars-generator : `Area.getArea`, masques de `MaskAreaCell`) : cercles 1-3 (`area` 3, 4, 5 ;
 * `generateCircleMask(0, r)` : |dx| + |dy| ≤ r, cercle 1 = centre et ses 4 voisins), plus 2-3 (6, 7 ; `generatePlusMask` :
 * (±k, 0), (0, ±k)), X 1-3 (8, 9, 10 ; `generateXMask` : (±k, ±k)), carrés 1-2 (11, 12 ; `generateSquareMask` : |dx|, |dy| ≤ r).
 * Case seule (1), laser (2), premier en ligne (13), alliés et ennemis (14, 15), `area` absent ou inconnu : aucune case autour.
 * `MaskArea.getArea` ne garde que les cases de la carte praticables.
 */
const AREA_OFFSETS: Readonly<Record<number, readonly AreaOffset[]>> = {
	3: circleMask(1), 4: circleMask(2), 5: circleMask(3), 6: plusMask(2), 7: plusMask(3),
	8: crossMask(1), 9: crossMask(2), 10: crossMask(3), 11: areaMask(1, () => true), 12: areaMask(2, () => true)
}

/** Cases de la zone d'effet autour de la case visée, centre exclu, par distance de Manhattan croissante ; vide sans zone. */
export function areaOffsets(area: number | undefined): readonly AreaOffset[] {
	return AREA_OFFSETS[area ?? 1] ?? []
}

/**
 * Facteur de dégâts du moteur sur une entité à `distance` (Manhattan, `Pathfinding.getCaseDistance`) de la case visée :
 * `1 − 0,2 × distance` (`Attack.getPowerForCell`, « 100% at center » ; `EffectDamage` multiplie les dégâts par ce facteur `aoe`
 * avant les boucliers et borne le résultat à 0). Laser, premier en ligne, alliés, ennemis : 1, sans zone autour (`areaOffsets`).
 */
export function areaFactor(distance: number): number {
	return Math.max(0, 1 - 0.2 * distance)
}

/** Zone « alliés » du moteur (`Area.TYPE_ALLIES`) : tous les alliés du lanceur, facteur 1, d'où qu'il la lance (`getPowerForCell`). */
const AREA_ALLIES = 15

/**
 * Facteur du meilleur lancer d'un item qui atteint son lanceur par sa zone (`getPowerForCell`, les effets de soin, de boost et de bouclier
 * en sont multipliés) : 1 sur sa propre case (`castsOnSelf`) ou avec la zone « alliés » ; sinon la case la plus proche que portée et motif
 * permettent et dont la zone le couvre (`areaOffsets`) ; 0 sans. Ennemi qui se boost, se soigne ou se protège : il choisit sa case visée.
 * Ligne de vue et praticabilité de la case non vérifiées. Mon livre, lui, ne lance sur moi que sur ma case (`castsOnSelf`).
 */
export function selfLaunchFactor(info: LaunchInfo & { readonly area: number | undefined }): number {
	if (castsOnSelf(info) || info.area === AREA_ALLIES) return 1
	for (const [dx, dy] of areaOffsets(info.area)) if (launchAllowed(info, -dx, -dy)) return areaFactor(Math.abs(dx) + Math.abs(dy))
	return 0
}
