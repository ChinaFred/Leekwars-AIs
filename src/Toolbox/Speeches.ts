// @version:5.8
// file version: 5
export const SPEECH = {
	GREETINGS: 0,
	BEGIN: 1,
	DAMAGES: 2,
	NOT_SHOOT: 3,
	RIP: 4
} as const

export const SPEECH_LEEK_LIFE = [
  "Je suis né dans la terre, prêt à en découdre.",
  "J'ai poussé à la dure, sous la pluie et le vent.",
  "Dès le potager, j'ai compris la loi du plus fort.",
  "Mes racines ont appris à s'ancrer pour encaisser.",
  "On m'a arraché du sol, mais jamais du combat.",
  "Je n'ai pas grandi pour finir dans une soupe.",
  "Ma seule marmite, c'est l'arène.",
  "J'ai affûté mes feuilles comme des lames.",
  "Mon fût blanc encaisse les coups sans broncher.",
  "Chaque cicatrice sur mon vert est un trophée.",
  "J'ai déjà croqué plus d'un bulbe prétentieux.",
  "Les faibles finissent en rondelles ; moi je reste entier.",
  "Rien ne vaut le croquant d'un adversaire vaincu.",
  "J'absorbe la sève de ceux qui tombent devant moi.",
  "Un poireau qui hésite finit au menu du vainqueur.",
  "J'ai mangé des congénères bien plus gros que toi.",
  "Le goût de la victoire ressemble à du poireau frais.",
  "Tes feuilles vont bientôt nourrir ma prochaine attaque.",
  "Dans ce jardin, on dévore ou on est dévoré.",
  "Je ne quitte jamais un duel le ventre vide.",
  "Encore un combat, encore un rival à croquer.",
  "Ma légende s'écrit à coups de crocs et de chlorophylle.",
  "Je suis le prédateur ultime du potager.",
  "Approche ; j'ai justement un petit creux."
];
/** Récit de Poireautecteur (dit par le poireau de ce nom, `lifeLinesOf`) : la mangeaille et la fête. */
export const SPEECH_POIREAUTECTEUR_LIFE = [
  "Je suis né au fond du potager, juste sous la fenêtre de la cuisine.",
  "Mon premier souvenir : l'odeur d'un pot-au-feu qui mijote.",
  "Petit, je dormais sous la grande table des banquets.",
  "J'ai appris à compter avec les plats d'un menu de fête.",
  "Mon parrain était un chou farci, un sacré boute-en-train.",
  "À la fête du village, j'ai dansé jusqu'à l'aube avec les radis.",
  "Le cuisinier voulait me mettre en vinaigrette ; j'ai filé à l'arène.",
  "Il me cherche encore, sa louche à la main.",
  "Je ne me bats pas pour la gloire : je me bats pour le buffet.",
  "Une arme dans une feuille, une fourchette dans l'autre.",
  "Une bonne bagarre, ça creuse l'appétit.",
  "Je protège les miens comme on protège le dernier morceau de fromage.",
  "Personne ne touche à mes amis, ni à mon plateau de charcuterie.",
  "Ma devise : on cogne d'abord, on trinque ensuite.",
  "Chaque victoire mérite son banquet, chaque défaite son goûter.",
  "J'ai le fût blanc et le cœur en fête.",
  "J'ai fêté mon premier niveau avec trois gâteaux et une fanfare.",
  "Je garde toujours une place pour le dessert.",
  "Mon rêve : une tarte aux poireaux… sans moi dedans.",
  "Après le combat, c'est moi qui apporte les petits fours.",
  "Sonnez les trompettes : ce soir, on fait ripaille !",
  "Qui veut une part ? Il en restera pour les vaincus.",
  "Vous êtes tous invités au banquet… après votre défaite.",
  "Allez, un dernier tour de piste et on passe à table !"
];
/**
 * Récit du poireau qui parle, choisi par son NOM et non par le fichier d'IA exécuté (un test ou une affectation du site peut mettre
 * n'importe quelle IA sur un poireau) : Poireautecteur a le sien, Kassbi `SPEECH_LEEK_LIFE`, tout autre nom (subalterne) aussi.
 */
export function lifeLinesOf(leekName: string): readonly string[] {
	return leekName === "Poireautecteur" ? SPEECH_POIREAUTECTEUR_LIFE : SPEECH_LEEK_LIFE
}
export const SPEECH_GREETINGS = [
  "Salut à vous.",
  "Bien le bonjour.",
  "Hi!",
  "Bonjour, voyageurs.",
  "Par ici, mes amis.",
  "Ravi de vous voir.",
  "Hé, par là!",
  "Bienvenue parmi nous.",
  "Salutations!",
  "On se retrouve enfin.",
  "À la bonne heure!",
  "Soyez les bienvenus."
];

export const SPEECH_BEGIN = [
  "Chargez!",
  "À l'assaut!",
  "Tayooooo",
  "Pour Kassbi'",
  "Sus à l'ennemi!",
  "En avant toute!",
  "Frappez sans relâche!",
  "C'est l'heure!",
  "Tous sur eux!",
  "Pas de quartier!",
  "Montrons-leur de quoi on est capables!",
  "Pour la victoire!"
];
export const SPEECH_DAMAGES = [
	"Ça fait mal, hein!",
	"Prends ça!",
	"Eat this!",
	"T'en veux encore?",
	"Les coups et les douleurs cela ne se discute pas!"
]
export const SPEECH_NOT_SHOOT = [
	"Tu ne perds rien pour attendre",
	"Tu peux fuir mais je t'aurai",
	"Saigne déjà, j'arrive..."
]
export const SPEECH_RIP = [
	"Tu l'as bien méritée!",
	"Tu ne manqueras à personne.",
	"Je t'ai renvoyé au paradis des poireaux sans tête!",
	"Grille en enfer!"
]
export const SPEECH_DESIGNATE_TARGET = ["Sus à ", "On défonce ", "Tous sur "]
export const SPEECH_HELP = ["Help!", "S.O.S.", "Oufti, ça fait mal.", "Arg, je meurs."]

const speechGroups = [
	SPEECH_GREETINGS,
	SPEECH_BEGIN,
	SPEECH_DAMAGES,
	SPEECH_NOT_SHOOT,
	SPEECH_RIP
]

export function getRandomMessage(type: number): string {
	const messages = speechGroups[type]
	if (messages === undefined) {
		throw new RangeError(`Unknown speech category: ${type}`)
	}
	return getRandomMessageFromArr(messages)
}

/** Récit d'un poireau, dit ligne à ligne : son curseur persiste d'un tour à l'autre (un récit par profil, `LeekProfile.story`). */
export class LeekStory {
	private next = 0

	constructor(private readonly lines: readonly string[]) {}

	/** Les `count` lignes suivantes, en repartant de la première après la dernière ; récit vide : aucune ligne. */
	take(count: number): string[] {
		const taken: string[] = []
		if (this.lines.length === 0) return taken
		for (let i = 0; i < count; i++) {
			taken.push(this.lines[this.next])
			this.next = (this.next + 1) % this.lines.length
		}
		return taken
	}
}

export function getRandomMessageFromArr(messages: readonly string[]): string {
	if (messages.length === 0) {
		throw new RangeError("Cannot choose a message from an empty list")
	}
	return messages[Math.floor(Math.random() * messages.length)]
}
