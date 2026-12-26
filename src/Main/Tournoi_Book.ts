// @version:5.8
// file version: 4
import { playBookTurn } from "../Brain/BookTurn.js"
import type { RoleProfiles } from "../Classes/ImposedProfile.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { isTeamFight, SITUATION } from "../Classes/SituationProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"
import { readingLine, readingWeights, readTeams } from "../Team/TeamReading.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

// Hooks du jeu : le moteur ne les trouve que sur l'entrée du poireau (`Hook/hooks.ts`).
export { afterFight, beforeFight } from "../Hook/hooks.js"

/**
 * IA à inscrire au tournoi d'IA. Le tournoi impose les poireaux : chacun joue le livre de Kassbi (`playBookTurn`) avec les armes et les puces
 * du poireau imposé, lues à chaque tour. Au tour 1, le rôle du poireau est lu dans ses caractéristiques et ses puces (`ImposedProfile.ts` :
 * frappeur, soigneur, renfort), puis il joue le profil que ce fichier déclare pour ce rôle. Régler le comportement en tournoi se fait ici,
 * sans toucher aux IA de nos propres poireaux. Sens de chaque poids : `WeightLevels.ts`.
 */

/** Frappeur : dégâts par tour, gagner vite ; il ne soigne pas ses alliés. C'est aussi le profil joué hors du tournoi d'IA, et celui que règle un ticket « profil » de HQ. */
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.fort,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent,
	allyBoost: ALLY_BOOST.indifferent,
	progress: PROGRESS.presse,
	survival: SURVIVAL.important
})
	// Hors du tournoi d'IA (inscrite sur un de nos poireaux), les écarts par situation de nos autres IA (`GrosPoivreau_Book.ts`).
	.when(SITUATION.chasse, { survival: SURVIVAL.vital })
	.when(SITUATION.equipe, { survival: SURVIVAL.temeraire })
	// Battle royale, tournoi d'IA compris (`SituationProfile.situationsOf`). Le score de la manche est le nombre de poireaux morts avant le
	// nôtre : survivre et se soigner d'abord, à l'écart, sans avancer ; l'attaque passe en second. Manche du 26 décembre 2026 (100 combats de la
	// nuit 1) : avec le profil du frappeur, 666 dégâts par tour contre 506 pour le top 10, et mort dans les deux premiers 37 fois sur 100
	// (top 10 : 6). En finale (4 poireaux adverses ou moins), il reprend l'attaque et avance.
	.when(SITUATION.battleRoyale, {
		attack: ATTACK.secondaire, kill: KILL.normal, defense: DEFENSE.craintif, selfHeal: SELF_HEAL.prioritaire, progress: PROGRESS.aucun,
		survival: SURVIVAL.vital
	})
	.when(SITUATION.finale, { attack: ATTACK.principal, kill: KILL.fort, defense: DEFENSE.prudent, progress: PROGRESS.normal, survival: SURVIVAL.prudent })

/** Soigneur : soigne ses alliés en priorité, se soigne, et frappe avec les PT qui restent. */
const soigneur = leekProfile.withWeights({ attack: ATTACK.principal, allyHeal: ALLY_HEAL.prioritaire, selfHeal: SELF_HEAL.normal })

/** Renfort : renforce ses alliés en priorité (force, agilité, PT, PM), et frappe avec les PT qui restent. */
const renfort = leekProfile.withWeights({ attack: ATTACK.principal, allyBoost: ALLY_BOOST.prioritaire })

const roleProfiles: RoleProfiles = {
	frappeur: leekProfile,
	soigneur,
	renfort,
	"soigneur-renfort": soigneur.withWeights({ allyBoost: ALLY_BOOST.prioritaire })
}

/**
 * Manches Équipe et Guerre (combat d'équipe ou de guerre, `isTeamFight`) : notre poireau est le seul des six de son camp à jouer notre IA, et le
 * jeu se décide en aidant les alliés. Manche Équipe du 22 décembre 2026 (339 combats) : le top 10 soignait les alliés trois fois plus que nous
 * (40 PV par tour contre 13) et posait ses boucliers sur eux à chaque combat, nous presque jamais. Le soin d'un allié pèse aussi ses boucliers
 * et ses gains de vie (`AllyGuard.ts`) : le frappeur les compte au moins à moitié (`accessoire`), le renfort au moins en entier (`normal`), le soigneur garde son
 * profil. Le tournoi d'IA ne lit pas les écarts par type de combat (`SituationProfile.situationsOf`) : l'entrée choisit donc ici ses profils.
 */
const teamRoleProfiles: RoleProfiles = {
	frappeur: leekProfile.withWeights({ allyHeal: Math.max(leekProfile.weights.allyHeal, ALLY_HEAL.accessoire) }),
	soigneur,
	renfort: renfort.withWeights({ allyHeal: Math.max(renfort.weights.allyHeal, ALLY_HEAL.normal) }),
	"soigneur-renfort": roleProfiles["soigneur-renfort"]
}

/**
 * Combats sans règle d'équipe (éleveur, solo) : au tour 1, une lecture des deux camps (`Team/TeamReading.ts`) désigne le plus fragile de nos
 * poireaux, celui qui tiendrait le moins de tours sous le feu de tout le camp d'en face. Il se garde (défense et survie `prudent`), chacun
 * des autres soigne et protège ses alliés (soin d'allié `normal`). Manche Éleveur du 23 décembre 2026 : dans 13 défaites sur 14, notre
 * premier mort ouvrait la défaite, le mage 9 fois. Lu une fois par poireau, gardé tout le combat.
 */
const readRoles = new Map<number, RoleProfiles>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetTeamReading(): void {
	readRoles.clear()
}

function readRoleProfiles(me: Entity): RoleProfiles {
	const known = readRoles.get(me.id)
	if (known !== undefined) return known
	const mates = Fight.getAllies()
	const reading = readTeams(mates.some((mate) => mate.id === me.id) ? mates : [me, ...mates], Fight.getEnemies())
	log(() => readingLine(reading, new Map([me, ...mates].map((leek) => [leek.id, leek.name]))), LOG_CONTEXT.SYSTEM, { essential: true })
	const adapted: Partial<Record<keyof RoleProfiles, LeekProfile>> = {}
	for (const [role, profile] of Object.entries(roleProfiles) as Array<[keyof RoleProfiles, LeekProfile]>) {
		adapted[role] = profile.withWeights(readingWeights(profile.weights, me.id, reading))
	}
	readRoles.set(me.id, adapted)
	return adapted
}

/** Profil des bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`). */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Tournoi_Book.ts", "logRole", () => logRole(Fight.me))
	const me = Fight.me
	playBookTurn(leekProfile, bulbProfile, isTeamFight() ? teamRoleProfiles
		: guarded("src/Main/Tournoi_Book.ts", "readRoleProfiles", () => readRoleProfiles(me)) ?? roleProfiles)
}
