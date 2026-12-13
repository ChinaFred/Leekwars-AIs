// @version:5.8
// file version: 1
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { SPEECH_TOURELLE_KASSBINETTE_LIFE } from "../Toolbox/Speeches.js"

/**
 * IA de la tourelle d'équipe, version du compte Kassbinette (une tourelle par ÉQUIPE, IA choisie par un membre parmi ses propres fichiers :
 * `team/set-turret-ai`). Elle joue le livre de Kassbi (`playBookTurn`) : le livre lit à chaque tour les puces de l'entité, donc celles de la
 * tourelle (Décharge, Venin, Ralentissement sur l'ennemi ; Soin, Bouclier, Mur, Motivation sur elle ou un allié ; Épine sur elle), sans arme
 * et sans PM (entité statique : aucune marche, `progress` nul). Ses poids de poste fixe : elle soigne et protège ses alliés avant de tirer,
 * se soigne en priorité (sa mort fait perdre son camp), et tire avec ce qui reste. Elle n'est d'aucun éleveur : jamais élue chef, elle ne
 * suit aucun ordre (`TeamRoles.isOurs`). Son récit (l'officine de l'équipe) est imposé par ce fichier (`tells`) : son nom en combat est celui du jeu.
 */
const leekProfile = new LeekProfile({
	attack: ATTACK.principal,
	kill: KILL.normal,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.prioritaire,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.prioritaire,
	progress: PROGRESS.aucun,
	survival: SURVIVAL.important
})
leekProfile.tells(SPEECH_TOURELLE_KASSBINETTE_LIFE)

/** Profil de bulbes exigé par `playBookTurn` : une tourelle n'a pas de puce d'invocation, il ne sert pas. */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile, bulbProfile)
}
