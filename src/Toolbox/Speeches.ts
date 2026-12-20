// @version:5.8
// file version: 15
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
  "Allez, un dernier tour de piste et on passe à table !",
  "Mon premier entraînement ? Repousser une horde de fourmis qui lorgnaient sur le pique-nique.",
  "On m'a nommé Poireautecteur le jour où j'ai défendu un gratin contre trois limaces affamées.",
  "Mon premier bouclier, c'était un couvercle de marmite emprunté à la cuisine.",
  "Ma grand-mère poireau disait : protège ton prochain, mais garde-lui une part de flan.",
  "J'ai passé mon enfance à monter la garde devant le garde-manger.",
  "Un jour, j'ai sauvé une quiche de la gourmandise du chat ; depuis, on m'appelle le héros du buffet.",
  "Le jour de ma première bataille, j'avais emporté un sandwich de secours, au cas où.",
  "On dit que je protège les faibles ; en vérité, je surveille surtout la crème brûlée."
];
/** Récit d'Alcoleek : la bibine, la gueule de bois et les coups de boule au comptoir. */
export const SPEECH_ALCOLEEK_LIFE = [
  "Je suis né dans un tonneau percé, arrosé à la gnôle de grand-père.",
  "Mon premier biberon ; un verre de rhum arrangé qui m'a brûlé les racines.",
  "J'ai grandi entre deux bouteilles vides et un cendrier qui déborde.",
  "À six feuilles, je tenais déjà mon fût droit malgré trois grammes dans la sève.",
  "On m'a planté près de l'alambic ; depuis, je distille de la mauvaise humeur.",
  "Je ne carbure pas à l'eau claire ; ça fait rouiller mes fibres.",
  "Ma respiration sent le fût de chêne et le coup de poing mal placé.",
  "J'ai déjà mis KO un tonneau de cidre rien qu'en le regardant de travers.",
  "Le soir, je tourne dans l'arène comme une toupie bourrée.",
  "Mes feuilles titubent, mais mon crochet du gauche tape toujours juste.",
  "Un adversaire qui sent la lavande, ça me donne envie de vomir.",
  "Je bois ta défaite cul sec ; pas besoin de glaçons.",
  "Chaque coup que je prends me réveille ; chaque coup que je donne me fait trinquer.",
  "J'ai perdu mon bouchon dans une rixe derrière la taverne.",
  "Ne me parle pas de régime ; je ne mange que des cacahuètes et des dents.",
  "Quand mon vert vire au violet, c'est que la tournée générale commence.",
  "J'ai oublié mon nom hier soir ; je me souviens juste d'avoir cassé une chaise.",
  "Tu as la tête d'un apéro tiède qui va finir par terre.",
  "Dans ce tournoi, je suis le seul poireau qui a besoin d'une rampe pour frapper.",
  "Ma gueule de bois est plus lourde que ton arbre généalogique.",
  "Allez, approche que je te serve une rasade de torgnoles.",
  "Je cogne comme un ivrogne qui veut rentrer payer sa dette.",
  "Sers-moi un dernier verre ; ce sera ton enterrement.",
  "Hic ; pardon, c'était ton fût qui est passé devant mon poing.",
  "Je soigne comme je bois : sans compter et sans m'arrêter.",
  "Tiens, une gorgée de remontant ; ça répare les feuilles et l'honneur.",
  "Mon pansement sent le schnaps, mais il tient mieux que ta garde.",
  "Un copain à terre ? Tournée de soins, c'est la maison qui offre.",
  "Je tremble des racines, mais ma perfusion vise toujours juste.",
  "Le comptoir est fermé ; l'infirmerie, elle, reste ouverte toute la nuit."
];

/** Récit de Psykedeleek : les spores hallucinogènes, le cosmos et la folie furieuse. */
export const SPEECH_PSYKEDELEEK_LIFE = [
  "Je suis né dans un champignon fluorescent au milieu d'une nuit sans lune.",
  "Mes racines ont bu l'arc-en-ciel ; depuis, mon vert chante en stéréo.",
  "J'ai vu le futur dans une goutte de rosée ; il avait la forme d'une mandale.",
  "Les murs du potager ondulent quand je cligne des feuilles.",
  "Mon fût blanc vibre sur une fréquence que ton cerveau de légume ne peut pas lire.",
  "J'ai parlé aux vers de terre ; ils m'ont dit de te réduire en purée.",
  "Le ciel est violet, le sol est mou, et ta garde est complètement absurde.",
  "Je ne combats pas avec des muscles ; je combats avec des spirales cosmiques.",
  "Regarde mes stries ; elles tournent jusqu'à te faire perdre l'équilibre.",
  "J'ai croisé mon propre double dans une flaque ; on s'est foutu sur la gueule.",
  "Ta réalité est trop plate ; je vais la plier en quatre avec un coup de pied.",
  "Les couleurs hurlent quand je charge ; tu vas entendre le bruit d'une supernova.",
  "J'ai goûté une spore bizarre au fond du jardin ; depuis, tout est possible.",
  "Ne cherche pas de logique dans mes coups ; même mes rêves sont en vrac.",
  "Ton ombre a essayé de s'enfuir ; je lui ai marché dessus.",
  "Je suis un éclair de chlorophylle dans un crâne en surchauffe.",
  "Quand je frappe, les étoiles font des claquettes autour de ta tête.",
  "J'ai dansé avec des lucioles géantes avant de venir te casser en deux.",
  "Mon esprit est un kaléidoscope cassé ; tes coups passent à travers le vide.",
  "Tu as l'air tellement sérieux pour quelqu'un qui va se faire écraser par un rêve.",
  "La dimension parallèle m'a envoyé ici pour te faire la peau.",
  "Sens-tu cette odeur de soufre et de fraise écrasée ; c'est la fin de ton round.",
  "Je flotte, je vrille, et je te tombe dessus comme une météorite verte.",
  "Réveille-toi ; le cauchemar ne fait que commencer."
];

/** Récit de Grospoivreau : la masse brute, la famine chronique et la brutalité pure. */
export const SPEECH_GROSPOIVREAU_LIFE = [
  "Je suis né énorme ; la terre a dû s'écarter pour me faire de la place.",
  "J'ai avalé tout l'engrais du champ avant même d'avoir fini de pousser.",
  "Les autres poireaux me regardaient d'en bas en tremblant de toutes leurs feuilles.",
  "Mon fût est large comme un tronc d'arbre ; tes petites frappes me chatouillent.",
  "J'ai écrasé trois brouettes rien qu'en me retournant dans mon lit de terre.",
  "La faim me rend colérique ; et j'ai faim en permanence.",
  "Je ne fais pas dans la finesse ; je fais dans le fracas.",
  "Un seul de mes coups de boule peut aplatir une rangée de carottes.",
  "Les petits adversaires me servent de cure-dents après le repas.",
  "J'ai mangé le compost, les cailloux et la pelle du jardinier.",
  "Plus je grossis, plus mon humeur est exécrable ; et je n'ai pas fini de gonfler.",
  "Tu es si maigre qu'un courant d'air suffirait à te plier en deux.",
  "Je n'esquive jamais ; j'encaisse et je te roule dessus comme un bulldozer.",
  "Le sol tremble quand je pose une racine ; prépare tes os.",
  "J'ai la masse d'une enclume et le caractère d'un sanglier affamé.",
  "Ne compte pas sur ta vitesse ; je bloque tout avec mon tour de taille.",
  "Chaque gramme de muscle sur moi a été gagné à coup de baffes.",
  "Tu vas finir aplati comme une crêpe oubliée sous une brique.",
  "Ma silhouette bouche l'horizon ; il n'y a plus de place pour toi ici.",
  "Je mange au petit-déjeuner des gaillards qui te feraient peur.",
  "Quand je charge, même les arbitres se planquent derrière les barrières.",
  "Tu n'es pas un adversaire ; tu es une mise en bouche.",
  "Je vais te faire passer à travers le plancher de l'arène.",
  "Pousse-toi de là ; tu me caches la vue sur le prochain pigeon."
];

/** Récit de Poireaujectile : la balistique, le lance-pierre de l'enfance et les trajectoires parfaites. */
export const SPEECH_POIREAUJECTILE_LIFE = [
  "Je suis né d'une graine tirée au lance-pierre par-dessus la haie du voisin.",
  "Mon premier mot ; « feu ».",
  "Petit, je visais les pucerons à coups de petits pois ; aucun n'a porté plainte.",
  "À l'école du potager, j'étais nul en dictée mais premier en balistique.",
  "Mon parrain était un canon à patates ; il m'a tout appris du recul.",
  "J'ai poussé en ligne droite ; c'est la seule trajectoire que je respecte.",
  "On m'a planté trop près du stand de tir ; depuis, je ne rate plus rien.",
  "Je ne cours pas après mes ennemis ; mes balles le font très bien pour moi.",
  "Le vent, la distance, l'obstacle ; je calcule tout, puis j'appuie.",
  "Ma philosophie tient en trois mots ; viser, tirer, recharger.",
  "Je dis bonjour de loin ; c'est plus poli et nettement plus douloureux.",
  "Tu peux te cacher derrière un rocher ; j'ai toute la partie pour attendre.",
  "Chaque douille qui tombe est une graine de victoire.",
  "J'ai déjà éteint une bougie à trente cases, les feuilles dans le dos.",
  "Mon fût est fin ; ça fait une cible minuscule et un canon parfait.",
  "Une ligne de vue dégagée, c'est mon plus beau paysage.",
  "Ne bouge pas ; tu vas gâcher une trajectoire magnifique.",
  "Je ne lance pas d'insultes ; je lance du plomb.",
  "Mon pistolet a un nom, mais il ne le dit qu'aux vaincus.",
  "Entre toi et moi, il y a dix cases et bientôt beaucoup de trous.",
  "Le corps à corps, c'est pour ceux qui ne savent pas compter les cases.",
  "J'ai le doigt qui me démange et la gâchette qui chatouille.",
  "Tu entends ce sifflement ; trop tard, c'était pour toi.",
  "Les autres poireaux finissent en soupe ; moi, je finis mes chargeurs.",
  "Recule tant que tu veux ; ma portée a de la marge.",
  "Dans le mille ; comme d'habitude, je ne compte même plus.",
  "Un tir de sommation ; le suivant sera pour ta racine.",
  "On m'appelle Poireaujectile parce que je pars vite et que j'arrive fort.",
  "J'ai gravé ton nom sur une balle ; avec une faute, mais elle te trouvera quand même.",
  "Range ta garde ; rien n'arrête un poireau lancé à pleine vitesse."
];

/** Récit d'Opioleek : le champ de pavots, la dose, le manque et la dernière fois, promis. */
export const SPEECH_OPIOLEEK_LIFE = [
  "Je suis né dans un champ de pavots ; le jardinier jure qu'il avait semé des poireaux.",
  "Mon premier biberon était une tisane de pavot ; j'ai dormi jusqu'au CP.",
  "J'ai arrêté cent fois ; c'est bien la preuve que c'est facile.",
  "Ce n'est pas une addiction ; c'est un abonnement.",
  "Mon médecin m'a prescrit du repos ; j'ai compris « du pavot ».",
  "Je plane si haut que les pucerons me prennent pour un nuage.",
  "Je ne suis pas lent ; je suis en libération prolongée.",
  "Juste une dernière dose, promis ; comme les quarante dernières.",
  "Mon dealer est un bulbe ; il fait crédit, mais il a de la mémoire.",
  "Tu trembles de peur ; moi, c'est le manque, ne te flatte pas.",
  "Douleur ; connais pas, j'ai pris mes précautions ce matin.",
  "Tu me tapes dessus ; je te répondrai dès que je l'aurai senti.",
  "Chaque PT dépensé est une petite pilule de bonheur.",
  "Mon pistolet est chargé de somnifères à haute vélocité.",
  "Approche, je vais te bercer ; ça pique un peu au début.",
  "Ton sang-froid m'impressionne ; le mien est sous ordonnance.",
  "J'ai vu un dragon rose derrière toi ; ne te retourne pas, il est timide.",
  "Compte les cases jusqu'à moi ; tu dormiras avant la fin.",
  "Mes pupilles font la taille d'une tête d'épingle ; ça aide pour viser.",
  "On dit que l'opium endort le peuple ; je vais commencer par toi.",
  "Ne me secoue pas ; je suis plein de larmes de pavot.",
  "Ma cure a duré une matinée ; la rechute, tout l'après-midi.",
  "Je ne fuis pas ; je vais chercher ma dose et je reviens.",
  "À la réunion des poireaux anonymes, j'ai gardé le micro et les biscuits.",
  "Toi, tu as des PV ; moi, j'ai une tolérance.",
  "Je me gratte ; ce n'est pas nerveux, c'est pharmacologique.",
  "L'effet retombe ; quelqu'un va payer, et tu es le plus près.",
  "Fais de beaux rêves ; c'est moi qui régale.",
  "On m'appelle Opioleek parce que, quand on m'a goûté, on y revient.",
  "Encore une victoire ; je sens que je deviens accro."
];

/** Récit de Poireaudige : l'enfant prodige du potager, premier de la classe, qui a tout appris trop tôt et le fait savoir. */
export const SPEECH_POIREAUDIGE_LIFE = [
  "J'ai poussé en une nuit ; les autres poireaux mettent une saison, eux.",
  "À trois jours, je récitais déjà la table des dégâts par cœur.",
  "Mon premier mot était « critique » ; mes parents ont cru que je les jugeais.",
  "J'ai sauté trois classes ; et toi, je vais te sauter dessus.",
  "Je ne suis pas petit ; je suis en avance sur ma taille.",
  "Mon pistolet est un jouet d'éveil ; tu vas voir ce qu'il éveille.",
  "J'ai résolu ta stratégie pendant la sieste ; elle tenait en une ligne.",
  "Mon professeur m'a demandé de l'aide ; je lui ai mis un bon point.",
  "Les adultes parlent de patience ; moi, je gagne au tour suivant.",
  "Je compte tes PV plus vite que toi ; il en reste moins que tu crois.",
  "On m'a offert un échiquier ; je l'ai battu.",
  "Je joue Mozart à quatre feuilles ; et ta défaite à deux mains.",
  "Ne me prends pas de haut ; j'ai déjà calculé ta chute.",
  "J'ai lu le livre de Kassbi en entier ; j'ai corrigé les fautes au crayon.",
  "Mes PT, je les dépense tous ; c'est le privilège de l'intelligence.",
  "Range ton manuel ; je l'ai écrit l'an dernier, au jardin d'enfants.",
  "Tu recules ; j'avais prévu la case, et celle d'après aussi.",
  "On dit que les génies sont seuls ; moi, j'ai mon public : toi, à genoux.",
  "Je finis toujours mes devoirs avant le tour un ; ce soir, le devoir, c'est toi.",
  "Ma mère dit que je suis précoce ; tu vas trouver que c'est précoce aussi.",
  "Trop jeune pour gagner ; c'est ce qu'ils disaient tous, avant.",
  "J'ai inventé une puce ; elle s'appelle « fin de partie ».",
  "Je n'ai pas peur de toi ; j'ai déjà étudié ton espèce en sciences.",
  "Mon bulletin dit « dissipé » ; c'est surtout l'ennemi qui se dissipe.",
  "Quand je serai grand, je serai Kassbi ; en mieux, sans vouloir le vexer.",
  "Je suis le petit dernier ; et le premier à la remise des prix.",
  "On m'appelle Poireaudige parce qu'un poireau aussi doué, ça tient du prodige.",
  "Encore une victoire ; je la range avec les autres, sur l'étagère des médailles."
];

/** Récit de la tourelle du compte Kassbi (`Main/Tourelle_Kassbi.ts`, `LeekProfile.tells`) : le vigile insomniaque, accro au café, vissé au sol. */
export const SPEECH_TOURELLE_KASSBI_LIFE = [
  "Je n'ai pas bougé depuis ma pose ; douze cafés par tour, et pourtant.",
  "On m'a vissée au sol ; c'était ça ou je courais chercher du café.",
  "Je ne dors jamais ; ce n'est pas de la vigilance, c'est de la caféine.",
  "Zéro PM ; mais mon cœur, lui, fait le tour de la carte.",
  "Je tremble ; ce n'est pas la peur, c'est le neuvième expresso.",
  "Les poireaux boivent, fument, planent ; moi je surveille, et je bois du café.",
  "Je garde la base ; surtout la machine à café.",
  "Mon premier tir du matin part toujours avant ma première tasse ; excuse-le.",
  "Tu avances vers moi ; apporte du sucre, on gagnera du temps.",
  "Décaféiné ; ne prononce plus jamais ce mot devant moi.",
  "J'ai vingt cœurs ; ils battent tous trop vite.",
  "Je ne suis pas rigide ; je suis en infusion.",
  "Un poireau m'a proposé une tisane ; je l'ai classé parmi les ennemis.",
  "Je te vois venir de loin ; je n'ai pas cligné des yeux depuis mardi.",
  "Mon venin est torréfié maison ; note de noisette, fin de bouche amère.",
  "Je soigne mes alliés ; ils me doivent tous un café.",
  "Poireautecteur fait la fête ; moi je fais la fermeture, tous les soirs.",
  "Ma pause dure zéro tour ; le syndicat est au courant.",
  "Tu peux tourner autour de moi ; j'ai l'habitude, c'est la caféine qui fait pareil.",
  "On dit que je suis une tour de garde ; je suis surtout de garde.",
  "J'arrête le café demain ; comme chaque demain depuis ma pose.",
  "Si je tombe, l'équipe tombe ; et la cafetière avec, c'est ça le drame.",
  "Reste à portée ; j'ai encore des PT et je n'ai pas sommeil.",
  "Encore un tour sans dormir ; je me sens en pleine forme, et toi tu clignotes."
];

/** Récit de la tourelle du compte Kassbinette (`Main/Tourelle_Kassbinette.ts`, `LeekProfile.tells`) : l'officine de l'équipe, qui sert chacun selon son vice sans quitter le comptoir. */
export const SPEECH_TOURELLE_KASSBINETTE_LIFE = [
  "Je ne bouge pas ; c'est la clientèle qui vient à moi.",
  "Bienvenue à l'officine ; prenez un ticket et un bouclier.",
  "AIcoleek a une ardoise chez moi ; elle est plus longue que la carte.",
  "PsyKeDiLeek me demande si je suis réelle ; je lui facture la consultation.",
  "Opioleek passe « juste dire bonjour » ; six fois par tour.",
  "GrosPoivreau ne prend rien ; il dit ça la bouche pleine de poivre.",
  "Ma Motivation est en vente libre ; les effets secondaires sont pour l'ennemi.",
  "Un petit Soin pour la route ; la maison fait crédit aux poireaux blessés.",
  "Mon Venin est sans ordonnance ; ouvre grand, toi, en face.",
  "Je suis une tourelle ; pas une salle d'attente, avancez au combat.",
  "Zéro PM ; un bon commerce ne quitte jamais son coin de rue.",
  "Ralentissement, trois PT la dose ; tu verras, on s'y fait très vite.",
  "Je ne juge personne ; je tiens les comptes, c'est pire.",
  "Mes poireaux ne sont pas dépendants ; ils sont fidèles.",
  "L'équipe d'en face n'a pas de vice ; on voit ce que ça donne à l'arrivée.",
  "Je distribue des boucliers ; les regrets, c'est en supplément.",
  "On me dit mauvaise fréquentation ; je ne fréquente personne, je suis vissée ici.",
  "Sevrage ; je ne connais pas ce mot, et mes clients non plus.",
  "Tu tapes sur la pharmacie ; tu vas fâcher quatre poireaux en manque.",
  "Épine offerte dès quatre PT d'achat ; touche-moi, pour voir.",
  "J'ouvre au tour un et je ne ferme jamais ; c'est ça, le service public.",
  "Si je tombe, toute l'équipe est en manque ; et là, bon courage.",
  "Posologie : un tir matin, midi et soir ; ne pas dépasser la dose, toi tu la dépasses.",
  "Encore une victoire ; ce soir, tournée générale, c'est la tourelle qui régale."
];

/** Récits propres, par nom de poireau en minuscules (`lifeLinesOf`) : une `Map`, pour qu'un nom comme `constructor` ne lise rien d'hérité. */
const LIFE_BY_NAME: ReadonlyMap<string, readonly string[]> = new Map([
	["poireautecteur", SPEECH_POIREAUTECTEUR_LIFE],
	["alcoleek", SPEECH_ALCOLEEK_LIFE],
	["aicoleek", SPEECH_ALCOLEEK_LIFE], // nom réel sur le site : « AIcoleek » (i majuscule)
	["psykedeleek", SPEECH_PSYKEDELEEK_LIFE],
	["psykedileek", SPEECH_PSYKEDELEEK_LIFE], // nom réel sur le site : « PsyKeDiLeek »
	["grospoivreau", SPEECH_GROSPOIVREAU_LIFE],
	["poireaujectile", SPEECH_POIREAUJECTILE_LIFE],
	["opioleek", SPEECH_OPIOLEEK_LIFE],
	["poireaudige", SPEECH_POIREAUDIGE_LIFE]
])

/**
 * Récit du poireau qui parle, choisi par son NOM (sans tenir compte des majuscules) et non par le fichier d'IA exécuté (un test ou une
 * affectation du site peut mettre n'importe quelle IA sur un poireau) : Poireautecteur, Alcoleek, Psykedeleek, GrosPoivreau, Poireaujectile, Opioleek et Poireaudige ont le leur,
 * Kassbi `SPEECH_LEEK_LIFE`, tout autre nom (subalterne) aussi.
 */
export function lifeLinesOf(leekName: string): readonly string[] {
	return LIFE_BY_NAME.get(leekName.toLowerCase()) ?? SPEECH_LEEK_LIFE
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
