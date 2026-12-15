// @version:5.8
// file version: 5
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { getRandomMessage, type LeekStory, SPEECH } from "../Toolbox/Speeches.js"

/** Le jeu n'affiche que 2 `say` par tour : au-delà, chacun coûte 1 PT pour rien. */
const MAX_SAYS_PER_TURN = 2
/** Récit : une seule phrase par tour (demande de l'éleveur), la salutation ne compte pas. */
const MAX_LIFE_LINES_PER_TURN = 1
let saysThisTurn = 0
let greeted = false

/** À appeler au début de chaque tour : remet à zéro le compte de `say` du tour. */
export function startTurnSpeech(): void {
	saysThisTurn = 0
}

/** `say` compté dans la limite du tour. */
export function say(me: Me, message: string): void {
	me.say(message)
	saysThisTurn++
}

/** Salutation, une seule fois par combat, s'il reste au moins 1 PT (`say` en coûte 1) : sans PT elle est reportée au tour suivant. Retourne vrai si elle vient d'être tentée :
 * marquée faite avant `say`, pour qu'un `say` qui lève ne soit pas rejoué à chaque tour. */
export function greetOnce(me: Me): boolean {
	if (greeted || me.tp < 1) return false
	greeted = true
	const greeting = getRandomMessage(SPEECH.GREETINGS)
	log(() => `[Speech] Greeting: "${greeting}"`, LOG_CONTEXT.SPEECH)
	say(me, greeting)
	return true
}

/** Fin de tour : une seule phrase du récit du poireau (`story`, celui de son profil), s'il reste 1 PT non utilisé et un `say` dans la limite du tour. */
export function tellLeekLife(me: Me, story: LeekStory): void {
	const count = Math.min(me.tp, MAX_LIFE_LINES_PER_TURN, MAX_SAYS_PER_TURN - saysThisTurn)
	for (const line of story.take(Math.max(0, count))) {
		log(() => `[Speech] Leek life: "${line}"`, LOG_CONTEXT.SPEECH)
		say(me, line)
	}
}
