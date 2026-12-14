// @version:5.8
// file version: 3
import { isChestHunt } from "./FightMode.js"

/**
 * UNE seule règle de danger de coffre (`Chest`, hors des ennemis : `Targets.ts`), ajoutée à la carte de danger
 * (`ThreatMap.ts`, option `extraDanger`, posée par `EnemyMemory.updateThreatMap`) : lue par le plan conjoint, le plan B et
 * `BookPlanner`. L'API ne donne pas les armes du coffre (le journal `[Chest]` n'en liste aucune) ; un coup de coffre tue d'un
 * coup (combats 55005891 et 55005881 : 396 PV d'un coup, force 1000, 20 PT). Danger FORFAITAIRE sur les cases à portée.
 *
 * Relevés (fight.json, 3 combats avec coffre ou ses coups) : le coffre a touché Kassbi à distance de Manhattan 2 (55005891, tour 2,
 * coffre déjà blessé par l'ennemi) et 7 (55005881, tour 5 : coffre intact à la décision du tour 4, blessé par l'ennemi juste
 * avant son coup) ; rien à distance 6 au tour 1 (55005891, intact) ni 11 (55005881, tour 4). Il n'a agi qu'après avoir perdu des PV ;
 * l'ennemi peut le réveiller à tout moment, donc la portée vaut aussi pour un coffre INTACT. Portée exacte inconnue (entre 7 et
 * 10) : 7 est la plus grande distance observée.
 */
/** Danger forfaitaire d'une case à portée d'un coffre : au moins mes PV max (voir `chestDangerOf`). */
export const CHEST_FLAT_DANGER = 1000
/** Portée de Manhattan retenue : la plus grande distance où un coffre a touché Kassbi. */
export const CHEST_REACH = 7

export interface ChestView { readonly life: number; readonly cell: Cell; readonly strength?: number }

/**
 * CHASSE AUX COFFRES (`FightMode.isChestHunt`) : le coffre est la cible, il faut pouvoir s'en approcher. Son danger est alors celui de ses
 * puces, lues dans 3 chasses (55791324, 55804462, 55830833 ; données du moteur `chips.json`) : rocher (38 à 39, portée 2 à 6) et éboulement
 * (50 à 58, portée 5 à 7), un lancer de chaque par tour (5 PT, recharge 1, 20 PT, 0 PM), × (1 + force / 100) : coffre en fer (force 1 000)
 * 424 de 2 à 4 cases, 1 018 à 5 et 6, 594 à 7 ; rien au contact ni au-delà de 7. Somme sur les coffres vivants, sans ligne de vue (majorant).
 */
const HUNT_ROCK = 38.5
const HUNT_ROCKFALL = 54
/** Force d'un coffre illisible : celle du coffre en fer. */
const HUNT_STRENGTH = 1000

function huntDangerOf(chests: readonly ChestView[]): (cell: Cell) => number {
	const live = chests.filter((chest) => chest.life > 0).map((chest) => {
		const cell = chest.cell
		const strength = chest.strength
		return { x: cell.x, y: cell.y, factor: 1 + (typeof strength === "number" && strength > 0 ? strength : HUNT_STRENGTH) / 100 }
	})
	if (live.length === 0) return () => 0
	return (cell) => {
		const x = cell.x
		const y = cell.y
		let danger = 0
		for (const chest of live) {
			const far = Math.abs(chest.x - x) + Math.abs(chest.y - y)
			if (far >= 2 && far <= 6) danger += HUNT_ROCK * chest.factor
			if (far >= 5 && far <= CHEST_REACH) danger += HUNT_ROCKFALL * chest.factor
		}
		return danger
	}
}

/**
 * Zone des coffres vivants : vrai pour les coordonnées à `CHEST_REACH` au plus de l'un d'eux (la zone de `chestDangerOf`) ; null sans coffre
 * vivant. Coordonnées des coffres lues une fois (immobiles : valable à tout tour simulé). Lue aussi par la marche du livre (`WalkGrid`, fiche 127).
 */
export function chestZoneOf(chests: readonly ChestView[]): ((x: number, y: number) => boolean) | null {
	// Chasse aux coffres : la marche du progrès doit entrer dans la zone du coffre, sa cible.
	if (isChestHunt()) return null
	return flatZoneOf(chests)
}

function flatZoneOf(chests: readonly ChestView[]): ((x: number, y: number) => boolean) | null {
	const live = chests.filter((chest) => chest.life > 0).map((chest) => { const cell = chest.cell; return { x: cell.x, y: cell.y } })
	if (live.length === 0) return null
	return (x, y) => {
		for (const chest of live) {
			if (Math.abs(chest.x - x) + Math.abs(chest.y - y) <= CHEST_REACH) return true
		}
		return false
	}
}

/** Danger forfaitaire de la case : celui d'un coffre vivant à `CHEST_REACH` au plus (`chestZoneOf`), sinon 0. Immobile : valable à tout tour simulé. Chasse aux coffres : `huntDangerOf`. */
export function chestDangerOf(chests: readonly ChestView[], myMaxLife: number): (cell: Cell) => number {
	if (isChestHunt()) return huntDangerOf(chests)
	const flat = Math.max(CHEST_FLAT_DANGER, 3 * myMaxLife)
	const zone = flatZoneOf(chests)
	return zone === null ? () => 0 : (cell) => zone(cell.x, cell.y) ? flat : 0
}
