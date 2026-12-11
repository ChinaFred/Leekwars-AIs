# Table des tâches du plan de bataille. Lue par gen.py.
# refs : (lot de vérification, "V" ou "N", numéro à partir de 1). audit : ids de constats d'audit (fichiers _synthese).

COULOIRS = {
	"PREP": "Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles)",
	"FSC": "Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`)",
	"ENN": "Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`)",
	"EQP": "Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`)",
	"REP": "Repli gelé (`ReservePlan.ts`, `TacticalPlanner.ts`) : corrections de bug seulement",
}

T = []

def t(**k):
	T.append(k)

# ---------------------------------------------------------------- PREP
t(id="01", slug="archive-et-combats-de-reference", couloir="PREP", prio="P1", moteur="sonnet", effort="low", taille="S",
	titre="Rattraper l'archive et jouer les combats de référence",
	agents="éleveur (lancement des combats et du workflow), puis `stratege` pour la lecture",
	par="Sans objet : première fiche. Parallèle avec toutes les fiches PREP.", dep=[],
	mission="Donner au plan une base mesurée : archiver les combats déjà joués et non archivés, puis obtenir au moins 20 combats de "
		"Kassbi sur la version publiée (dont des combats avec invocation) et un combat d'éleveur Kassbi + Poireautecteur. "
		"Sans cela aucune fiche à effet tactique ne peut être validée en combat.",
	refs=[("budget-recherche", "V", 5), ("bulbes-compteur", "V", 9), ("equipe-protocole", "V", 12)],
	audit=["coherence-docs-code-5"],
	fichiers=["LWGarden/Data/ (écrit par le workflow « Archive des combats », jamais à la main)", "LWGarden/Data/resume.md (régénéré)"],
	commits=["Aucun commit de code. Le workflow « Archive des combats » publie lui-même les données ; `git pull` ensuite."],
	hors=["Lancer un déploiement : seulement sur demande explicite de l'éleveur (skill `deploie-leek`).",
		"Régler quoi que ce soit dans `src/` à partir de ces combats : c'est l'objet des autres fiches."],
	fin=["L'archive contient les combats de l'historique public postérieurs au dernier combat archivé.",
		"Au moins 20 combats de Kassbi sur la version publiée sont archivés, ou le nombre réel est donné avec la raison.",
		"Un combat d'éleveur Kassbi + Poireautecteur est joué et ses journaux sont lus (un combat de test n'est pas archivé par le workflow : le lire par l'API).",
		"`LWGarden/Data/resume.md` est régénéré ; le bilan de Kassbi et celui de Poireautecteur sont donnés séparément dans la réponse."])

t(id="02", slug="instrumentation-des-operations", couloir="PREP", prio="P1", moteur="opus", effort="medium", taille="S",
	titre="Journaliser le coût de l'observation, du tour de bulbe et des phases non comptées du faisceau",
	par="Oui. Les couloirs FSC, ENN et EQP attendent cette fiche (elle touche un peu de chacun de leurs fichiers).", dep=[],
	mission="Ajouter trois mesures au journal de combat, sans changer aucune décision : le coût de l'observation du tour, le compteur "
		"d'opérations à l'entrée et à la fin d'un tour de bulbe, et les deux phases du faisceau qui n'ont pas de compteur. "
		"Toutes les fiches de performance et de budget lisent ces lignes.",
	refs=[("accesseurs-ops", "V", 9), ("accesseurs-ops", "V", 6), ("bulbes-compteur", "V", 1), ("bulbes-compteur", "N", 1)],
	audit=[],
	fichiers=["src/Brain/TurnObservation.ts", "src/Brain/BookTurn.ts", "src/Team/BulbTurn.ts", "src/Classes/Plannification/BookBeam.ts (BeamMeter seulement)",
		"docs/observation-et-faisceau.md", "tests/ (politique du journal)"],
	commits=["`feat(journal): coût de l'observation, du tour de bulbe et des phases du faisceau` (Stratégie : aucun changement de comportement)"],
	hors=["Toute optimisation : cette fiche mesure, elle ne réduit rien.",
		"Le plafond relatif de la carte du bulbe et l'observation à la demande : fiche 303.",
		"Les points 2 et 3 du constat « boucle des candidats » (équivalence délicate) : différés."],
	fin=["Format exact de la ligne du bulbe : `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %)`, sous un préfixe autre que `Operations:` (la fiche 03 la lit).",
		"Une ligne `[Observe] ops: memory <a>, reachable <b>, threat <c>` par tour de poireau.",
		"Aucune décision ne change : la suite complète passe sans modifier une valeur attendue de plan."])

t(id="03", slug="fightsummary-bulbes-et-bilan-par-poireau", couloir="PREP", prio="P1", moteur="sonnet", effort="high", taille="S",
	titre="FightSummary : tours de bulbe lus correctement et bilan séparé par poireau",
	par="Oui (Python seul, aucun fichier commun avec 02).", dep=[],
	mission="Corriger l'outil de résumé pour qu'il ne compte plus chaque tour de bulbe comme « interrompu ou en erreur », qu'il lise la "
		"nouvelle ligne `[Bulb] ops` sans fausser les opérations du chef, et qu'il donne le bilan par poireau et par version "
		"(aujourd'hui le « 95 % de victoires » mélange Kassbi et Poireautecteur).",
	refs=[("bulbes-compteur", "N", 1)],
	audit=["mesures-ops-11", "mesures-ops-10"],
	fichiers=["LWGarden/src/FightSummary.py", "LWGarden/tests/", "LWGarden/Data/resume.md (régénéré)"],
	commits=["`fix(garden): tours de bulbe et bilan par poireau dans le résumé`"],
	hors=["Changer le format des journaux côté TypeScript (fiche 02)."],
	fin=["`python -m unittest discover -s LWGarden/tests -p \"test*.py\"` passe, avec un test « combat avec bulbe et ligne `[Bulb] ops` ».",
		"`resume.md` donne victoires, défaites et nuls par poireau et par version publiée."])

t(id="04", slug="banc-de-rejeu-des-decisions", couloir="PREP", prio="P1", moteur="fable", effort="high", taille="M",
	titre="Banc d'essai hors ligne : rejouer les décisions des combats archivés",
	par="Oui.", dep=[],
	mission="Construire un banc qui reconstruit l'état de chaque début de tour d'un de nos poireaux à partir de `fight.json`, rejoue la "
		"décision avec le code compilé courant, et compare deux versions du code sur les mêmes états. Il sert à juger un réglage "
		"du faisceau sans attendre vingt combats par variante.",
	refs=[("budget-recherche", "N", 1)],
	audit=[],
	fichiers=["scripts/bench/ (nouveau, .mjs sans dépendance)", "tests/ (un test court du banc)", "package.json (script `bench`)", ".claude/skills/profil-ops/SKILL.md"],
	commits=["`build(banc): rejeu hors ligne des décisions des combats archivés`"],
	hors=["Jouer des combats entiers contre une IA adverse (moteur officiel en local) : seulement si le rejeu des décisions ne suffit pas.",
		"Écrire des sorties dans le dépôt : le banc affiche, il n'écrit aucun fichier suivi."],
	fin=["`npm run bench -- --from <commit A> --to <commit B>` (ou équivalent documenté) donne : nombre d'états rejoués, part des tours 1 différents, exemples d'identifiants de combat et de tour.",
		"Point de départ disponible : `refactoring/sondes/modele-ennemi/scripts/replay.mjs` (rejeu de 4 800 tours, chemins à adapter).",
		"Les limites du banc sont écrites en tête du script (ce que `fight.json` ne donne pas)."])

t(id="05", slug="banc-de-cout-en-operations", couloir="PREP", prio="P2", moteur="opus", effort="high", taille="M",
	titre="Mesurer le coût en opérations hors ligne et retirer les aides de mesure mortes",
	par="Oui.", dep=[],
	mission="Rendre réutilisable le modèle de coût validé pendant l'étude (coûts natifs officiels + 0,6 par nœud d'expression, écart de "
		"1 à 3 % sur trois phases d'un tour réel) pour qu'une fiche de performance chiffre son gain avant et après sans combat. "
		"Retirer les aides de mesure que plus rien n'appelle et réécrire le skill `profil-ops` autour des lignes de journal réelles.",
	refs=[("accesseurs-ops", "V", 10), ("accesseurs-ops", "V", 1)],
	audit=[],
	fichiers=["scripts/bench/ (outil de coût)", "src/Toolbox/Debug.ts (aides mortes)", "tests/ correspondants", ".claude/skills/profil-ops/SKILL.md"],
	commits=["`build(banc): modèle de coût en opérations hors ligne`", "`refactor(outils): retire les aides de mesure sans appelant` (aucun changement de comportement)"],
	hors=["Les optimisations elles-mêmes : fiches 104, 202 et 207.", "Seule la partie « outil » du constat sur les accesseurs est à faire ici."],
	fin=["L'outil donne, pour un état rejoué, les opérations par phase et la part native, et annonce son écart mesuré sur un tour réel journalisé.",
		"Point de départ : `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`, `batch.py`)."])

t(id="06", slug="strategies-md-lisible-et-a-jour", couloir="PREP", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Rendre `docs/strategies.md` lisible, à jour, et modifiable par plusieurs fiches à la fois",
	par="Oui (documents seuls).", dep=[],
	mission="Le document de stratégie tient son budget de 250 lignes avec des lignes de 15 000 caractères : deux fiches qui le modifient en "
		"parallèle entrent en conflit à coup sûr, et plusieurs valeurs y sont périmées. Le restructurer (le livre en tête, une règle "
		"par ligne, le repli gelé en annexe courte) et corriger les valeurs fausses.",
	refs=[],
	audit=["coherence-docs-code-4", "coherence-docs-code-2", "coherence-docs-code-3", "coherence-docs-code-11", "coherence-docs-code-13", "equipe-communication-12"],
	fichiers=["docs/strategies.md", "docs/observation-et-faisceau.md", "scripts/check-doc-budget.mjs", ".claude/skills/doc-light/SKILL.md",
		"commentaires périmés cités par les constats (sans changer de code)"],
	commits=["`docs(strategie): le livre en tête, une règle par ligne, valeurs à jour`"],
	hors=["Changer une règle ou une constante du code.", "Relever le budget de lignes sans l'accord de l'éleveur : si le contenu utile ne tient pas, le dire et proposer un découpage."],
	fin=["Aucune ligne de `docs/strategies.md` ne dépasse la longueur fixée dans `scripts/check-doc-budget.mjs` (proposition : 400 caractères).",
		"Une section par domaine (observation, carte de danger, livre, équipe et bulbes, budgets, repli gelé) pour que chaque fiche modifie sa section.",
		"Le tableau des poids correspond au code, vérifié par un test ou généré.",
		"Décision à demander à l'éleveur si le contenu ne tient pas dans le budget actuel."])

t(id="07", slug="tests-des-constantes-non-figees", couloir="PREP", prio="P2", moteur="sonnet", effort="medium", taille="S",
	titre="Figer par des tests les seize constantes que rien ne protège",
	par="Oui (tests seuls).", dep=[],
	mission="Seize poids ou constantes peuvent changer sans qu'aucun test échoue. Écrire les quatre tests courts qui les figent, pour que les "
		"fiches suivantes ne les fassent pas dériver sans le voir.",
	refs=[("budget-recherche", "V", 6)],
	audit=["coherence-docs-code-10"],
	fichiers=["tests/ (nouveaux tests seulement)"],
	commits=["`test(profils): fige les poids et constantes sans test`"],
	hors=["Modifier une valeur.", "Les constantes du repli gelé (`NEXT_TURN`)."],
	fin=["Chaque mutation listée dans le constat fait échouer au moins un test."])

# ---------------------------------------------------------------- FSC
t(id="101", slug="correctifs-surs-du-livre", couloir="FSC", prio="P1", moteur="sonnet", effort="high", taille="S",
	titre="Quatre correctifs sûrs du livre (plan de soutien jeté, coupure avec bulbe, nom de groupe, pénalité de fuite)",
	par="Oui : premier du couloir FSC, indépendant des fiches PREP sauf 02.", dep=["02"],
	mission="Corriger quatre défauts du livre dont la correction tient en une à quelques lignes et ne change rien hors du cas fautif. "
		"Le premier est mesuré en combat : un plan fait du seul soin ou boost d'un allié, lancé sans bouger, est jeté comme « ne fait rien ».",
	refs=[("plan-jete", "V", 1), ("plan-jete", "V", 4), ("plan-jete", "V", 5), ("tours-simules", "V", 8)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookPlanner.ts", "src/Classes/Plannification/BookBeam.ts", "tests/team-support.test.mjs", "tests/combat-book-beam.test.mjs", "docs/strategies.md"],
	commits=["`fix(livre): un plan de soutien d'allié sans déplacement n'est plus jeté`",
		"`fix(livre): la coupure du tour 1 ne lève plus avec un bulbe vivant`",
		"`fix(livre): l'étape de repli d'un groupe tir + soutien garde le nom du groupe`",
		"`fix(livre): la pénalité de fuite juge l'action, pas un reste de bouclier`"],
	hors=["Supprimer la sortie « ne fait rien » vers le repli : fiche 106, après la fiche 102.",
		"Supprimer la pénalité de fuite : elle se décide avec la fiche 115."],
	fin=["Un commit par correctif, chacun avec son test qui échoue sans lui."])

t(id="102", slug="rang-de-victoire-au-tour-joue", couloir="FSC", prio="P1", moteur="fable", effort="high", taille="S",
	titre="Une mise à mort certaine du dernier ennemi passe devant toute autre étape",
	par="Non : même couloir que 101.", dep=["101"],
	mission="Le faisceau ne donne aucune valeur à la victoire : une étape qui tue le dernier ennemi cesse d'accumuler, pendant que les "
		"étapes qui attendent ajoutent les tours 2 et 3. Poser, au tour joué seulement, le rang « étape gagnante d'abord », à côté du "
		"rang « mortel en dernier » qui existe déjà. C'est la fin du combat telle que le moteur la définit, pas un seuil.",
	refs=[("victoire", "V", 1)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "tests/combat-book-beam.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(livre): une étape qui gagne le combat passe devant toutes les autres`"],
	hors=["Créditer les tours restants au nœud gagnant ou donner une valeur finie à la victoire : essayé, ne corrige pas (voir le constat).",
		"Le départage entre étapes gagnantes : fiche 103. Le crédit du soin ennemi : fiche 113."],
	fin=["Les trois tests décrits échouent avant et passent après.", "Le test existant qui fige le défaut est réécrit, pas supprimé.",
		"Le journal dit qu'une étape est gagnante (`won`)."])

t(id="103", slug="departage-des-etapes-gagnantes", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Entre deux étapes gagnantes, garder celle dont le jet minimal tue",
	par="Non : même couloir.", dep=["102"],
	mission="Entre étapes gagnantes de même score, le départage retient aujourd'hui celle qui dépense le moins de PT, donc la plus petite "
		"marge de jet. Départager par le jet minimal qui tue, puis le moindre danger, puis la marge moyenne.",
	refs=[("victoire", "V", 2)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/CombatBook.ts (jet minimal par item, si absent)", "tests/combat-book-beam.test.mjs", "docs/strategies.md"],
	commits=["`fix(livre): entre étapes gagnantes, le jet minimal qui tue départage`"],
	hors=["Remplacer la marge de 10 % par une probabilité de tuer : fiche 119."],
	fin=["Le rejeu du combat 55082496 tour 12 retient magnum + magnum."])

t(id="104", slug="perf-du-livre-trois-economies-exactes", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Trois économies d'opérations exactes dans le livre",
	par="Non : même couloir.", dep=["103"],
	mission="Réduire le coût du livre par trois changements qui ne modifient aucun calcul : lecture du danger par identifiant de case, "
		"danger déjà calculé passé à la recherche de repli, et un livre gardé par entité au lieu d'une seule place.",
	refs=[("accesseurs-ops", "N", 1), ("accesseurs-ops", "V", 5), ("accesseurs-ops", "V", 8)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookPlanner.ts", "src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/BookCatalog.ts", "tests/", "docs/observation-et-faisceau.md"],
	commits=["`perf(livre): danger d'une case lu par son identifiant`", "`perf(livre): le repli réutilise le danger déjà calculé`", "`perf(livre): un livre de combat gardé par entité`"],
	hors=["Toute économie qui change l'ordre des candidats (points 2 et 3 du constat « boucle des candidats »)."],
	fin=["Chaque commit prouve l'équivalence : mêmes valeurs sur des mondes aléatoires, à travail égal.",
		"Le gain est chiffré avant et après (journal `[Book] ops` ou banc de la fiche 05), et dit « modélisé » ou « mesuré ».",
		"Le message de commit dit que moins d'opérations ouvre plus souvent le niveau 3 : ce n'est pas « aucun changement de comportement »."])

t(id="105", slug="pt-pm-de-base-des-tours-simules", couloir="FSC", prio="P1", moteur="opus", effort="medium", taille="S",
	titre="Les tours simulés partent des PT et PM pleins, pas de ce qu'il me reste",
	par="Non : même couloir.", dep=["104"],
	mission="Les tours simulés 2 et 3 reçoivent les PT et PM restants au moment du plan : après la salutation du tour 1 (1 PT), ils sont "
		"simulés avec 9 PT au lieu de 10. Les faire partir du total de l'entité, boosts actifs retranchés.",
	refs=[("tours-simules", "V", 2)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookCatalog.ts", "src/Classes/Plannification/CombatBook.ts", "tests/", "docs/strategies.md"],
	commits=["`fix(livre): les tours simulés partent des PT et PM pleins`"],
	hors=["Déplacer la salutation après le plan : fiche 306."],
	fin=["Test : après 1 PT dépensé avant le plan, le tour simulé 2 lit un combo à 10 PT."])

t(id="106", slug="plan-vide-execute-sans-repli", couloir="FSC", prio="P1", moteur="fable", effort="high", taille="M",
	titre="Quand le meilleur enchaînement commence par attendre, exécuter ce choix au lieu d'appeler le repli gelé",
	par="Non : même couloir.", dep=["102", "105"],
	mission="Quand le premier tour du meilleur enchaînement est vide, le livre rend la main au repli gelé, qui décide par seuils : le verdict "
		"du score est remplacé. Sur les versions récentes ce repli est inutile ou nuisible dans 10 tours sur 12. Rendre le plan vide et "
		"l'exécuter ; le repli ne reste que sans faisceau (carte coupée, exception, budget).",
	refs=[("plan-jete", "V", 2)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookPlanner.ts", "src/Brain/BookTurn.ts", "src/Team/BulbTurn.ts", "tests/combat-book-beam.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(livre): un meilleur enchaînement qui attend est exécuté, sans repli`"],
	hors=["Ajouter une condition « seulement si les tours simulés ont des dégâts » : règle de plus à côté du score, écartée.",
		"Le report des puces après une cible morte : écarté (4 lancers récupérables sur 443 combats)."],
	fin=["Les 12 tours cités sont rejoués (banc de la fiche 04 ou script) et le résultat est donné tour par tour.",
		"Touche `BookTurn.ts` et `BulbTurn.ts` : ne pas intégrer pendant une fiche EQP en cours."])

t(id="107", slug="budget-du-faisceau-garde-par-parent", couloir="FSC", prio="P1", moteur="fable", effort="high", taille="M",
	titre="Budget du faisceau : garde par parent, niveau partiel gardé, fin de la règle des 30 %",
	par="Non : même couloir.", dep=["106"],
	mission="Un niveau du faisceau coupé en cours est jeté en entier (1,64 M d'opérations perdues dans le seul cas récent) et une règle "
		"périmée (30 % dépensés) empêche le 3e tour simulé dans 19 tours sur 20 arrêtés à la profondeur 2. Garder le travail déjà fait, "
		"puis retirer la règle des 30 %, sauter un niveau qui ne peut pas changer le tour joué, et donner une marge absolue aux poireaux à 1 M.",
	refs=[("budget-recherche", "V", 2), ("budget-recherche", "V", 3), ("budget-recherche", "V", 4), ("bulbes-compteur", "V", 6)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts (`runBeam`)", "src/Classes/Plannification/BookBudget.ts", "src/Toolbox/Budgets.ts", "tests/", "docs/observation-et-faisceau.md", "docs/strategies.md"],
	commits=["`fix(livre): garde par parent et niveau partiel gardé quand le budget coupe`",
		"`fix(livre): retire la règle des 30 % qui fermait le 3e tour simulé`",
		"`perf(livre): saute un niveau quand tous les nœuds partagent le même tour 1`",
		"`fix(budget): marge absolue de 100 000 opérations sous le plafond de recherche`"],
	hors=["Élargir le faisceau : fiche 117.", "Recalibrer seulement la marge 0,55 : ne corrige pas le cas mesuré."],
	fin=["Ordre des commits imposé : la règle des 30 % ne se retire qu'après la garde par parent.",
		"Le sens du `!` dans la ligne `[Book] ops` est mis à jour dans `docs/observation-et-faisceau.md`."])

t(id="108", slug="invocation-plafonnee-par-les-pv-ennemis", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
	titre="La valeur d'une invocation dépend des PV qu'il reste aux ennemis",
	par="Non : même couloir.", dep=["107"],
	mission="Un bulbe vaut 55,6 points que le dernier ennemi ait 5 ou 600 PV : l'invocation de 6 PT part contre un ennemi presque mort. "
		"Plafonner la valeur de l'invocation par ce que les ennemis vivants peuvent encore perdre.",
	refs=[("victoire", "N", 2)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookSummonValue.ts", "src/Classes/Plannification/BookBeam.ts (`summonOf`)", "tests/summon-value.test.mjs", "docs/strategies.md"],
	commits=["`fix(livre): la valeur d'une invocation est plafonnée par les PV ennemis restants`"],
	hors=["Un terme « leurre » : deux combats contradictoires, écarté pour l'instant.", "Recalibrer les taux 0,48 / 0,33 / 0,13 : après les combats de la fiche 01."],
	fin=["Le plafond est une valeur lue par le score, pas une condition d'interdiction."])

t(id="109", slug="valeur-de-la-proteine-du-bulbe", couloir="FSC", prio="P1", moteur="fable", effort="high", taille="M",
	titre="La protéine d'un bulbe vaut les dégâts que le chef prévoit vraiment",
	par="Non : même couloir.", dep=["108"],
	mission="Le boost de force lancé sur un allié est valorisé comme si l'allié frappait de tous ses PT : la protéine du bulbe vaut 72 à 81 "
		"points même quand le chef ne peut pas frapper, et passe devant le soin d'un chef mourant (1 protéine sur 9 suivie de dégâts). "
		"Tirer sa valeur des dégâts de l'enchaînement retenu par le chef.",
	refs=[("bulbes-compteur", "V", 8), ("bulbes-compteur", "V", 10)],
	audit=["livre-preparation-7"],
	fichiers=["src/Classes/Plannification/AllySupport.ts", "src/Classes/Plannification/TacticalTypes.ts (`TacticalPlan.later`)", "src/Classes/Plannification/BookPlanner.ts",
		"src/Classes/Plannification/BookSummonValue.ts", "src/Team/TeamPlans.ts", "tests/", "docs/strategies.md"],
	commits=["`fix(livre): le boost d'un allié vaut les dégâts qu'il prévoit, pas ses PT pleins`", "`fix(livre): gardes de la valeur moyenne du bulbe (recharge absente ou courte)`"],
	hors=["Ajouter un seuil du type « pas de protéine si le chef est loin » : interdit par la règle d'or.", "Le terme leurre."],
	fin=["Indicateur à suivre en combat : part des protéines de bulbe suivies de dégâts du chef (1 sur 9 avant).",
		"Le constat d'audit « durée − 1 » (livre-preparation-7) est tranché dans la même fiche : dire ce que le moteur donne et aligner le calcul.",
		"Touche `TeamPlans.ts` : ne pas intégrer pendant une fiche EQP en cours."])

t(id="110", slug="suite-avec-le-meme-item", couloir="FSC", prio="P2", moteur="opus", effort="high", taille="S",
	titre="« Achever puis entamer » : le même item peut servir sur la cible suivante",
	par="Non : même couloir.", dep=["109"],
	mission="Après avoir achevé une cible, le livre interdit sur la suivante tout item déjà tiré, même s'il lui reste des lancers : une "
		"étincelle qui tue un bulbe prive la suite de l'étincelle. N'interdire que les items épuisés.",
	refs=[("tours-simules", "V", 7), ("tours-simules", "N", 1)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts (`finisherOf`, `followOf`)", "tests/combat-book-beam.test.mjs", "docs/strategies.md"],
	commits=["`fix(livre): la suite après une mise à mort réutilise les items non épuisés`"],
	hors=["Une clé de table étendue : plus lourd, écarté."],
	fin=["Jamais de combo illégal : le total des lancers par famille est validé contre `uses`."])

t(id="111", slug="seuil-de-pv-des-boosts-retire-du-livre", couloir="FSC", prio="P2", moteur="opus", effort="medium", taille="S",
	titre="Sous 50 % de PV, le livre examine de nouveau les boosts",
	par="Non : même couloir.", dep=["110"],
	mission="Sous 50 % de PV le livre n'examine aucun boost : c'est une règle à seuil posée à côté du score, contraire à la règle d'or. "
		"Retirer le test pour le livre ; le danger exposé et le classement des étapes mortelles jugent déjà.",
	refs=[("budget-recherche", "V", 7)],
	audit=["livre-preparation-5"],
	fichiers=["src/Brain/StrengthBoost.ts (`bestReadyBoost`)", "tests/", "docs/strategies.md"],
	commits=["`fix(livre): le score juge les boosts sous 50 % de PV, plus un seuil`"],
	hors=["`MIN_LIFE_RATIO_FOR_BOOST` reste au repli gelé.", "Les autres règles hors score du constat : fiches 115 et 306."],
	fin=["Le coût en opérations sous 50 % de PV est mesuré (plus de variantes de boost par nœud)."])

t(id="112", slug="exactitude-du-livre-epee-large-et-bouclier", couloir="FSC", prio="P2", moteur="opus", effort="high", taille="M",
	titre="Exactitude du livre : bonus de force de l'épée large, et mon bouclier qui n'est plus « consommé »",
	par="Non : même couloir.", dep=["111"],
	mission="Deux écarts avec le moteur dans le livre : le bonus de force de l'épée large (+40 par coup sur le lanceur, cumulable, 2 tours), "
		"arme actuelle de Kassbi, n'existe pas ; et mon bouclier absolu est traité comme une réserve qui s'use alors que le moteur le "
		"retire à chaque coup sans le consommer.",
	refs=[("boucliers-degats", "N", 2), ("boucliers-degats", "V", 1)],
	audit=[],
	fichiers=["src/Classes/Plannification/CombatBook.ts", "src/Classes/Plannification/BookCatalog.ts", "src/Classes/Plannification/BookBeam.ts", "tests/book-beam-equivalence.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(livre): compte le bonus de force de l'épée large`", "`fix(livre): mon bouclier n'est plus consommé par le danger`"],
	hors=["Étapes 2 et 3 du constat sur mes boucliers (crédit coup par coup) : seulement avant d'équiper une puce de bouclier."],
	fin=["Pour le bouclier : seule l'étape 1 du constat est demandée."])

t(id="113", slug="soin-ennemi-sans-credit-des-pv-regagnes", couloir="FSC", prio="P2", moteur="fable", effort="high", taille="M",
	titre="Le soin simulé de l'ennemi ne rend plus l'attente rentable",
	par="Non : même couloir.", dep=["112", "04"],
	mission="Les PV que l'ennemi regagne par soin simulé sont crédités de nouveau comme dégâts utiles aux tours suivants : plus l'ennemi se "
		"soigne, plus attendre vaut. Ne créditer que les PV que l'ennemi avait au tour réel.",
	refs=[("victoire", "V", 3)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts (`stepOf`, chemin noté de `expandTurn`)", "tests/", "docs/strategies.md"],
	commits=["`fix(livre): les PV regagnés par le soin ennemi ne sont plus crédités comme dégâts`"],
	hors=[],
	fin=["Aucune variante n'a été validée pendant l'étude : mesurer sur le banc de la fiche 04 avant de livrer, et rendre le chiffre.",
		"Équivalence stricte quand l'ennemi n'a pas de soin."])

t(id="114", slug="danger-des-tours-simules-qui-suit-l-ennemi", couloir="FSC", prio="P2", moteur="fable", effort="xhigh", taille="L",
	titre="Aux tours simulés, le danger de ma case suit la position simulée de l'ennemi",
	par="Non : même couloir.", dep=["113"],
	mission="Aux tours simulés 2 et 3 le faisceau déplace l'ennemi pour calculer mes tirs, mais lit le danger de ma case sur la carte du tour "
		"réel. Donner au danger des tours simulés une source qui suit l'ennemi : sa capacité par distance, que la carte calcule déjà. "
		"Commencer par journaliser l'erreur de prévision actuelle.",
	refs=[("tours-simules", "V", 1)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/BookPlanner.ts", "src/Classes/Context/ThreatMap.ts (lecture de `boundByDistance`)", "tests/", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`feat(journal): erreur de prévision du danger des tours simulés`", "`feat(livre): le danger des tours simulés suit l'ennemi simulé`"],
	hors=["Recalculer une carte de danger par tour simulé : trop cher, écarté."],
	fin=["Le premier commit est livré et mesuré avant le second.", "Lit `ThreatMap.ts` : ne pas intégrer pendant une fiche ENN qui modifie `boundByDistance`."])

t(id="115", slug="eclaireur-d-approche", couloir="FSC", prio="P2", moteur="fable", effort="high", taille="M",
	titre="Un candidat d'approche dans le faisceau, puis l'approche passive jugée par le score",
	par="Non : même couloir.", dep=["105", "114"],
	mission="Quand aucun tir n'existe ce tour, le faisceau ne garde qu'une case sans tir, choisie sur la seule note du tour : une approche en "
		"deux tours à travers le danger n'est jamais explorée. Ajouter au tour 1 un « éclaireur » (le candidat sans tir non mortel de plus "
		"grand progrès) et laisser les tours 2 et 3 décider. Ensuite seulement, faire de l'approche passive un candidat du faisceau.",
	refs=[("tours-simules", "V", 6), ("tours-simules", "V", 5)],
	audit=["execution-repli-budget-6"],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/PassiveApproach.ts", "src/Brain/BookTurn.ts", "tests/", "docs/strategies.md"],
	commits=["`feat(livre): un éclaireur d'approche au tour 1 du faisceau`", "`fix(tour): l'approche passive devient un candidat du livre` (second temps, après mesure du premier)"],
	hors=["Le « progrès au prorata des dégâts manquants » : nouveau terme heuristique, écarté."],
	fin=["Coût mesuré : environ 57 000 opérations par tour attendues (un nœud de plus au niveau 2)."])

t(id="116", slug="perte-attendue-et-garde-letale", couloir="FSC", prio="P3", moteur="fable", effort="xhigh", taille="M",
	titre="Séparer la perte attendue de la garde létale, puis caler la fraction sur les combats",
	par="Non : même couloir.", dep=["115", "01"],
	mission="Le danger d'une case est un quasi-majorant lu de trois façons (100 % pour la garde létale, 0,5 dans le score, 50 % pour les PV du "
		"tour suivant) et jamais calé sur ce que l'ennemi fait (réalisé : 0,38 en moyenne, 0,50 en duel, 0,18 avec invocations). Séparer "
		"les deux notions dans le code, journaliser prévu et subi par ennemi, puis caler.",
	refs=[("tours-simules", "V", 3)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/BookObjective.ts", "src/Brain/TurnObservation.ts (journal)", "tests/", "docs/strategies.md"],
	commits=["`refactor(livre): une seule fonction de perte attendue`", "`feat(journal): danger prévu et dégâts subis par ennemi`", "calage : commit séparé, après au moins 20 combats"],
	hors=["Changer la garde létale : elle reste sur le majorant."],
	fin=["Le calage ne se fait que sur des combats archivés de la version courante."])

t(id="117", slug="parents-adaptatifs", couloir="FSC", prio="P3", moteur="fable", effort="high", taille="M",
	titre="Réinvestir les opérations libres : plus de parents développés par niveau",
	par="Non : même couloir.", dep=["107", "04"],
	mission="Seul levier mesurable pour réinvestir le budget libre : développer jusqu'à 12 parents par niveau tant que le reste d'opérations "
		"couvre le nœud le plus cher déjà développé. Gain en combat non démontré : à valider sur le banc, puis en combats.",
	refs=[("budget-recherche", "V", 1)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts (`selectNodes`, `runBeam`)", "tests/", "docs/observation-et-faisceau.md", "docs/strategies.md"],
	commits=["`feat(livre): jusqu'à 12 parents développés par niveau quand le budget le permet`"],
	hors=["Profondeur 4, plus de groupes raffinés, deux cases par groupe : mesurés nuls ou négatifs."],
	fin=["Résultat du banc donné avant toute publication : part des tours 1 différents et coût.", "Sans compteur d'opérations (tests), 5 parents comme aujourd'hui."])

t(id="118", slug="boucliers-adverses-duree-et-relance", couloir="FSC", prio="P3", moteur="fable", effort="high", taille="L",
	titre="Aux tours simulés, le bouclier de la cible expire et se relance",
	par="Non : même couloir.", dep=["117"],
	mission="Le bouclier de la cible est lu à sa valeur du tour réel pour les trois tours simulés : la valeur est fausse une fois sur deux au "
		"tour 2 et deux fois sur trois au tour 3. Lire ses effets (valeur, tours restants) et la recharge de ses puces de bouclier.",
	refs=[("boucliers-degats", "V", 6)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/BookEnemyModel.ts", "src/Classes/Plannification/BookSummon.ts", "tests/", "docs/strategies.md"],
	commits=["`feat(livre): bouclier de la cible avec durée et relance aux tours simulés`"],
	hors=[],
	fin=["Le coût en tables supplémentaires est journalisé dans la ligne `[Book] ops`.", "L'hypothèse « relance dès que possible » est écrite dans `docs/strategies.md`."])

t(id="119", slug="probabilite-de-tuer-exacte", couloir="FSC", prio="P3", moteur="fable", effort="xhigh", taille="L",
	titre="Juger la certitude d'une mise à mort sur le jet, pas sur la moyenne × 1,1",
	par="Non : même couloir.", dep=["103", "118"],
	mission="Une mise à mort est dite certaine quand la moyenne dépasse 1,1 × les PV : des victoires certaines sont comptées mortelles, des "
		"victoires à 80 % sont comptées sûres. Remplacer la marge par la probabilité de tuer calculée sur les jets.",
	refs=[("victoire", "N", 1)],
	audit=[],
	fichiers=["src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/CombatBook.ts", "src/Classes/Plannification/TacticalScore.ts (lecture seule si gelé)", "tests/", "docs/strategies.md"],
	commits=["`feat(livre): la certitude d'une mise à mort vient de la probabilité de tuer`"],
	hors=["Modifier le repli gelé."],
	fin=["Le coût en opérations du calcul est mesuré."])

# ---------------------------------------------------------------- ENN
t(id="201", slug="recharge-exacte-des-puces-ennemies", couloir="ENN", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Lire la recharge exacte des puces ennemies",
	par="Oui : premier du couloir ENN, indépendant du couloir FSC.", dep=["02"],
	mission="La carte de danger retire à tort une puce ennemie qui sera prête à son prochain tour (Venin relancé au combat 55084887 tour 8 : "
		"danger annoncé 0, 249 PV subis). Lire la recharge avec `chip.currentCooldownOf(ennemi)` : prête si la valeur est inférieure ou égale à 1.",
	refs=[("modele-ennemi", "V", 1), ("modele-ennemi", "N", 1)],
	audit=[],
	fichiers=["src/Classes/Context/EnemyMemory.ts", "types/leekwars.d.ts", "tests/ (assertion Venin à réécrire)", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(observation): une puce ennemie prête à son prochain tour reste dans la carte de danger`"],
	hors=["Les PT et PM de l'ennemi : fiche 203."],
	fin=["L'assertion Venin qui fige la règle fausse est réécrite, pas supprimée.", "À faire avant la fiche 203."])

t(id="202", slug="perf-observation-memo-et-caches-d-items", couloir="ENN", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Deux économies exactes : soin attendu de l'ennemi mémorisé, caractéristiques d'items lues une fois",
	par="Non : même couloir que 201.", dep=["201"],
	mission="`expectedHeal` est recalculé à chaque état simulé du faisceau (3,9 à 7,2 % du tour) et les caractéristiques fixes des armes et "
		"puces sont relues par des accesseurs natifs facturés à chaque accès. Mémoriser les deux, sans changer aucun calcul.",
	refs=[("accesseurs-ops", "V", 2), ("accesseurs-ops", "V", 1)],
	audit=[],
	fichiers=["src/Classes/Context/EnemyMemory.ts", "src/Classes/Context/ShotPlan.ts", "tests/", "docs/observation-et-faisceau.md"],
	commits=["`perf(observation): mémorise le soin attendu d'un ennemi`", "`perf(observation): caractéristiques d'armes et de puces lues une fois par combat`"],
	hors=["La partie « coordonnées » du constat sur les accesseurs : fiche 207.", "Un module global à accesseurs fonctionnels : écarté."],
	fin=["Seule la partie (1) « items » du constat sur les accesseurs est demandée ici.", "Équivalence prouvée et gain chiffré comme à la fiche 104."])

t(id="203", slug="pt-pm-force-courants-de-l-ennemi", couloir="ENN", prio="P1", moteur="fable", effort="high", taille="M",
	titre="PT, PM et force de l'ennemi : la valeur courante moins les boosts qui expirent",
	par="Non : même couloir.", dep=["202"],
	mission="Les PT et PM d'un ennemi sont pris au plus grand jamais vu : un boost expiré reste compté à vie et une entrave est ignorée "
		"(exactitude 80,8 % sur les PT). La valeur courante moins les boosts qu'il s'est lancés et qui expirent donne 99,3 %.",
	refs=[("modele-ennemi", "V", 2), ("modele-ennemi", "N", 1)],
	audit=[],
	fichiers=["src/Classes/Context/EnemyMemory.ts", "src/Classes/Context/EntityProfile.ts", "types/leekwars.d.ts", "tests/", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(observation): PT, PM et force de l'ennemi lus à leur valeur courante`"],
	hors=[],
	fin=["Changement large : le danger baisse sur un tour sur cinq, Kassbi approchera plus. À valider par au moins 20 combats avant d'empiler d'autres changements tactiques.",
		"Les trois tests du « maximum vu » sont remplacés par des tests « valeur courante moins boosts expirants »."])

t(id="204", slug="degats-ennemis-exacts-dans-la-carte", couloir="ENN", prio="P2", moteur="opus", effort="high", taille="M",
	titre="Carte de danger : vulnérabilité, poison des armes mixtes, puissance, force négative",
	par="Non : même couloir.", dep=["203"],
	mission="La carte de danger ignore quatre termes des dégâts ennemis du moteur. Le plus lourd : la vulnérabilité posée par le fusil à "
		"pompe adverse (combat 55085491 tour 3 : 386 PV subis pour un danger annoncé de 379,6), qui fait que le danger n'est plus un majorant.",
	refs=[("boucliers-degats", "N", 1), ("boucliers-degats", "V", 4)],
	audit=[],
	fichiers=["src/Classes/Context/ShotPlan.ts", "src/Classes/Context/ThreatMap.ts", "src/Classes/Plannification/CombatBook.ts", "types/leekwars.d.ts", "tests/", "docs/strategies.md"],
	commits=["`fix(danger): la vulnérabilité posée par l'ennemi entre dans la carte`", "`fix(danger): poison des armes mixtes, puissance et force négative`"],
	hors=[],
	fin=["Touche `CombatBook.ts` : ne pas intégrer pendant une fiche FSC en cours."])

t(id="205", slug="laser-ennemi-en-ligne-et-corps-du-tireur", couloir="ENN", prio="P2", moteur="opus", effort="high", taille="M",
	titre="Le laser ennemi traverse les entités ; le tireur ne se bloque plus lui-même",
	par="Non : même couloir.", dep=["204"],
	mission="La carte applique au laser ennemi la ligne de vue ordinaire : une case derrière un bulbe est notée 0 alors que le laser la touche "
		"(12 tours dans 6 combats). Et la case actuelle du tireur bloque ses propres tirs depuis une autre case.",
	refs=[("modele-ennemi", "V", 3), ("modele-ennemi", "V", 7)],
	audit=[],
	fichiers=["src/Classes/Context/ThreatMap.ts", "src/Classes/Context/ShotPlan.ts", "src/Classes/Context/LaserLine.ts", "tests/threat-map-equivalence.test.mjs", "docs/strategies.md"],
	commits=["`fix(danger): le laser ennemi touche toute sa ligne`", "`fix(danger): la case actuelle du tireur ne bloque plus ses tirs depuis une autre case`"],
	hors=[],
	fin=["Les trois chemins de test de portée (`canHit`, `hitSignature`, chemin rapide de `bestThreat`) restent d'accord : l'oracle des tests d'équivalence le vérifie.",
		"Cache de ligne de vue : clé propre à l'ennemi ; une erreur de cache périmé a déjà coûté un combat (55084891)."])

t(id="206", slug="petites-exactitudes-de-la-carte", couloir="ENN", prio="P2", moteur="sonnet", effort="high", taille="S",
	titre="Quatre petites exactitudes de la carte de danger",
	par="Non : même couloir.", dep=["205"],
	mission="Quatre défauts vrais mais rares, chacun d'une ligne à quelques lignes : nombre d'ennemis vivants passé au repli, plafond de cases "
		"porté à la taille de la carte, filtre de « dominance » supprimé, ennemi mort retiré de la carte calculée pour un allié.",
	refs=[("modele-ennemi", "V", 5), ("modele-ennemi", "V", 8), ("modele-ennemi", "V", 6), ("modele-ennemi", "V", 4)],
	audit=[],
	fichiers=["src/Classes/Context/ThreatMap.ts", "src/Brain/TurnObservation.ts", "tests/threat-map-equivalence.test.mjs", "docs/strategies.md"],
	commits=["`fix(danger): le nombre d'ennemis de la carte est celui des vivants`", "`fix(danger): plafond de cases à la taille de la carte`",
		"`fix(danger): retire le filtre de dominance des armes`", "`fix(danger): un ennemi tué ce tour sort de la carte d'un allié`"],
	hors=["L'attribution des frappes à plusieurs ennemis (posture) : ne rien faire."],
	fin=["Le quatrième commit est sans objet si la fiche 304 supprime les plans calculés pour les bulbes : le dire et le sauter."])

t(id="207", slug="perf-carte-coordonnees-et-zones", couloir="ENN", prio="P3", moteur="opus", effort="high", taille="M",
	titre="Économies d'opérations de la carte : coordonnées en champs, zones à la demande",
	par="Non : même couloir.", dep=["206", "05"],
	mission="Les coordonnées de case sont relues par des accesseurs natifs à chaque accès et les zones atteignables des autres entités sont "
		"calculées à chaque tour sans lecteur. Poser les coordonnées en champs sur nos propres entrées, indexer par `cell.id`, et calculer "
		"les zones à la demande.",
	refs=[("accesseurs-ops", "V", 1), ("accesseurs-ops", "V", 11), ("accesseurs-ops", "V", 4)],
	audit=[],
	fichiers=["src/Classes/Context/ThreatMap.ts", "src/Classes/Context/ReachableCells.ts (ou équivalent)", "src/Brain/TurnObservation.ts", "tests/", "docs/observation-et-faisceau.md"],
	commits=["un commit `perf(...)` par économie, chacun avec sa preuve d'équivalence et son gain chiffré"],
	hors=["La seconde carte du boost de PM : seulement si une puce de PM revient dans l'équipement."],
	fin=["Seule la partie (2) « coordonnées » du constat sur les accesseurs est demandée ici.", "Ne pas optimiser une phase sous 5 % du tour (skill `profil-ops`) : chiffrer d'abord avec l'outil de la fiche 05."])

# ---------------------------------------------------------------- EQP
t(id="301", slug="arret-des-plans-du-chef-pour-les-poireaux", couloir="EQP", prio="P1", moteur="fable", effort="high", taille="M",
	titre="Le chef ne calcule plus de plan complet pour un poireau allié",
	par="Oui : premier du couloir EQP, indépendant des couloirs FSC et ENN.", dep=["02"],
	mission="Le plan complet que le chef calcule pour un poireau allié ne lui apprend rien (mêmes données visibles, même livre), est périmé "
		"dès qu'un ennemi joue entre eux (toujours le cas en N contre N), et coûte au chef 0,25 à 0,45 M d'opérations plus une réserve de "
		"20 %. Combat réel 55086002 : aucun des plans reçus par Poireautecteur n'a été exécuté tel quel. Chaque poireau cherche lui-même, "
		"sur l'état réel de son tour. Les bulbes gardent le plan du chef jusqu'à la fiche 304.",
	refs=[("equipe-protocole", "V", 9), ("equipe-protocole", "V", 4), ("equipe-protocole", "V", 3), ("equipe-protocole", "V", 1), ("equipe-protocole", "V", 2),
		("equipe-protocole", "V", 6), ("equipe-protocole", "V", 7), ("equipe-protocole", "V", 5), ("equipe-protocole", "V", 11), ("equipe-protocole", "V", 10)],
	audit=[],
	fichiers=["src/Brain/BookTurn.ts", "src/Team/TeamPlans.ts", "src/Team/AllyPlanReserve.ts", "src/Team/TeamRoles.ts", "src/Team/TeamChannel.ts", "tests/team-*.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(equipe): chaque poireau allié cherche son plan sur l'état réel`", "`fix(equipe): réserve, plans et élection limités aux entités de notre éleveur`"],
	hors=["Supprimer le code devenu mort : fiche 305, après validation en combat (le retour arrière doit rester un interrupteur de quelques lignes).",
		"Les bulbes : fiche 304.", "Un protocole d'« intentions » : le contenu est déjà observable, gain nul."],
	fin=["Décision d'architecture retenue par l'étude : aucun plan transmis entre poireaux. Si l'éleveur préfère garder les plans du chef, appliquer à la place la liste « si les plans sont gardés » des constats.",
		"Le chef ne pose plus de réserve pour un allié qui ne reçoit pas de plan.",
		"Validation : combat d'éleveur Kassbi + Poireautecteur avant et après (fiche 01)."])

t(id="302", slug="fin-de-la-cible-et-du-soutien-imposes", couloir="EQP", prio="P1", moteur="fable", effort="high", taille="M",
	titre="Plus de cible ni de soutien imposés : le livre de chaque allié choisit",
	par="Non : même couloir que 301.", dep=["301"],
	mission="La cible désignée et le soutien d'allié sont des filtres durs posés hors du score (`focusInReach`, `BeamEnv.focus`, "
		"`allyAidOnly`). Les retirer : la concentration des tirs vient déjà du score (un ennemi entamé est plus près de la mise à mort).",
	refs=[("equipe-protocole", "V", 8), ("accesseurs-ops", "N", 2)],
	audit=[],
	fichiers=["src/Team/TeamOrders.ts", "src/Team/BulbTurn.ts", "src/Brain/BookTurn.ts", "src/Classes/Plannification/BookPlanner.ts et BookBeam.ts (options `focus`, `allyAidOnly`)", "tests/book-focus*.test.mjs", "docs/strategies.md"],
	commits=["`fix(equipe): la cible et le soutien ne sont plus imposés au livre d'un allié`"],
	hors=["Une « prime de concentration » pesée : poids arbitraire de plus, écarté."],
	fin=["Le constat sur `focusInReach` (25 834 opérations natives par appel) disparaît avec le filtre : le vérifier, ne pas l'optimiser à part.",
		"Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours."])

t(id="303", slug="budget-des-tours-de-bulbe", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Tour de bulbe : observation à la demande et plafond de carte relatif au compteur d'entrée",
	par="Non : même couloir.", dep=["302"],
	mission="Au tour d'un bulbe le compteur d'opérations ne repart pas de zéro : il garde les opérations hôte du chef et des bulbes précédents "
		"(1 à 1,6 M sur 3 M à l'entrée). Le bulbe calcule pourtant toute son observation avant de savoir s'il exécute le plan du chef "
		"(26 tours sur 49 pour rien), et le plafond de sa carte est une part du total.",
	refs=[("bulbes-compteur", "V", 1), ("bulbes-compteur", "V", 3), ("equipe-protocole", "N", 1)],
	audit=[],
	fichiers=["src/Team/BulbTurn.ts", "src/Brain/TurnObservation.ts", "src/Toolbox/Budgets.ts", "tests/team-bulbs*.test.mjs", "docs/observation-et-faisceau.md"],
	commits=["`perf(bulbes): l'observation du bulbe n'est calculée que s'il cherche lui-même`", "`fix(bulbes): plafond de la carte du bulbe relatif à son compteur d'entrée`"],
	hors=["Rendre relatifs le plafond global ou la garde d'exécution : ce serait autoriser le dépassement des 100 %.", "L'instrumentation : déjà livrée par la fiche 02."],
	fin=["Aucun changement de décision pour le premier commit."])

t(id="304", slug="bulbes-plan-du-chef-ou-recherche-propre", couloir="EQP", prio="P2", moteur="fable", effort="xhigh", taille="M",
	titre="Bulbes : décider sur mesures entre le plan du chef et la recherche propre",
	par="Non : même couloir.", dep=["303", "01", "101"],
	mission="Deux vérifications de l'étude divergent : l'une recommande que chaque entité, bulbes compris, cherche seule ; l'autre demande de "
		"ne pas basculer avant d'avoir les mesures `[Bulb] ops` (chaque bulbe qui cherche reporte environ 0,44 M d'opérations sur le "
		"suivant). Lire au moins 10 combats avec bulbes, décider, puis appliquer : soit le bulbe cherche seul, soit le plan du chef est "
		"gardé et corrigé (verdict « rien » transmis, réserve seulement pour les alliés planifiables, mesure censurée ignorée).",
	refs=[("bulbes-compteur", "V", 4), ("bulbes-compteur", "V", 5), ("bulbes-compteur", "V", 7), ("equipe-protocole", "V", 9)],
	audit=[],
	fichiers=["src/Team/BulbTurn.ts", "src/Team/TeamPlans.ts", "src/Team/AllyPlanReserve.ts", "src/Brain/BookTurn.ts", "tests/", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["selon la décision : `fix(bulbes): le bulbe cherche son plan lui-même` ou les correctifs des plans gardés, un commit par changement"],
	hors=["Une réserve « bulbes » chez le chef.", "Un terme leurre."],
	fin=["La décision est écrite avec ses chiffres (opérations à l'entrée de chaque bulbe, coupures, tours perdus) dans la réponse, et soumise à l'éleveur avant le code."])

t(id="305", slug="nettoyage-du-code-d-equipe", couloir="EQP", prio="P2", moteur="opus", effort="medium", taille="M",
	titre="Supprimer le code d'équipe que plus rien n'appelle",
	par="Non : même couloir.", dep=["304"],
	mission="Après les fiches 301, 302 et 304 validées en combat, supprimer le code mort (plans d'alliés, réserve, options `focus` et "
		"`allyAid` du livre, `Probe_Team.ts`), ses tests, et mettre à jour les deux documents.",
	refs=[("equipe-protocole", "V", 9)],
	audit=["equipe-communication-12"],
	fichiers=["src/Team/*.ts", "src/Main/Probe_Team.ts", "src/Classes/Plannification/BookPlanner.ts et BookBeam.ts (options mortes)", "tests/team-*.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md", "README.md"],
	commits=["`refactor(equipe): retire le code des plans d'alliés devenu mort` (aucun changement de comportement)"],
	hors=["Supprimer avant la validation en combat des fiches 301, 302 et 304."],
	fin=["Ne supprimer que ce que la décision de la fiche 304 rend réellement mort : lister les fichiers gardés et pourquoi.",
		"Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours."])

# ---------------------------------------------------------------- REP
t(id="401", slug="repli-gele-deux-correctifs", couloir="REP", prio="P1", moteur="sonnet", effort="high", taille="S",
	titre="Repli gelé : ne plus tirer des salves absorbées, et arrêter plus tôt le parcours de progression",
	par="Oui : couloir REP, indépendant de tous les autres.", dep=[],
	mission="Deux corrections permises par le gel du repli (bug et coût, aucune évolution) : le plan B dimensionne ses tirs sur les dégâts "
		"bruts et tire des salves entièrement absorbées par le bouclier de la cible (87 PT sans effet sur 11 tours) ; son parcours de "
		"progression explore jusqu'à 500 cases alors que seules ma case et ma zone sont lues.",
	refs=[("boucliers-degats", "V", 5), ("accesseurs-ops", "V", 7)],
	audit=["coherence-docs-code-12"],
	fichiers=["src/Classes/Plannification/ReservePlan.ts", "tests/", "docs/strategies.md"],
	commits=["`fix(repli): le plan B tire sur les dégâts nets du bouclier de la cible`", "`perf(repli): sortie anticipée du parcours de progression`"],
	hors=["Toute évolution du repli gelé : il ne reçoit que des corrections de bug."],
	fin=["Le second commit rend un résultat identique (une distance de parcours en largeur est définitive dès qu'elle est posée)."])


# ---------------------------------------------------------------- corrections après le lot de vérification « heuristiques »
def _fiche(i):
	return next(x for x in T if x["id"] == i)


def _apres(i, **k):
	T.insert(next(n for n, x in enumerate(T) if x["id"] == i) + 1, k)


_f = _fiche("109")
_f["refs"] = [("bulbes-compteur", "V", 8), ("heuristiques", "V", 8), ("bulbes-compteur", "V", 10)]
_f["audit"] = []
_f["fin"] = ["Indicateur à suivre en combat : part des protéines de bulbe suivies de dégâts du chef (1 sur 9 avant).",
	"La durée du boost d'allié (durée − 1 dans le code, durée dans le moteur) se corrige dans le même commit que la valeur : corrigée seule, elle double une valeur déjà trop haute (81 devient 162 contre 29,6 pour le soin).",
	"Touche `TeamPlans.ts` : ne pas intégrer pendant une fiche EQP en cours."]

_f = _fiche("111")
_f["refs"] = [("heuristiques", "V", 1), ("budget-recherche", "V", 7)]
_f["audit"] = []
_f["prio"] = "P1"
_f["fin"] = ["Le coût en opérations sous 50 % de PV est mesuré : 2,5 à 3,5 fois plus d'unités de travail attendues dans ce cas (sonde).",
	"Seule la règle 1 du second constat (seuil de PV) est à faire ici ; les autres règles hors score ont leurs fiches (115, 302, 306, 307)."]

_f = _fiche("115")
_f["titre"] = "Un candidat d'approche dans le faisceau quand aucun tir n'existe"
_f["mission"] = ("Quand aucun tir n'existe ce tour, le faisceau ne garde qu'une case sans tir, choisie sur la seule note du tour : une approche en "
	"deux tours à travers le danger n'est jamais explorée. Ajouter au tour 1 un « éclaireur » (le candidat sans tir non mortel de plus "
	"grand progrès) et laisser les tours 2 et 3 décider. C'est aussi le préalable de la fiche 307 (approche passive jugée par le score).")
_f["audit"] = []
_f["fichiers"] = ["src/Classes/Plannification/BookBeam.ts", "tests/combat-book-beam.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md"]
_f["commits"] = ["`feat(livre): un éclaireur d'approche au tour 1 du faisceau`"]
_f["hors"] = ["Le « progrès au prorata des dégâts manquants » : nouveau terme heuristique, écarté.", "Retirer l'approche passive : fiche 307.",
	"La partie « boucliers adverses » du second constat : fiche 118."]

_f = _fiche("302")
_f["refs"] = [("equipe-protocole", "V", 8), ("heuristiques", "V", 7), ("accesseurs-ops", "N", 2)]
_f["commits"] = ["`fix(equipe): le soutien d'allié n'est plus imposé au livre` (étape sûre, tout de suite)",
	"`fix(equipe): la cible n'est plus imposée au livre d'un allié` (après un combat d'éleveur de référence)"]
_f["fin"] = ["Les deux vérifications s'accordent sur le retrait des deux filtres ; elles diffèrent sur ce qui les remplace. Livrer d'abord le retrait de `allyAidOnly`. Pour `focus` : retirer, puis comparer un combat d'éleveur avant et après ; n'ajouter le terme de remplacement (dégâts que les alliés infligeront à la cible avant son prochain tour) que si les tirs se dispersent.",
	"Le constat sur `focusInReach` (25 834 opérations natives par appel) disparaît avec le filtre : le vérifier, ne pas l'optimiser à part.",
	"Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours."]

_apres("119", id="120", slug="valeur-des-bulbes-ennemis", couloir="FSC", prio="P3", moteur="fable", effort="xhigh", taille="L",
	titre="Donner une valeur à la mort d'un bulbe ennemi au lieu de l'exclure des cibles",
	par="Non : même couloir.", dep=["109", "119"],
	mission="Une invocation ennemie qui n'a pas pu me toucher n'est jamais visée : c'est un filtre posé à côté du score. Or tuer un bulbe de "
		"soutien retire d'un coup les boucliers et boosts qu'il a lancés. Remplacer le filtre par une valeur que le score lit.",
	refs=[("heuristiques", "N", 1), ("heuristiques", "V", 10)],
	audit=[],
	fichiers=["src/Classes/Context/Targets.ts", "src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/BookSummonValue.ts", "tests/", "docs/strategies.md"],
	commits=["`feat(livre): la mort d'un bulbe ennemi a une valeur, il n'est plus exclu des cibles`"],
	hors=["Les points (b), (c) et (d) du second constat : enjeu nul ou combat à 5 ennemis inexistant."],
	fin=["Le garde-fou d'origine du filtre est relu avant de l'ôter : dire ce qu'il protégeait et montrer que le score le couvre.",
		"Hypothèse de modèle écrite dans `docs/strategies.md` : un bulbe ennemi se comporte comme la moyenne mesurée de mes bulbes.",
		"Touche `src/Classes/Context/Targets.ts` (couloir ENN)."])

_apres("305", id="306", slug="regles-du-tour-hors-score", couloir="EQP", prio="P1", moteur="sonnet", effort="high", taille="S",
	titre="Trois règles du tour à remettre à leur place : salutation, fuite du coffre, compteurs de passivité et de duel",
	par="Oui pour le développement : ne dépend que de 02 et peut passer avant 304 et 305, qui attendent des mesures. Même couloir : une seule intégration à la fois.",
	dep=["02"],
	mission="Trois défauts du déroulé du tour, chacun corrigé en quelques lignes : la salutation coûte 1 PT avant le plan du tour 1 ; la fuite "
		"du coffre déplace le poireau après l'observation et met le livre hors jeu pour le tour ; les compteurs de passivité et de duel "
		"comptent les bulbes ennemis non ciblés.",
	refs=[("heuristiques", "V", 4), ("heuristiques", "V", 3), ("heuristiques", "V", 5), ("heuristiques", "V", 6)],
	audit=[],
	fichiers=["src/Brain/BookTurn.ts", "src/Brain/TurnSpeech.ts", "src/Brain/ChestTrap.ts", "src/Brain/TurnObservation.ts", "src/Classes/Plannification/BookPlanner.ts (journal des retours nuls)",
		"tests/turn-speech.test.mjs", "tests/chest-trap.test.mjs", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(tour): la salutation se dit après le plan, avec les PT restants`", "`fix(coffre): retire la fuite du coffre, la carte de danger porte déjà son forfait`",
		"`fix(observation): passivité et duel comptés sur les cibles, pas sur les bulbes non ciblés`"],
	hors=["Retirer l'approche passive : fiche 307.", "Le tir de piège sur le coffre et l'arme d'ouverture : enjeu nul, laissés."],
	fin=["Avec le commit du coffre : `planBeam` journalise la cause de ses retours nuls aujourd'hui muets.",
		"Touche `src/Brain/TurnObservation.ts` (couloir ENN) et `BookPlanner.ts` (couloir FSC) : petites retouches, à intégrer quand ces couloirs n'ont rien en cours."])

_apres("306", id="307", slug="approche-passive-jugee-par-le-score", couloir="EQP", prio="P2", moteur="fable", effort="xhigh", taille="L",
	titre="L'approche passive n'écarte plus le livre : le score décide d'avancer",
	par="Non : même couloir que 306, et elle attend le couloir FSC.", dep=["306", "115", "106", "401"],
	mission="Après 3 tours passifs, une règle à seuil joue une marche à la place du livre, sans employer un PT, puis confie le tir au repli "
		"gelé (43 tours dans 11 combats ; 208 PT inemployés sur 20 marches). Retirer ce court-circuit et faire porter l'avance par le "
		"score. À ne faire qu'après l'éclaireur d'approche (fiche 115) : retirée trop tôt, la règle laisse un livre qui n'avance pas.",
	refs=[("heuristiques", "V", 2), ("heuristiques", "V", 9)],
	audit=[],
	fichiers=["src/Brain/BookTurn.ts", "src/Classes/Plannification/PassiveApproach.ts", "src/Classes/Plannification/BookObjective.ts", "src/Classes/Plannification/BookBeam.ts",
		"src/Classes/Plannification/BookStandoff.ts", "tests/", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`feat(livre): le progrès se mesure en distance de marche vers une case de tir`",
		"`fix(tour): l'approche passive ne remplace plus le livre`"],
	hors=["Le temps (1) du premier constat (dégâts nets du plan B) : fiche 401.", "Garder la règle « au cas où » derrière le livre : c'est la règle à seuil qu'on retire."],
	fin=["Préalables intégrés et mesurés : 115 (éclaireur), 106 (plan vide exécuté), 401.",
		"Rejouer sur le banc de la fiche 04 les combats 55039476 (cycle de 64 tours, nul) et 55085902 (aucun tir du livre en 22 tours) : le livre avance.",
		"L'hypothèse « chaque tour sans dégât infligé réduit le poids du danger exposé » est écrite dans `docs/strategies.md` avec sa justification (le danger est un majorant).",
		"Touche `BookObjective.ts`, `BookBeam.ts` et `PassiveApproach.ts` (couloir FSC) : ne pas intégrer pendant une fiche FSC en cours."])

_fiche("111")["dep"] = ["107"]
_fiche("111")["par"] = "Non : même couloir. Ne dépend que de 107 : peut passer avant 108, 109 et 110."


# ---------------------------------------------------------------- arbitrage après la relecture des fiches contre le code
# « Dépend de » ne garde que les vrais préalables ; l'ordre dans un couloir est donné par les numéros.
_DEPS = {
	"01": [], "02": [], "03": [], "04": [], "05": ["04", "02"], "06": [], "07": [],
	"101": ["02", "06"], "102": ["101"], "103": ["102"], "104": ["02", "06"], "105": ["02", "06"], "106": ["102", "04"],
	"107": ["02", "06"], "108": ["102"], "109": ["108", "301"], "110": ["02", "06"], "111": ["107"], "112": ["02", "06"],
	"113": ["102", "04"], "114": ["02", "06", "04"], "115": ["105", "107", "114"], "116": ["115", "01", "04"], "117": ["107", "04"],
	"118": ["115"], "119": ["103", "118"], "120": ["109", "119", "04"],
	"201": ["02", "06"], "202": ["02", "06"], "203": ["201"], "204": ["02", "06"], "205": ["02", "06"], "206": ["02", "06"], "207": ["05", "104"],
	"301": ["02", "06"], "302": ["301"], "303": ["301"], "304": ["303", "01", "101", "106"], "305": ["304", "302"], "306": ["02", "06"],
	"307": ["306", "115", "106", "401", "04"],
	"401": ["06"],
}
for _i, _d in _DEPS.items():
	_fiche(_i)["dep"] = _d

_MEME = "Non : même couloir, une fiche à la fois."
for _x in T:
	if _x["couloir"] in ("FSC", "ENN", "EQP") and _x["id"] not in ("101", "201", "301", "306"):
		_x["par"] = _MEME
_fiche("01")["par"] = "Sans objet : première fiche. Partie A (archive) tout de suite ; partie B (combats de référence) après le déploiement de 02 et 03."
_fiche("05")["par"] = "Non : s'intègre après 04 (mêmes fichiers sous `scripts/bench/`)."
_fiche("06")["par"] = "Oui pour le développement. À intégrer avant toute fiche de couloir : toutes modifient `docs/strategies.md`, déjà à 250 lignes sur 250."
_fiche("101")["par"] = "Oui : premier du couloir FSC. Attend 02 et 06."
_fiche("201")["par"] = "Oui : premier du couloir ENN, indépendant du couloir FSC. Attend 02 et 06."
_fiche("301")["par"] = "Oui : premier du couloir EQP, indépendant des couloirs FSC et ENN. Attend 02 et 06."
_fiche("306")["par"] = "Oui pour le développement : n'attend que 02 et 06, et peut passer avant 304 et 305. Même couloir : une seule intégration à la fois."
_fiche("401")["par"] = "Oui : couloir REP, indépendant de tous les autres. Attend 06."
_fiche("111")["par"] = "Non : même couloir. N'attend que 107 : peut passer avant 108, 109 et 110."

for _i in ("04", "06", "107", "109"):
	_fiche(_i)["taille"] = "L"
for _i in ("202", "206", "306"):
	_fiche(_i)["taille"] = "M"
_fiche("105")["moteur"] = "sonnet"
_fiche("105")["effort"] = "high"
_fiche("105")["prio"] = "P2"
_fiche("305")["effort"] = "high"
_fiche("304")["agents"] = "passe 1 : `stratege` (mesure et proposition), puis décision de l'éleveur ; passe 2 : `developpeur`, puis `testeur`"


# ---------------------------------------------------------------- demande de l'éleveur du 30/11 : coordination légère du chef (ébauche)
_apres("307", id="308", slug="coordination-legere-du-chef", couloir="EQP", prio="P2", moteur="fable", effort="xhigh", taille="M",
	titre="Coordination légère du chef : une intention d'équipe (attaquer, soigner, booster)",
	par=_MEME, dep=["301", "302", "109"], etat="ébauche", refs=[], audit=[], fichiers=[], commits=[], mission="")


# ---------------------------------------------------------------- avancement
_fiche("01")["etat"] = "partie A faite"
_fiche("02")["etat"] = "fait"
_fiche("06")["etat"] = "fait"
for _i in ("03", "04", "07"):
	_fiche(_i)["etat"] = "fait"
for _i in ("101", "102", "103", "201", "306", "401"):
	_fiche(_i)["etat"] = "fait"
_fiche("301")["etat"] = "développée, non intégrée"
_fiche("05")["etat"] = "fait"
for _i in ("104", "105", "202"):
	_fiche(_i)["etat"] = "fait"
for _i in ("106", "107"):
	_fiche(_i)["etat"] = "à relancer"


# ---------------------------------------------------------------- fiche ajoutée à la demande de l'éleveur (30/11)
_apres("07", id="08", slug="retrait-de-debugpause", couloir="PREP", prio="P2", moteur="sonnet", effort="medium", taille="S",
	titre="Retirer `debugPause`, qui n'a plus d'appelant", par="Oui : ne touche que `src/Toolbox/` et ses tests.", dep=["05"],
	etat="en cours", refs=[], audit=[], fichiers=[], commits=[], mission="")


# ---------------------------------------------------------------- décision de l'éleveur du 30/11 : équipement générique
# « L'équipement d'un poireau évolue rapidement d'une partie à l'autre, le code doit refléter cela et il ne faut pas faire un
# refactoring à chaque changement d'équipement. » Les défauts « latents avec l'équipement actuel » ne sont plus différés.
_apres("120", id="121", slug="exactitude-generique-des-items", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="L",
	titre="Exactitude pour tout item du jeu : poison, critique, plancher, vol de vie, mes boucliers coup par coup, grands livres",
	par="Non : même couloir, une fiche à la fois.", dep=["112"],
	mission="L'éleveur change souvent l'équipement de ses poireaux et ne veut pas de refactoring à chaque changement. Plusieurs "
		"écarts avec le moteur ont été laissés de côté parce que l'équipement du moment ne les exerçait pas. Les corriger tous, pour que "
		"le livre et la carte de danger soient exacts quel que soit l'item équipé : poison pur, critique, plancher, vol de vie, mes "
		"boucliers retirés coup par coup, et les livres de plus de 13 items.",
	refs=[("boucliers-degats", "V", 3), ("boucliers-degats", "V", 2), ("boucliers-degats", "V", 1), ("tours-simules", "V", 9), ("accesseurs-ops", "V", 3)],
	audit=[],
	fichiers=["src/Classes/Plannification/CombatBook.ts", "src/Classes/Plannification/BookBeam.ts", "src/Classes/Plannification/BookCatalog.ts",
		"src/Classes/Context/ShotPlan.ts", "src/Classes/Context/ThreatMap.ts", "src/Classes/Plannification/BookPlanner.ts", "tests/", "docs/strategies.md", "docs/observation-et-faisceau.md"],
	commits=["`fix(livre): le poison pur ne compte plus comme des dégâts immédiats`",
		"`fix(livre): critique avant bouclier, plancher exact et vol de vie`",
		"`feat(livre): mes boucliers retirés coup par coup contre le danger`",
		"`fix(livre): signatures et masques exacts au-delà de 13 items`",
		"`perf(danger): la carte du boost de PM reprend les cases connues`"],
	hors=["Toute règle à seuil : chaque correction rend le modèle exact, le score décide."],
	fin=["Décision de l'éleveur (30 novembre 2026) : aucune de ces corrections n'est reportée au motif que l'équipement actuel ne l'exerce pas.",
		"Fiche générée sans relecture contre le code : relire chaque emplacement cité avant de modifier (les numéros valent pour `791ed05`).",
		"Pour le constat sur mes boucliers, faire les étapes 2 et 3 (crédit coup par coup) ; l'étape 1 est faite par la fiche 112.",
		"Pour la seconde carte du boost de PM, la reprise des cases connues est faite sans condition sur l'équipement (la variante « seulement si une puce de PM revient » est écartée)."])
_fiche("112")["etat"] = "à faire (entière)"


# ---------------------------------------------------------------- fiche ouverte à la demande de l'éleveur (30/11, question 4)
_apres("121", id="122", slug="victoire-avec-bulbes-ennemis", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
	titre="La victoire est reconnue quand le dernier poireau ennemi meurt, même si ses bulbes vivent",
	par="Non : même couloir. À faire après la 109, avant la 110.", dep=["102"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
for _i in ("108", "109", "203", "303"):
	_fiche(_i)["etat"] = "fait"
_fiche("302")["etat"] = "1er commit fait (cible gardée jusqu'à 308)"


# ---------------------------------------------------------------- fiche ouverte après l'analyse des combats de J1 (30/11)
_apres("122", id="123", slug="boost-credite-au-dela-de-l-horizon", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="M",
	titre="Un boost est crédité sur tous les tours qu'il couvre, même au-delà de l'horizon du faisceau",
	par="Non : même couloir, une fiche à la fois.", dep=["105", "111"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("113")["prio"] = "P1"
_fiche("113")["titre"] = "Contre un soigneur, le score compte la baisse nette des PV, pas les dégâts bruts"


# ---------------------------------------------------------------- décision de l'éleveur (30/11, question 8) : budgets des documents
_apres("08", id="09", slug="condenser-observation-et-faisceau", couloir="PREP", prio="P1", moteur="sonnet", effort="high", taille="S",
	titre="Condenser `docs/observation-et-faisceau.md` pour redonner de la marge à son budget",
	par="Non : à lancer quand aucune autre fiche en cours ne modifie ce document.", dep=["06"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")


# ---------------------------------------------------------------- fiche ouverte à la demande de l'éleveur (30/11, question 11)
_apres("123", id="124", slug="valeur-complete-de-l-invocation", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="M",
	titre="Valeur complète de l'invocation : protéine prévue, leurre et réinvocation",
	par="Non : même couloir, une fiche à la fois.", dep=["109", "123"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
for _i in ("122", "204"):
	_fiche(_i)["etat"] = "fait"
_fiche("113")["etat"] = "lecture (a) faite ; baisse nette en attente"


# ---------------------------------------------------------------- fiches ouvertes après la fiche 204 (30/11), par la règle « équipement générique »
_apres("124", id="125", slug="exactitude-de-mes-propres-tirs", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="M",
	titre="Exactitude de mes propres tirs : effets sur le lanceur, cibles des effets, vulnérabilité que je pose",
	par="Non : même couloir, une fiche à la fois.", dep=["121"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("207", id="208", slug="degats-ennemis-sur-pv-et-par-cibles", couloir="ENN", prio="P2", moteur="opus", effort="high", taille="S",
	titre="Carte de danger : dégâts selon les PV (LIFE_DAMAGE) et multipliés par le nombre de cibles",
	par="Non : même couloir, une fiche à la fois.", dep=["204"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("09")["etat"] = "fait"


# ---------------------------------------------------------------- fiche ouverte à la demande de l'éleveur (30/11, question 12)
_apres("208", id="209", slug="cout-du-soin-ennemi", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le soin simulé d'un ennemi lui coûte des PT, donc des tirs",
	par="Non : même couloir, une fiche à la fois. Passe avant 207 et 208.", dep=["204", "113"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
for _i in ("106", "107", "08", "301"):
	_fiche(_i)["etat"] = "fait"
for _i in ("110", "111", "112", "205", "206"):
	_fiche(_i)["etat"] = "fait"


# ---------------------------------------------------------------- après l'analyse des combats de J2 (30/11)
for _i in ("115", "116", "307"):
	_fiche(_i)["prio"] = "P1"
_fiche("116")["dep"] = ["04", "01"]
_apres("209", id="210", slug="corps-bloquants-et-pm-ennemis", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Carte de danger : un corps que l'ennemi peut tuer ne protège pas, et ses puces de PM comptent",
	par="Non : même couloir, une fiche à la fois.", dep=["205"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("209")["etat"] = "fait"
_fiche("121")["etat"] = "6 commits sur 7 faits"
_apres("210", id="211", slug="soin-ennemi-borne-par-ses-pt", couloir="ENN", prio="P2", moteur="opus", effort="high", taille="S",
	titre="Le soin attendu d'un ennemi est borné par ses PT",
	par="Non : même couloir, une fiche à la fois.", dep=["209"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")


# ---------------------------------------------------------------- vague du 30/11 après J2 (115, 307, 116, 210, 211)
for _i in ("115", "307", "210", "211"):
	_fiche(_i)["etat"] = "fait"
_fiche("116")["etat"] = "première passe faite ; calage par type à faire"


# ---------------------------------------------------------------- vague du 30/11 après J3 (114, 123, 124, 208, 207)
for _i in ("114", "123", "124", "208", "207"):
	_fiche(_i)["etat"] = "fait"
_fiche("304")["etat"] = "passe 1 faite ; voie A décidée par l'éleveur, passe 2 en cours"
_apres("125", id="126", slug="marche-vers-la-portee-de-soin", couloir="FSC", prio="P1", moteur="fable", effort="high", taille="M",
	titre="La marche d'un poireau qui soigne vise aussi la portée de ses soins",
	par="Non : même couloir, une fiche à la fois.", dep=["307"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("211", id="212", slug="corps-qui-joue-avant-le-tireur", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Carte de danger : un corps qui joue avant le tireur ne lui bouche plus la vue",
	par="Non : même couloir, une fiche à la fois.", dep=["210"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("113")["etat"] = "lecture (a) faite ; baisse nette abandonnée (décision de l'éleveur, 30/11)"
_apres("212", id="213", slug="camp-des-entites-et-battle-royale", couloir="ENN", prio="P2", moteur="opus", effort="high", taille="M",
	titre="Le camp de chaque entité lu par le jeu, battle royale comprise",
	par="Non : même couloir, une fiche à la fois.", dep=["208", "212"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- J4 déployé (304 voie A, 125), puis 118
for _i in ("304", "125", "118"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- J5 (118, 212, 213, 126)
for _i in ("212", "213", "126"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- failles de J4 (question 13 : ouvertes avant les combats de J5)
_apres("213", id="214", slug="deplacement-ennemi-selon-ses-approches", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="L'ennemi simulé avance selon ses approches observées, pas selon son seul dernier tour",
	par="Non : même couloir, une fiche à la fois.", dep=["114", "123"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("126", id="127", slug="marche-hors-de-la-zone-des-coffres", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
	titre="La marche vers la zone de tir contourne la zone d'un coffre vivant",
	par="Non : même couloir, une fiche à la fois.", dep=["307", "126"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("308", id="309", slug="bulbes-sans-contact-et-journal", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Un bulbe ne vaut ses dégâts qu'au contact ; un journal de bulbe plus court",
	par="Non : même couloir, une fiche à la fois.", dep=["124", "304"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- J5.1 (failles de J4 : 214, 127, 309 ; nettoyage 305)
for _i in ("214", "127", "309", "305"):
	_fiche(_i)["etat"] = "fait"
_fiche("309")["etat"] = "fait (commit 2, budget d'un tour de bulbe : cause non trouvée)"
# ---------------------------------------------------------------- question 15 (objectif des bulbes, réponse b) : 308 réécrite, 215, 128
_f308 = _fiche("308")
_f308.update(titre="Le chef donne à chaque bulbe un objectif, choisi par le score, sans plan", prio="P1", taille="L",
	dep=["304", "305", "309", "126"], etat="à faire")
_apres("214", id="215", slug="coups-de-zone-sur-mes-allies-voisins", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Un coup de zone ennemi qui me vise touche aussi mes alliés voisins : la carte le compte",
	par="Non : même couloir, une fiche à la fois.", dep=["208", "212", "213"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("127", id="128", slug="mes-coups-de-zone-sur-mes-allies", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Mes coups de zone comptent les dégâts qu'ils font à mes alliés",
	par="Non : même couloir, une fiche à la fois.", dep=["125", "213"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- question 16 (profil décide, ordres combinés), demande des niveaux nommés
_fiche("308")["dep"] = ["304", "305", "309", "126", "310", "129"]
_apres("309", id="310", slug="niveaux-nommes-du-profil", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Les poids du profil s'écrivent par des niveaux nommés, lisibles par l'éleveur",
	par="Non : même couloir, une fiche à la fois.", dep=["305"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("128", id="129", slug="tours-mortels-selon-le-profil", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le risque de mourir est un coût du score, pesé par la survie du profil, et non un tri avant le score",
	par="Non : même couloir, une fiche à la fois.", dep=["128", "310"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("129", id="130", slug="poireautecteur-boosts-zone-et-soin-de-soi", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Poireautecteur : ses boosts valent ses dégâts prévus, sa zone de soutien ne garde que l'aide possible, son soin de soi est juste",
	par="Non : même couloir, une fiche à la fois.", dep=["126", "129"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
for _i in ("215", "128"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- J5.2 déployé (215, 128, 310, 129, 130) ; 308 faite (J6)
for _i in ("310", "129", "130", "308"):
	_fiche(_i)["etat"] = "fait"
_fiche("302")["etat"] = "fait (commit 2 et retrait des options focus et allyAid, J6)"
_fiche("116")["etat"] = "fait (passe 2 : perte attendue apprise par ennemi ; garde du tour joué à part)"
# ---------------------------------------------------------------- question 17 : corrections avant le déploiement de J6
_apres("310", id="311", slug="proteine-du-bulbe-et-pt-epargnes", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="S",
	titre="La protéine d'un bulbe vaut les PT qu'elle épargne au chef qui comptait lancer la sienne",
	par="Non : même couloir, une fiche à la fois.", dep=["308"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("311", id="312", slug="objectif-de-poireautecteur", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Poireautecteur reçoit lui aussi un objectif : soigner ou tirer, ses tirs nets des boucliers",
	par="Non : même couloir, une fiche à la fois.", dep=["308", "311", "302"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("130", id="131", slug="tir-perdu-avec-la-perte-apprise", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Avec la perte attendue apprise, une chaîne qui tire ne perd plus devant une fuite sans tir",
	par="Non : même couloir, une fiche à la fois.", dep=["116"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("131", id="132", slug="cout-de-mort-d-un-bulbe", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Un bulbe ne meurt plus pour rien : sa mort coûte ce qu'il vaut encore",
	par="Non : même couloir, une fiche à la fois.", dep=["129", "131"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- J6 déployé (308, 302, 116, 311, 312, 131, 132)
for _i in ("311", "312", "131", "132"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- question 18 (après l'analyse de J6)
_apres("312", id="313", slug="panne-too-much-ops", couloir="EQP", prio="P1", moteur="opus", effort="max", taille="M",
	titre="Un dépassement d'opérations n'arrête plus l'IA jusqu'à la fin du combat",
	par="Non : même couloir, une fiche à la fois.", dep=["304", "309", "132"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("132", id="133", slug="valeur-du-second-bulbe", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="S",
	titre="Un deuxième bulbe vaut aussi son soin selon le besoin restant, et son caillou après le bouclier de la cible",
	par="Non : même couloir, une fiche à la fois.", dep=["124", "309", "132"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- J6.1 déployé (313, 133)
for _i in ("313", "133"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- J7 : découpage des gros fichiers (décision de l'éleveur, pas de .js)
_apres("133", id="134", slug="decoupage-des-gros-fichiers-du-livre", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="L",
	titre="Découper les gros fichiers du livre (BookBeam, BookPlanner, CombatBook) en modules de 50 Ko au plus",
	par="Non : même couloir, une fiche à la fois.", dep=["133"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("215", id="216", slug="decoupage-des-gros-fichiers-de-la-carte", couloir="ENN", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Découper les gros fichiers de la carte et de la mémoire ennemie (ThreatMap, EnemyMemory) en modules de 50 Ko au plus",
	par="Non : même couloir, une fiche à la fois.", dep=["215"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("117")["prio"] = "P2"
for _i in ("134", "216"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- J7 (question 21)
_apres("134", id="135", slug="garde-de-budget-du-livre", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="La garde de budget du livre contrôle chaque étape et réserve la fin du tour",
	par="Non : même couloir, une fiche à la fois.", dep=["134"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("313", id="136", slug="soin-de-l-allie-dans-le-faisceau", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le faisceau simule le soin d'un poireau allié soigneur : rester à sa portée vaut quelque chose",
	par="Oui pour le développement : couloir EQP, fichiers du faisceau.", dep=["312", "132"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("216", id="217", slug="recul-de-l-ennemi-a-mon-approche", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="L'ennemi simulé peut garder sa distance quand j'approche : deux mondes pesés par ce qu'il a fait",
	par="Non : même couloir, une fiche à la fois.", dep=["214", "216"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("135", id="137", slug="progres-pese-par-zone", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le progrès en marche est pesé par zone : chaque pas compte vers ce que chaque zone rapporte",
	par="Non : même couloir, une fiche à la fois.", dep=["126", "312", "135"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- J7 intégré (135, 136, 137, 217), déploiement à demander
for _i in ("135", "136", "137", "217"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- J8 (question 23) : failles F1 à F3 de l'analyse de J7, en tête
_apres("137", id="138", slug="progres-sur-une-etape-qui-tire", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Le progrès compte aussi sur une étape qui tire : à score égal, Kassbi ne recule plus après ses tirs sans raison",
	par="Non : même couloir, une fiche à la fois.", dep=["137"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("138", id="139", slug="cout-du-niveau-1-par-cible", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le coût du niveau 1 quand des invocations presque mortes deviennent des cibles : mesurer par cible, puis réduire sans changer le choix",
	par="Oui pour le développement : fichiers distincts de la 138.", dep=["135", "137"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("313", id="314", slug="zone-soin-recu", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Kassbi blessé marche aussi vers la portée de son soigneur : une zone « soin reçu » dans sa marche",
	par="Non : part de la branche de la 138.", dep=["136", "137", "138"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- J8 intégré (138, 139, 314)
for _i in ("138", "139", "314"):
	_fiche(_i)["etat"] = "fait"
# ---------------------------------------------------------------- J8 (question 24) : une zone de tir par ennemi visé
_apres("139", id="140", slug="zone-de-tir-par-ennemi", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Une zone de tir par ennemi visé, pesée par le meilleur tir sur lui : reculer loin de la vraie cible coûte des pas",
	par="Non : même couloir, une fiche à la fois.", dep=["137", "138", "139", "314"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("140")["etat"] = "fait"
# ---------------------------------------------------------------- Audit des effets (question 25) : fiches 141 à 145
_apres("140", id="141", slug="lancer-legal-et-cibles-exactes", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Lancer légal et cibles exactes : un seul prédicat dit où un item se lance et quels effets atteignent quelle entité",
	par="Non : même couloir, une fiche à la fois.", dep=["140"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("141", id="142", slug="soins-vie-et-protections-selon-le-moteur", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Soins, vie et protections selon les formules du moteur : un seul lecteur, pour moi, mes bulbes, mes alliés et l'ennemi",
	par="Non : part de la branche de la 141.", dep=["141"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("142", id="143", slug="effets-de-caracteristique-sur-la-duree", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="L",
	titre="Effets de caractéristique sur la durée : entraves, libération, antidote et boucliers d'arme, lancés et lus",
	par="Non : part de la branche de la 142.", dep=["141", "142"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("143", id="144", slug="deplacements-par-effet", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="M",
	titre="Déplacements par effet : saut et attraction, lancés par moi et attendus de l'ennemi",
	par="Non : part de la branche de la 143.", dep=["141"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("144", id="145", slug="zone-multi-cibles-et-effets-rares", couloir="FSC", prio="P3", moteur="opus", effort="high", taille="M",
	titre="Un lancer de zone vaut la somme sur toutes les entités de sa zone ; effets rares lus (NOVA_DAMAGE, KILL, invincible, passifs)",
	par="Non : part de la branche de la 144.", dep=["141", "142"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 26 : boucliers et vie max sur un allié ou un bulbe
_apres("313", id="146", slug="boucliers-et-vie-sur-un-allie", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Boucliers et vie max sur un allié ou un bulbe : des options notées par le score, la perte qu'elles évitent",
	par="Non : part de l'état où 141 à 145 sont intégrées.", dep=["141", "142", "145"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- 141 à 143 intégrées (144, 145 en cours)
for _i in ("141", "142"):
	_fiche(_i)["etat"] = "fait"
_fiche("143")["etat"] = "fait sauf les puces sans dégâts lancées par moi (nouveau type de candidat : question de l'agent)"
_fiche("144")["etat"] = "fait sauf mon grappin (attraction lancée par moi : question de l'agent)"
# ---------------------------------------------------------------- 145 et 146 intégrées : J9 complet
_fiche("145")["etat"] = "fait sauf KILL, NOVA_DAMAGE et soin critique de l'ennemi (question de l'agent)"
_fiche("146")["etat"] = "fait"
# ---------------------------------------------------------------- Question 28 : garde de temps par tour (F2 de J9)
_apres("146", id="147", slug="garde-de-temps-par-tour", couloir="FSC", prio="P0", moteur="opus", effort="xhigh", taille="M",
	titre="Garde de temps par tour : rester loin des 5 s du moteur, quel que soit le plafond d'opérations",
	par="Non : part de l'état déployé.", dep=["135", "146"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("147")["etat"] = "fait (déployée, leek-20261203-1634)"
# ---------------------------------------------------------------- Question 30 : soin ennemi qui aurait eu lieu (F1 de J9.2)
_apres("147", id="148", slug="soin-ennemi-qui-aurait-eu-lieu", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Le soin ennemi qui aurait eu lieu de toute façon ne retire rien à mes tirs : contre un soigneur blessé, tirer vaut plus qu'attendre",
	par="Non : part de l'état déployé J9.2.", dep=["113", "116", "142", "147"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 32 : soigneur ennemi juste (remplace la 148)
_fiche("148")["etat"] = "remplacée par la 149 (voies a et b arrêtées au banc)"
_apres("217", id="149", slug="soigneur-ennemi-juste", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Soigneur ennemi juste : son soin appris, sa recharge et sa vitalité lues, son danger réduit une seule fois",
	par="Non : remplace la 148.", dep=["113", "116", "142", "147"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("149")["etat"] = "étapes 2, 3, 5 faites et déployées ; étape 4 (danger réduit une fois) non gardée : perd la mise à mort de la 131"
# ---------------------------------------------------------------- Question 34 : létalité apprise, puis étape 4 de la 149
_apres("149", id="150", slug="letalite-apprise", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Létalité apprise : le coût de mort d'un tour vaut la probabilité mesurée d'y mourir, puis le danger d'un soigneur n'est réduit qu'une fois",
	par="Non : part de l'état déployé.", dep=["129", "131", "132", "149"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 35 : analyse de tout ce qui est ouvert (3 décembre)
_fiche("01")["etat"] = "fait (partie B couverte par les jalons J1 à J9.3 : 1 207 combats archivés)"
_fiche("113")["etat"] = "fait (lecture a) ; baisse nette abandonnée (30/11) ; la suite est passée par 149 et 150"
_fiche("117")["etat"] = "caduque : sous la garde de temps (147), plus de parents coûteraient de la profondeur ; largeur par poireau à reprendre"
_fiche("143")["etat"] = "fait ; puces sans dégâts lancées par moi reprises par la 152"
_fiche("144")["etat"] = "fait ; mon grappin repris par la 152"
_fiche("145")["etat"] = "fait ; effets rares de l'ennemi repris par la 152"
_fiche("149")["etat"] = "fait (étapes 2, 3, 5 déployées) ; étape 4 reprise par la 150"
_apres("150", id="154", slug="groupe-sans-candidat", couloir="FSC", prio="P0", moteur="opus", effort="high", taille="S",
	titre="Un groupe sans candidat ne fait plus planter la recherche du livre",
	par="Oui : en parallèle de la 150, plus petit changement possible.", dep=["139", "147"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("314", id="315", slug="cout-de-la-preparation-du-duo", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Préparation du livre moins coûteuse quand les corps alliés se multiplient, à résultat identique",
	par="Oui : en parallèle de la 150 et de la 154.", dep=["128", "136", "140", "147", "308"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("150")["etat"] = "fait (intégrée, non déployée : banc présenté à l'éleveur)"
_fiche("150")["etat"] = "fait (déployée : version 1, leek-20261203-2311)"
_fiche("154")["etat"] = "fait (déployée : version 1, leek-20261203-2311)"
_fiche("315")["etat"] = "fait (intégrée, non déployée ; 0 tour changé à budget égal sur la version 1)"
# ---------------------------------------------------------------- Question 35, suite : 151 (sorties), après la version 1
_apres("154", id="151", slug="les-sorties-comptent", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Les sorties comptent : la case finale du dernier tour simulé vaut aussi la perte attendue de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef",
	par="Non : part de la version 1 avec la 315.", dep=["116", "150", "154", "308"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 37 : « prends les bonnes décisions et déploie » : 152, 153
_apres("151", id="152", slug="puces-sans-degats-candidates", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Puces sans dégâts candidates : la libération (puis l'entrave pure et l'antidote) notée par ce qu'elle change aux tirs et au danger",
	par="Oui : en parallèle de la 151.", dep=["118", "143", "150"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("315", id="153", slug="aides-apprises", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Aides apprises : le crédit d'un casque ou d'un boost donné à un allié est multiplié par la part mesurée qui sert vraiment",
	par="Oui : en parallèle de la 151 et de la 152.", dep=["116", "146", "308", "312"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 37, suite : bancs de 151, 152, 153 ; version 2
_fiche("151")["etat"] = "en cours : terme du dernier niveau fait (17fdbdd), non intégré (tours cibles inchangés, +3,6 %) ; suite : 155"
_fiche("153")["etat"] = "fait (intégrée pour la version 2 : 28/288 et 50/1 011 tours changés, coût +630 opérations par tour)"
_fiche("152")["etat"] = "fait (e9e9398) ; déplacement du faisceau par la libération en correction avant intégration"
_apres("151", id="155", slug="repli-qui-regarde-sa-sortie", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Le repli regarde sa sortie : la case de repli de chaque groupe d'actions vaut aussi la perte de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef",
	par="Non : reprend la branche de la 151 sur la version 2.", dep=["151", "152", "153"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("152")["etat"] = "fait (déployée : version 2, leek-20261204-0057 ; correction de diversité 5c6001f)"
_fiche("153")["etat"] = "fait (déployée : version 2, leek-20261204-0057)"
_fiche("315")["etat"] = "fait (déployée : version 2, leek-20261204-0057 ; aucun changement de comportement)"
# ---------------------------------------------------------------- Question 38 : analyse de la version 2 : 155, 156, 157
_apres("155", id="156", slug="fin-du-combat-au-tour-64", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Fin du combat au tour 64 : le faisceau s'arrête au dernier tour et note la feuille sur l'issue (victoire, nul, mort)",
	par="Oui : en parallèle de la 155 et de la 157.", dep=["150", "152", "153"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("156", id="157", slug="trop-d-ennemis", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Trop d'ennemis : le livre garde les ennemis les plus dangereux comme cibles au lieu de rendre la main, et un bulbe n'est suspect que si son item explique la perte",
	par="Oui : en parallèle de la 155 et de la 156.", dep=["147", "152", "153"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 39 : version 3 (156, 157) ; 155 mise de côté
_fiche("156")["etat"] = "fait (déployée : version 3, leek-20261204-1053)"
_fiche("157")["etat"] = "fait (déployée : version 3, leek-20261204-1053)"
_fiche("155")["etat"] = "en cours, mise de côté : sa mesure contredit la fiche (patch 155-repli-sortie.patch) ; piste : 2e candidat de repli"
# ---------------------------------------------------------------- Question 40 : « oui pour les deux » : 158, 316, 317
_fiche("155")["etat"] = "en cours, reprise par la 158 (repli) et la 317 (bulbe) ; patch 155-repli-sortie.patch"
_apres("157", id="158", slug="repli-a-deux-candidats", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Repli à deux candidats : au tour joué, chaque groupe d'actions garde sa case de repli et gagne la case de meilleure sortie ; le score choisit",
	par="Oui : en parallèle de la 316 et de la 317.", dep=["152", "155", "156", "157"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("315", id="316", slug="casques-des-bulbes", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Casques des bulbes : la part servie d'une protection vaut pour toute entité protégée, bulbe compris, et non plus pour un poireau seulement",
	par="Oui : en parallèle de la 158.", dep=["146", "153", "156", "157"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("316", id="317", slug="le-bulbe-paie-la-sortie-qu-il-ferme", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le bulbe paie la sortie qu'il ferme : à son tour réel, une case finale qui retire une sortie à son chef coûte la perte attendue que le chef y gagne",
	par="Non : part de la branche de la 316.", dep=["155", "316"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 42 : carte coupée (F1 de la version 3) ; vol de vie de l'ennemi
_apres("158", id="159", slug="carte-coupee-le-livre-joue", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Carte de danger coupée : le livre joue quand même, une case non lue prend le danger le plus fort lu à la limite de la carte",
	par="Non : part de la version intégrée après la 158.", dep=["147", "154", "156", "158"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("217", id="218", slug="vol-de-vie-de-l-ennemi", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Vol de vie de l'ennemi : à la phase adverse simulée, l'ennemi qui me touche regagne ses dégâts × sagesse / 1000 et le soin de ses passifs",
	par="Oui : en parallèle de la 158, de la 316 et de la 317.", dep=["121", "145", "149", "156", "157"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Retour de la 158 et de la 316 (4 décembre)
_fiche("158")["etat"] = "fait (intégrée, 139592e : version 2 22/440 et J9.2 10/594 tours changés, replis en coin 1 -> 0, +3 %, profondeur 3 -4,6 points)"
_fiche("155")["etat"] = "close : repli repris par la 158 (intégrée), bulbe par la 317 ; patch 155-repli-sortie.patch"
_fiche("316")["etat"] = "abandonnée : la mesure contredit la fiche (casques sur soi venus de la 150, 3 morts évitées pour 1,55 prévues) ; suite : recharge"
_fiche("317")["etat"] = "à faire (part de l'état intégré : la 316 n'a changé aucun code)"
_fiche("159")["etat"] = "en cours (lancée sur 139592e)"
_fiche("218")["etat"] = "en cours (lancée sur 735ec87)"
# ---------------------------------------------------------------- Question 43 : bulbes de soutien ennemis (F2 de la version 3)
_fiche("120")["etat"] = "remplacée par la 160"
_apres("159", id="160", slug="bulbes-de-soutien-ennemis", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Bulbes de soutien ennemis : un bulbe qui a lancé un effet sur un ennemi de l'état devient une cible, et sa mort retire ce qu'il a lancé",
	par="Non : part de la version 4 intégrée.", dep=["118", "149", "152", "157", "158", "159", "218"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Retour de la 218 (4 décembre)
_fiche("218")["etat"] = "fait (intégrée, bba642a : version 3 8/286, version 2 17/444, J9.2 7/594 tours changés ; +0,14 % ; a priori du soin 0,55)"
_fiche("317")["etat"] = "en cours (lancée sur bba642a)"
_fiche("159")["etat"] = "fait (intégrée, fa8e3c7 : 21 refus de J9 à v3 rejoués, 0 plan B, danger final 9 370 -> 3 985 ; carte complète 0 tour changé)"
_fiche("317")["etat"] = "fait (intégrée, 2e088d5 : cases de bulbe qui ferment la sortie du chef 78 -> 10 sur J9 à v2, 27 -> 7 sur v3 ; +17 600 ops par tour de bulbe)"
_fiche("160")["etat"] = "en cours (lancée sur 2e088d5, version 4 intégrée)"
_apres("317", id="318", slug="recharge-d-une-aide", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="M",
	titre="Recharge d'une aide : les aides d'allié comptent aussi aux tours simulés, et une puce lancée au tour joué paie l'aide que sa recharge empêche",
	par="Non : part de l'état intégré après la 161.", dep=["146", "150", "153", "317", "160", "161"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Demande de l'éleveur (4 décembre) : plus de niveaux de profil pour HQ
_fiche("160")["etat"] = "en cours (lancée sur 11e0c58 ; version 4 déployée, 4953b91)"
_apres("318", id="319", slug="plus-de-niveaux-de-profil", couloir="EQP", prio="P2", moteur="opus", effort="high", taille="S",
	titre="Plus de niveaux nommés pour chaque poids du profil, lisibles par HQ, sans changer aucun profil",
	par="Oui : un seul fichier de code (WeightLevels.ts), qu'aucune fiche en cours ne touche.", dep=["310"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Décision de l'éleveur (4 décembre) : rester en TypeScript, optimiser le temps réel
_apres("160", id="161", slug="temps-reel-du-tour", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Temps réel du tour : moins de travail non compté dans les boucles chaudes, pour pouvoir relever la garde de temps",
	par="Non : part de l'état intégré après la 160.", dep=["147", "160"], etat="à faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Retour de la 319 (4 décembre)
_fiche("319")["etat"] = "fait (intégrée, 8be88f5 : 5 à 7 niveaux par poids, lus par HQ ; aucun profil changé ; reste : commentaire de SURVIVAL, risque 0,24 remplacé par BULB_DEATH (150))"
# ---------------------------------------------------------------- Retour de la 160 (4 décembre)
_fiche("160")["etat"] = "fait (intégrée, 77462ca : v3 16/286, v2 16/444, d4edf84 44/594 tours changés ; 0 tir sur un bulbe sans effet ; tours à bulbe de soutien +23,6 %)"
_fiche("161")["etat"] = "en cours (lancée sur l'état intégré après la 160)"
# ---------------------------------------------------------------- Retour de la 161 (4 décembre)
_fiche("161")["etat"] = "fait (intégrée, 9d48101 : opérations -2,1 % au poireau, -9 % aux bulbes, 0 tour changé ; temps Node inchangé, garde laissée à 4 M ; c2, vie max lue une fois, abandonné)"
_fiche("318")["etat"] = "à faire (part de 9d48101)"
# ---------------------------------------------------------------- Retour de la 318 (4 décembre)
_fiche("318")["etat"] = "fait (intégrée, 38834d2 : bulbes v3 76/882 tours changés, casques sur soi 10,1 -> 6,8 % ; poireaux v3 0/286 ; bulbes +12,7 % d'opérations ; reste : guardCredit lit le danger du tour de lancer pour ses deux phases)"
# ---------------------------------------------------------------- Analyse de la version 9 (4 décembre) ; question 44 : « lance les trois »
_apres("161", id="162", slug="fuite-sans-tir-jugee-par-le-score", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Fuite sans tir : elle ne paie le tempo perdu que si tirer valait mieux que rester sans tirer",
	par="Oui : part de la version 9 ; seule fiche qui touche penalizeFleeNoShot.", dep=["139", "158", "160", "318"], etat="en cours (lancée sur la version 9)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("162", id="163", slug="cout-du-repli-a-deux-candidats", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Coût du repli à deux candidats : la lecture des sorties de la 158 ne mange plus les niveaux 2 et 3",
	par="Oui : part de la version 9 ; seule fiche qui touche BeamRetreatExit.", dep=["107", "158", "161"], etat="en cours (lancée sur la version 9)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("319", id="320", slug="casque-reporte-de-tour-en-tour", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Casque reporté de tour en tour : chaque phase couverte par une protection est notée au danger de son propre tour",
	par="Oui : part de la version 9 ; seule fiche qui touche AllyGuard.", dep=["146", "150", "153", "317", "318"], etat="en cours (lancée sur la version 9)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Retour de 162, 163 et 320 (4 décembre)
_fiche("162")["etat"] = "fait (intégrée, 49790e4 : voie (a) ; banc v9 2/37 tours changés, les deux visés (danger 151 et 104 -> 0), v3 1/326, v2 1/444)"
_fiche("163")["etat"] = "fait (intégrée, 92f1372 : 0 tour changé à horizon égal ; repli du niveau 1 -24 %, 3e tour simulé 62 -> 68 % pour Kassbi seul, modélisé ; pas de garde)"
_fiche("320")["etat"] = "fait (intégrée, 8532514 : séries de tours vides avant une protection 8 -> 4 ; reste : phases couvertes sans escompte, protections posées tôt à 1re phase 0, 17 des 21 tours fidèles changés)"
# ---------------------------------------------------------------- Question 45 : « 162+163, puis 321 » (version 11 = 162 + 163 ; 320 attend la 321)
_apres("320", id="321", slug="phases-d-une-aide-escomptees-au-poids-de-leur-tour", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Phases d'une aide d'allié escomptées au poids de leur tour : poser maintenant ou plus tard pèse pareil pour un même tour couvert",
	par="Non : part de la branche qui porte la 320 ; touche AllyGuard et BeamGuard.", dep=["146", "141", "318", "320"], etat="fait",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Question 46 : lecture des combats depuis HQ, copie temporaire (relais de HQ, 4 décembre)
_apres("09", id="10", slug="combats-lus-depuis-hq", couloir="PREP", prio="P1", moteur="opus", effort="high", taille="M",
	titre="Combats lus depuis HQ : copie temporaire non suivie, chemin réglable pour le banc et le résumé, combats des tests en fixtures",
	par="Oui : ne touche pas src/ ; en même temps que la 321.", dep=["04", "05"], etat="en cours (lancée sur 1fd73a7, avec la 321)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("10")["etat"] = "fait (intégrée, c897804 + 22822e0 pagination : HqCopy.py, KASSBI_FIGHTS, 30 combats en fixtures ; banc identique archive/copie sur les 23 combats v9 ; l'archive Git reste le défaut)"
# ---------------------------------------------------------------- Question 47 : coupures en équipe (combats de la version 11), « oui, en parallèle »
_apres("218", id="219", slug="cout-de-la-carte-de-danger-en-equipe", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Coût de la carte de danger en équipe : rendre à la recherche les opérations que la carte prend sous la garde de temps",
	par="Oui : touche Threat*.ts ; la 321 touche AllyGuard et BeamGuard.", dep=["216", "147", "161"], etat="fait",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Analyse de la version 15 (5 décembre) : « les deux en parallèle »
_apres("163", id="164", slug="cout-du-niveau-2-du-livre", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Coût du niveau 2 du livre : GrosPoivreau atteint la profondeur 3 sous la garde de 8 M",
	par="Oui : touche la recherche du livre ; la 220 touche EnemyProfile.ts.", dep=["147", "161", "163", "320", "321"], etat="en cours (lancée sur la version 15, avec la 220)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("219", id="220", slug="perte-attendue-remesuree", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Perte attendue remesurée : les a priori de la fiche 116 face aux combats récents",
	par="Oui : touche EnemyProfile.ts ; la 164 touche la recherche du livre.", dep=["116", "149", "218"], etat="en cours (lancée sur la version 15, avec la 164)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Retour de la 220 (5 décembre)
_fiche("220")["etat"] = "fait (intégrée, d1e1f96 : a priori non contredits par la validation croisée, aucun changement de src/ ; Kassbi seul subi / prévu 1,16 à 200-500 d'exposition ; trois questions de modèle : perte brute, partage en équipe, phases pesées par l'exposition)"
# ---------------------------------------------------------------- Retour de la 164 (5 décembre)
_fiche("164")["etat"] = "en cours (intégrée en partie, 875fb24 : valeur d'une protection partagée entre cases finales, GrosPoivreau niveau 2 -3,2 %, candidats -7,4 %, 0 tour changé sur 394 ; hausse v11 -> v12 due à la 320, +11,7 % ; suite à décider : stepOf refait par bestSupport, 6 à 8 % estimés)"
# ---------------------------------------------------------------- Retours de 220 et 164 : « fiche sur les trois » et « fiche 165 exacte » (5 décembre)
_apres("164", id="165", slug="partie-commune-des-ensembles-d-aides", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Partie commune des ensembles d'aides : une étape lit une fois ce qui ne dépend pas des soins et boucliers essayés",
	par="Oui : touche BeamStep, BeamRefine et BeamFacts ; la 221 touche EnemyMemory et EnemyProfile.", dep=["164", "146", "318", "320"], etat="en cours (lancée après la 164, avec la 221)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("220", id="221", slug="modele-de-la-perte-attendue", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Modèle de la perte attendue : perte brute, part des tirs en équipe, phases pesées par leur exposition",
	par="Oui : touche EnemyMemory, EnemyProfile et replay-state ; la 165 touche la recherche du livre.", dep=["116", "220"], etat="en cours (lancée après la 220, avec la 165)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("165")["etat"] = "fait (intégrée, 4f1f83b : partie commune d'une étape lue une fois par combo relu, effet des soins mémoïsé ; GrosPoivreau niveau 2 -6,5 %, soutien -19,5 %, Kassbi +0,2 % ; 0 tour changé sur 514)"
_fiche("164")["etat"] = "fait (intégrée, 875fb24 puis suite par la 165, 4f1f83b : GrosPoivreau niveau 2 -3,2 % puis -6,5 %, 0 tour changé)"
_fiche("221")["etat"] = "fait (intégrée, f51c993 : perte apprise avant les soins lus, équipe n^-0,4, rapport en PV a priori pesé 1 000 PV ; erreur par ennemi 96,06 -> 92,38, subi / prévu 1,19 -> 1,015 ; 11 tours changés sur 514, aucun plus offensif ; équipe sous 200 : 0,67, à suivre)"
# ---------------------------------------------------------------- Analyse de la version 20 (5 décembre) : « les trois en parallèle »
_apres("221", id="222", slug="fraction-de-perte-selon-l-exposition", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="L",
	titre="Fraction de perte selon l'exposition : une case très exposée n'est plus payée au taux d'un ennemi qui s'est retenu",
	par="Oui : touche EnemyProfile, EnemyMemory et rateOfEntry ; la 166 touche la carte élargie, la 322 BookTargetCap.", dep=["116", "220", "221"], etat="en cours (lancée sur la version 17, avec la 166 et la 322)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("165", id="166", slug="carte-elargie-jamais-construite-pour-rien", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Carte élargie jamais construite pour rien : un poireau à 1 M d'opérations ne paie plus une carte de danger que le livre jette",
	par="Oui : touche mpZoneFor, leapZoneFor et ThreatMap ; la 222 touche le modèle de perte, la 322 BookTargetCap.", dep=["219", "164", "165"], etat="en cours (lancée sur la version 17, avec la 222 et la 322)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("321", id="322", slug="tourelle-ennemie-hors-du-plafond-de-cibles", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Tourelle ennemie hors du plafond de cibles : en équipe, quatre poireaux et leur tourelle ne renvoient plus le livre au plan B",
	par="Oui : touche BookTargetCap ; la 222 touche le modèle de perte, la 166 la carte élargie.", dep=["157"], etat="en cours (lancée sur la version 17, avec la 222 et la 166)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Retour de 222, 166 et 322 (5 décembre)
_fiche("222")["etat"] = "fait (intégrée, 668afa2 : aucune variante confirmée par la validation croisée, src/ inchangé ; seul, la fraction réelle ne dépend pas de l'exposition ; décision de l'éleveur : attendre au moins 20 combats du code de la version 22, puis refaire la validation croisée avec et sans les phases où mon poireau meurt)"
_fiche("166")["etat"] = "fait (intégrée, 372254e : carte élargie coupée d'avance non construite ; 0 tour changé sur 449 ; Poireautecteur v20 : 8 des 17 cartes jetées évitées, plan none 3 -> 0 au banc ; reste : 5 à 9 cartes coupées en cours d'évaluation ; décision de l'éleveur : compter les coupures de Poireautecteur dans les combats de la version 22 avant toute carte élargie lue en partie)"
_fiche("322")["etat"] = "fait (intégrée, 7d5a507 : tourelle écartée après les invocations ; v20 rejeu : 36 tours rendus au livre, GrosPoivreau 54 -> 80 % des PT ; décision de l'éleveur : lire les combats d'équipe de la version 22 avant toute fiche « victoire par la tourelle »)"
# ---------------------------------------------------------------- Relecture du 5 décembre : boosts posés trop tôt, « valeurs mesurées »
_apres("222", id="223", slug="avance-d-un-ennemi-pas-encore-observe", couloir="ENN", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Avance d'un ennemi pas encore observé : la part mesurée de ses PM, et non tous ses PM",
	par="Oui : touche advanceSteps (BookEnemyModel) ; la 167 touche idleBoostCredit.", dep=["214", "217", "221"], etat="en cours (lancée après les profils du 5 décembre, avec la 167)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("166", id="167", slug="credit-d-un-boost-sans-tir-mesure", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Crédit d'un boost posé sans tir possible : la probabilité mesurée que le premier tir tombe pendant sa durée",
	par="Oui : touche idleBoostCredit (BeamVariants, BeamTypes) ; la 223 touche advanceSteps.", dep=["123", "166"], etat="en cours (lancée après les profils du 5 décembre, avec la 223)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("223")["etat"] = "fait (intégrée, dc39414 : règle « tous ses PM » gardée, erreur absolue de distance 2,09 case contre 2,11 pour 0,6 × PM ; src/ inchangé ; questions à l'éleveur : critère quadratique (0,73 × PM), fiche « deux mondes pondérés »)"
_fiche("167")["etat"] = "fait (intégrée, c45ba98 : crédit mesuré, M2 − règle actuelle −0,286 [−0,433 ; −0,117] ; banc officiel 0 changé ; niveau 1 : 8 tours 1 de Kassbi, protéines 13 -> 5 ; question à l'éleveur : couplage avec la protéine du bulbe, BookSummonValue)"
_apres("167", id="168", slug="proteine-du-bulbe-apres-la-mienne", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Protéine du bulbe après la mienne : elle compte les tours que ma protéine ne couvre pas, au lieu de 0",
	par="Non : suit la 167 (même tour 1, mêmes tests du livre).", dep=["167", "133"], etat="en cours (décision de l'éleveur : corriger puis déployer 167 et 168 ensemble)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("168")["etat"] = "fait (intégrée, a5c8939 : protéine du bulbe après ma force boostée, comptée sur les tours que mon boost ne couvre plus ; banc 0 tour 1 changé, bulbe seul reste devant de 4,4 à 5,7 points ; questions : taux BULB_BEHAVIOR.boost 0,33 sur 10 bulbes, prix d'un bulbe ami dans friendsOf)"
_fiche("223")["etat"] = "fait (intégrée, dc39414 : règle « tous ses PM » gardée ; décisions de l'éleveur : erreur absolue gardée comme critère ; fiche « deux mondes pondérés » attendue des combats de 167 + 168)"
_apres("168", id="169", slug="taux-d-usage-de-la-proteine-du-bulbe", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Taux d'usage de la protéine du bulbe : remesuré sur l'archive, et non plus sur 10 bulbes",
	par="Non : suit la 168 (même valeur de l'invocation, mêmes tests).", dep=["168", "124", "133"], etat="en cours (décision de l'éleveur : remesurer sur l'archive)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("169", id="170", slug="prix-du-bulbe-ami-et-ma-force-boostee", couloir="FSC", prio="P2", moteur="opus", effort="high", taille="S",
	titre="Prix d'un bulbe ami dans un coup de zone : sa protéine n'est plus retirée quand ma force est boostée",
	par="Non : suit la 169 (même valeur de bulbe, mêmes tests d'empreinte).", dep=["169", "168", "132", "128"], etat="à faire (décision de l'éleveur : aligner ; lancée après la 169)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("169")["etat"] = "fait (intégrée, 5fe468e : taux 0,29 [0,23 ; 0,34] sur 404 premiers bulbes, 0,33 gardé, src/ inchangé ; soin mesuré 0,59 (0,48), caillou du bulbe chétif 0,02 (0,13) ; questions : définition du gain, remplacer 0,33, taux par lancer d'AllySupport, recalibrer soin et caillou)"
_fiche("170")["etat"] = "en cours (lancée après la 169)"
_apres("170", id="171", slug="soin-et-caillou-du-bulbe-mesures", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Soin et caillou du bulbe : leurs taux d'usage mesurés sur l'archive, par type de bulbe",
	par="Non : suit la 170 et la 169 (même valeur de bulbe, mêmes tests d'empreinte).", dep=["169", "124", "133", "309"], etat="à faire (décision de l'éleveur : ouvrir la fiche ; lancée après la 170)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("170")["etat"] = "fait (intégrée, cd45cc0 : prix d'un bulbe ami en zone, protéine gardée sous ma force boostée (boosted 0) ; banc 0 tour changé ; 6 autres écarts avec bulbLifeValue rapportés (poids, leurre, taken, faits de l'invocateur, force, PV ennemis) ; questions : règle 168 pour les deux lectures, faits de l'invocateur allié)"
_fiche("169")["etat"] = "fait (intégrée : taux 0,29 [0,23 ; 0,34] sur 404 premiers bulbes ; décision de l'éleveur : 0,33 gardé ; soin et caillou : fiche 171)"
_fiche("171")["etat"] = "en cours (lancée après la 170)"
_fiche("171")["etat"] = "fait (intégrée, c584a38 : soin 0,48 -> 0,75 ; caillou par modèle, chétif 0,13 -> 0,04, rocheux 0,21 ; banc 27 tours changés sur 449 ; questions : estimateur (moindres carrés ou rapport des sommes), rocheux seul ou en équipe, modèle de contact du chétif selon son rôle)"
_apres("171", id="172", slug="une-seule-lecture-d-un-bulbe-vivant", couloir="FSC", prio="P2", moteur="opus", effort="high", taille="S",
	titre="Une seule lecture d'un bulbe vivant : son prix en zone et le coût de sa mort lisent les mêmes faits",
	par="Non : suit la 171 (même valeur de bulbe, mêmes tests d'empreinte).", dep=["171", "170", "168", "132", "128"], etat="à faire (décision de l'éleveur : fiche après la 171)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("171")["etat"] = "fait (intégrée, c584a38, déployée en version 29 : soin 0,48 -> 0,75 ; caillou par modèle, chétif 0,13 -> 0,04, rocheux 0,21 ; banc 27 tours changés sur 449 ; décisions de l'éleveur : moindres carrés comme règle d'estimation, un seul taux pour le rocheux, modèle de contact du chétif selon son rôle attendu des combats de la version 29)"
_fiche("170")["etat"] = "fait (intégrée, cd45cc0, déployée en version 29 : prix d'un bulbe ami en zone, protéine gardée sous ma force boostée ; banc 0 tour changé ; suite : fiche 172)"
_fiche("172")["etat"] = "en cours (lancée après la 171)"
_fiche("172")["etat"] = "fait (intégrée, 3a399cd : une seule lecture d'un bulbe vivant, faits de l'invocateur, recharge de sa protéine, bonus de force selon la 168, sans leurre ni taken ; banc 1 tour changé sur 449 ; questions : poids de mon propre bulbe dans le coût de sa mort (lifeWeights contre mes poids), leurre hors du prix)"
_apres("172", id="173", slug="mort-de-mon-bulbe-a-mes-poids", couloir="FSC", prio="P2", moteur="opus", effort="high", taille="S",
	titre="Mort de mon propre bulbe : comptée avec mes poids, comme l'aide qu'il m'apporte",
	par="Non : suit la 172 (même lecture d'un bulbe vivant, mêmes tests).", dep=["172", "132"], etat="en cours (décision de l'éleveur : fiche d'alignement ; déploiement décidé au vu du banc)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("172")["etat"] = "fait (intégrée, 08e680c : une seule lecture d'un bulbe vivant ; banc 1 tour changé sur 449 ; décisions de l'éleveur : leurre hors du prix et de la mort gardé ; poids de mon propre bulbe : fiche 173)"
_fiche("173")["etat"] = "fait (intégrée, 88b9e9b : mort de mon propre bulbe à mes poids, bulbe chétif de Kassbi 0,427 -> 1,891 par PV ; banc 0 tour changé sur 449 (Kassbi sans puce de protection) ; question : déployer une version sans décision changée au banc)"
_fiche("173")["etat"] = "fait (intégrée, 88b9e9b : mort de mon propre bulbe à mes poids ; banc 0 tour changé ; décision de l'éleveur : 172 et 173 déployées après les combats de test de la version 29)"
_apres("173", id="174", slug="promesses-d-ouverture-mesurees", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Promesses d'ouverture : les dégâts d'un tour simulé avant le premier coup comptent pour la part mesurée",
	par="Non : suit la 173 (mêmes tests d'empreinte) ; lancée après le déploiement de la version 30 (172 + 173).", dep=["167", "173", "214", "217", "223"],
	etat="à faire (analyse des combats v29 ; décision de l'éleveur : ouvrir la fiche, lancée après la version 30)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("172")["etat"] = "fait (intégrée, 08e680c, déployée en version 30, leek-20261206-1037 : une seule lecture d'un bulbe vivant ; banc 1 tour changé sur 449)"
_fiche("173")["etat"] = "fait (intégrée, 88b9e9b, déployée en version 30, leek-20261206-1037 : mort de mon propre bulbe à mes poids ; banc 0 tour changé)"
_fiche("174")["etat"] = "en cours (lancée après le déploiement de la version 30)"
# ---------------------------------------------------------------- Retour de 174, analyse des tours inactifs des bulbes (6 décembre)
_fiche("174")["etat"] = "fait (intégrée, 94a2dda : promesse au tour simulé 2, en ouverture et sans saut prêt, comptée × 0,595, IC95 [0,475 ; 0,728] ; banc 19 tours changés sur 816 ; décisions de l'éleveur : test 160 à mémoire forcée accepté, déployée avec l'annonce du profil, TURN_WEIGHTS et part par profil attendent les combats de la version 31)"
_apres("322", id="323", slug="bulbes-ennemis-qui-frappent-nos-bulbes", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Bulbes ennemis qui frappent nos bulbes : une invocation qui a blessé notre camp devient la cible de nos bulbes",
	par="Non : lancée après l'intégration de la 174 (décision de l'éleveur).", dep=["157", "160", "174", "302"],
	etat="à faire (analyse des tours inactifs des bulbes ; décision de l'éleveur : ouvrir la fiche, journal du collatéral ajouté)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("174")["etat"] = _fiche("174")["etat"].replace("intégrée, 94a2dda", "intégrée, 94a2dda, déployée en version 32, leek-20261206-1206")
_fiche("323")["etat"] = "en cours (lancée après l'intégration de la 174, sur d6da39f)"
_fiche("323")["etat"] = "fait (intégrée, journal seulement : motif collatéral ; règle des cibles non codée, rappel 48,5 % sous la condition d'arrêt ; questions à l'éleveur)"
_apres("323", id="324", slug="ordres-du-chef-a-chaque-bulbe", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Ordres du chef à chaque bulbe : le chef choisit par son score l'ordre de chacun de ses bulbes, bulbes ennemis compris",
	par="Non : suit la 323 (mêmes combats, même faille).", dep=["160", "302", "308", "323"],
	etat="à faire (décision de l'éleveur après la 323 : pas de règle codée, les bulbes suivent les ordres du chef ; obéissance « suivi »)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Analyse des combats classés v32 de GrosPoivreau (6 décembre)
_apres("174", id="175", slug="recul-exempte-par-un-soutien-qui-rapporte", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Recul sans tir : seul un soutien qui rapporte au score exempte de la pénalité de fuite",
	par="Oui : lancée pendant la 324 (fichiers distincts).", dep=["162", "130", "174"],
	etat="à faire (analyse des classés v32 de GrosPoivreau ; décision de l'éleveur : ouvrir les fiches 175, 176, 177)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("175", id="176", slug="vie-des-tours-simules-a-la-fraction-apprise", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Vie des tours simulés : la perte retranchée suit ce que l'ennemi prend vraiment, sans compter deux fois son coup",
	par="Non : après l'intégration de la 324 et de la 175.", dep=["132", "143", "150", "221", "175", "324"],
	etat="à faire (analyse des classés v32 de GrosPoivreau ; décision de l'éleveur : ouvrir les fiches 175, 176, 177)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("176", id="177", slug="prime-de-mise-a-mort-sur-les-pv-de-la-cible", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Prime de mise à mort : les PV de la cible au poids du tour où elle meurt, sans payer le report des dégâts",
	par="Non : suit la 176 (même score du faisceau).", dep=["174", "176", "310", "319"],
	etat="à faire (analyse des classés v32 de GrosPoivreau ; décision de l'éleveur : ouvrir les fiches ; commence par un rejeu)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("324")["etat"] = "fait (intégrée, 401f4b8 : sous un ordre du chef, chaque bulbe tire sur l'ennemi que son score place devant, cible du chef d'abord ; calcul au tour du bulbe ; banc 223 tours de bulbe changés sur 3 132, lancers sur bulbes ennemis 44 -> 211 ; questions à l'éleveur : calcul au tour du bulbe, critère « part de danger > 0 », baisse 497 -> 479 sur poireaux, poireau suiveur)"
_fiche("175")["etat"] = "en cours (lancée sur 3bb2167, en parallèle de la 324)"
_fiche("324")["etat"] = "fait (intégrée, 401f4b8 : sous un ordre du chef, chaque bulbe tire sur l'ennemi que son score place devant, cible du chef d'abord ; banc 223 tours de bulbe changés sur 3 132, lancers sur bulbes ennemis 44 -> 211 ; décisions de l'éleveur : calcul au tour du bulbe gardé, critère « part de danger > 0 » accepté, baisse 497 -> 479 sur poireaux acceptable à suivre en combat, poireau suiveur inchangé)"
_fiche("175")["etat"] = "fait (intégrée par-dessus la 324 : un soutien n'exempte le recul sans tir que si l'étape le crédite ; banc 4 tours changés à mémoire fidèle, 55449964 T5 tire 357 ; coût +0,17 % ; questions à l'éleveur : bouclier lu au tour joué seulement, banc qui rejoue GrosPoivreau avec Kassbi_Subordinate)"
_fiche("175")["etat"] = "fait (intégrée, 450af4d, par-dessus la 324 : un soutien n'exempte le recul sans tir que si l'étape le crédite ; banc 4 tours changés à mémoire fidèle, 55449964 T5 tire 357 ; coût +0,17 % ; décisions de l'éleveur : bouclier lu au tour joué seulement, à suivre en combat ; banc corrigé pour rejouer chaque poireau avec sa propre IA)"
_fiche("324")["etat"] = _fiche("324")["etat"].replace("intégrée, 401f4b8", "intégrée, 401f4b8, déployée en version 33, leek-20261206-1500")
_fiche("175")["etat"] = _fiche("175")["etat"].replace("intégrée, 450af4d", "intégrée, 450af4d, déployée en version 33, leek-20261206-1500")
# ---------------------------------------------------------------- Analyse des combats de la version 33 (7 décembre)
_apres("324", id="325", slug="le-livre-du-bulbe-voit-les-cibles-de-son-ordre", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Le livre du bulbe voit toutes les cibles que son ordre compte : un ordre hors de portée ne laisse plus le bulbe inactif",
	par="Oui : lancée avec la 176 (autres fichiers).", dep=["160", "302", "324"],
	etat="en cours (analyse des combats v33 ; décision de l'éleveur : ouvrir la fiche, lancée avec la 176)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("176")["etat"] = "en cours (lancée avec la 325 après le déploiement de la version 33 ; mesure v33 : biais −43 seul, −214 en équipe)"
_fiche("325")["etat"] = "fait (intégrée, 158afbf : le livre du bulbe voit tout ennemi que l'ordre compte ; banc 242 tours de bulbe changés sur 5 111, 149 inactifs tirent ; coût +17 % en test v33, +1,6 % en classé ; questions à l'éleveur : contactDamage « atteignable ce tour », fiche de coût du livre du bulbe)"
_fiche("176")["etat"] = "fait (intégrée, ffcd9a2 : PV des tours simulés à la perte attendue, biais −98 -> +5 ; banc v33 51 tours changés sur 1 276 ; questions à l'éleveur : survie au tour joué pour un poireau, 55449885 T6, fraction des bulbes, test 55183452 réécrit)"
# ---------------------------------------------------------------- Décisions de l'éleveur sur la 176 (7 décembre)
_apres("176", id="178", slug="survie-du-poireau-aux-tours-simules", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Ma vie a un prix pour un poireau aussi : après un tour mortel, les tours simulés suivants pèsent ma chance d'y être encore en vie",
	par="Non : suit la 176 (même score du faisceau) ; la 177 attend celle-ci.", dep=["132", "150", "176"],
	etat="à faire (question 1 de l'agent de la 176 ; décision de l'éleveur : ouvrir la fiche, avant tout déploiement de la 176 et de la 325 ; tours repères du brief du stratège à ajouter avant le lancement)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("177")["dep"] = ["174", "176", "178", "310", "319"]
_fiche("177")["par"] = "Non : suit la 178, après la 176 (même score du faisceau)."
_fiche("176")["etat"] = "fait (intégrée, ffcd9a2 : PV des tours simulés à la perte attendue, biais −98 -> +5 ; banc v33 51 tours changés sur 1 276 ; décisions de l'éleveur : survie du poireau aux tours simulés, fiche 178, avant déploiement ; 55449885 T6 : brief du stratège d'abord ; questions restantes : fraction des bulbes, test 55183452 réécrit)"
_apres("178", id="179", slug="fraction-de-perte-des-bulbes", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Nos bulbes savent ce que l'ennemi leur prend : leur perte attendue suit une fraction mesurée, non plus 0,5 du danger",
	par="Non : après l'intégration de la 178.", dep=["132", "150", "176", "178", "221"],
	etat="à faire (question 3 de l'agent de la 176 ; décision de l'éleveur : ouvrir la fiche, après la 178 ; la 176 et la 325 peuvent être déployées sans elle)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("176")["etat"] = _fiche("176")["etat"].replace("questions restantes : fraction des bulbes, test 55183452 réécrit", "fraction des bulbes : fiche 179, après la 178 ; question restante : test 55183452 réécrit")
_fiche("176")["etat"] = "fait (intégrée, ffcd9a2 : PV des tours simulés à la perte attendue, biais −98 -> +5 ; banc v33 51 tours changés sur 1 276, dégâts +1,2 % relus par le stratège ; décisions de l'éleveur : survie du poireau aux tours simulés, fiche 178 ; fraction des bulbes, fiche 179 ; test 55183452 réécrit accepté, la 178 le reprend ; brief du stratège : 55449885 T6 correct, 10 des 14 tours plus faibles viennent de la recherche)"
_fiche("178")["etat"] = "à faire (question 1 de l'agent de la 176 ; décision de l'éleveur : ouvrir la fiche ; tours repères du brief du stratège ajoutés)"
# ---------------------------------------------------------------- Version 34 déployée (7 décembre), suites du brief sur la 176
_fiche("325")["etat"] = _fiche("325")["etat"].replace("intégrée, 158afbf", "intégrée, 158afbf, déployée en version 34, leek-20261207-1034")
_fiche("176")["etat"] = _fiche("176")["etat"].replace("intégrée, ffcd9a2", "intégrée, ffcd9a2, déployée en version 34, leek-20261207-1034")
_fiche("178")["etat"] = "en cours (lancée sur ad5cf35, version 34 ; tours repères du brief du stratège)"
_apres("178", id="180", slug="diversite-du-faisceau-par-tour-1", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le faisceau explore des tours 1 différents : un enchaînement gagnant en plusieurs copies ne cache plus les autres tours 1",
	par="Non : après l'intégration de la 178, avant la 177.", dep=["129", "176", "178"],
	etat="à faire (brief du stratège sur la 176, faille 1 ; décision de l'éleveur : ouvrir la fiche, après la 178, avant la 177)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("177")["dep"] = ["174", "176", "178", "180", "310", "319"]
_fiche("177")["par"] = "Non : suit la 180, après la 178 (même score du faisceau)."
_fiche("178")["etat"] = "fait (intégrée, 9b6ddfa : mesurée, non codée ; survie multipliée M : classés v33 validés tours mortels 8 -> 9 (55452076 T7), équipe 58 -> 56, total 67 -> 66, dégâts classés +595 ; 55183452 T3 revient à la fuite ; règle « une fois » O : une mise à mort perdue ; questions à l'éleveur : retenir M, même règle aux bulbes, invocations non pesées)"
_apres("180", id="181", slug="tour-suivant-sur-deux-mondes", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le tour simulé suivant est jugé sur deux mondes : l'ennemi touche, ou ne touche pas, au lieu d'une vie moyenne",
	par="Non : après l'intégration de la 180, avant la 177.", dep=["150", "176", "178", "180", "221"],
	etat="à faire (brief du stratège sur la 176, faille 2 ; décision de l'éleveur : ouvrir la fiche, après la 180)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("177")["dep"] = ["174", "176", "178", "180", "181", "310", "319"]
_fiche("177")["par"] = "Non : suit la 181, après la 180 (même score du faisceau)."
_fiche("178")["etat"] = "en cours (second passage, lancé sur 4cd4b30 : décisions de l'éleveur après la mesure : coder la survie multipliée M pour le poireau et les bulbes, invocations pondérées aussi ; premier passage 9b6ddfa mesuré, non codé)"
_fiche("325")["etat"] = _fiche("325")["etat"].replace("questions à l'éleveur : contactDamage « atteignable ce tour », fiche de coût du livre du bulbe", "décisions de l'éleveur : contactDamage « atteignable ce tour » et coût du livre du bulbe, attendre les combats v34")
_fiche("178")["etat"] = "fait (intégrée, c2c2636 : survie multipliée, poireau et bulbes, crédits d'invocation compris ; banc v33 classés 6/423 changés, +595, mortels 8 -> 9 accepté, bulbes mortels 768 -> 711 ; coût +202 opérations par tour ; questions tranchées par les recommandations : 55451887 T3 gardé (même coup sur la mémoire réelle), correction de protéine à a_k acceptée, 55452059 T2 et 55451489 T11 acceptés)"
_fiche("178")["etat"] = _fiche("178")["etat"].replace("intégrée, c2c2636", "intégrée, c2c2636, déployée en version 35, leek-20261207-1228")
_fiche("180")["etat"] = "en cours (lancée sur 1f108f7, version 35)"
_fiche("180")["etat"] = "fait (intégrée, 6681c1f : selectNodes ne garde que la meilleure copie finie de chaque tour 1 ; banc v33 classés 2/423 changés, 55452070 T4 gagne au tour 3, 807,7 contre 701,7 ; COUPURE Kassbi 294 -> 297, pics inchangés ; questions tranchées par les recommandations : victoire plus tard acceptée quand le score le dit, 55452080 T4 laissé, diversité complète trop chère)"
_fiche("181")["etat"] = "en cours (lancée sur la fiche 180 intégrée)"
_fiche("181")["etat"] = "fait (intégrée, 8d5dc84 : deux mondes pour le tour simulé suivant du poireau, p = perte attendue / (0,713 × exposition) ; Brier hors version 0,085 -> 0,065 ; banc v33 classés 15/423 changés, dégâts -1,1 %, équipe 109/1 964, -1,6 % ; COUPURE 416 -> 419, pics inchangés ; questions à l'éleveur : baisse de dégâts, bulbes après la 179, taille de BeamExpand.ts et BeamTypes.ts au plafond de 50 000 octets)"
# ---------------------------------------------------------------- Version 36 déployée (7 décembre) : 180 et 181
_fiche("180")["etat"] = _fiche("180")["etat"].replace("intégrée, 6681c1f", "intégrée, 6681c1f, déployée en version 36, leek-20261207-1616")
_fiche("181")["etat"] = "fait (intégrée, 8d5dc84, déployée en version 36, leek-20261207-1616 : deux mondes pour le tour simulé suivant du poireau ; Brier hors version 0,085 -> 0,065 ; banc v33 classés 15/423 changés, dégâts -1,1 %, équipe -1,6 %, acceptés par l'éleveur ; COUPURE 416 -> 419, pics inchangés, lu comme du bruit ; taille des fichiers : fiche 182 ; question restante : deux mondes pour les bulbes après la 179)"
_apres("181", id="182", slug="decoupage-des-fichiers-du-faisceau-au-plafond", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Découper les fichiers du faisceau arrivés au plafond de 50 000 octets avant la prime de mise à mort",
	par="Non : après le déploiement de la version 36, avant la 177.", dep=["134", "216", "181"],
	etat="en cours (question 4 de l'agent de la 181 ; décision de l'éleveur : petite fiche de découpage avant la 177 ; lancée sur la version 36)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("177")["dep"] = ["174", "176", "178", "180", "181", "182", "310", "319"]
_fiche("177")["par"] = "Non : suit la 182 (découpage), après la 181 (même score du faisceau)."
_fiche("179")["dep"] = ["132", "150", "176", "178", "181", "221"]
_fiche("179")["etat"] = "à faire (question 3 de l'agent de la 176 ; décision de l'éleveur : ouvrir la fiche, après la 178 ; question 2 de l'agent de la 181 : mesurer aussi les deux mondes pour les bulbes, codés seulement si la validation croisée les confirme)"
_fiche("181")["etat"] = _fiche("181")["etat"].replace("question restante : deux mondes pour les bulbes après la 179", "deux mondes pour les bulbes : mesurés dans la 179 (décision de l'éleveur)")
# ---------------------------------------------------------------- Bulbes inactifs : brief du stratège (7 décembre)
_fiche("325")["etat"] = _fiche("325")["etat"].replace("décisions de l'éleveur : contactDamage « atteignable ce tour » et coût du livre du bulbe, attendre les combats v34", "questions tranchées par le stratège sur les combats v34 et v35 : contactDamage « atteignable ce tour » non (aucun tir créé), coût du livre du bulbe non (14 à 19 % du plafond en médiane)")
_apres("325", id="326", slug="les-bulbes-visent-les-invocations-de-soutien", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="S",
	titre="Nos bulbes comptent aussi les invocations ennemies de soutien dont la mort a une valeur au livre",
	par="Non : après l'intégration de la 182 (découpage de BookPlanner.ts).", dep=["160", "324", "325", "182"],
	etat="à faire (brief du stratège sur les bulbes inactifs, faille 1 ; décision de l'éleveur : élargir le critère de la 324, petite fiche après la 182)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("182")["etat"] = "fait (intégrée, e37dd3f : BeamExpand, BeamTypes, BookPlanner et EnemyMemory découpés sous 40 000 octets ; banc 0 tour changé, rejeu complet 0 tour différent (poireaux et bulbes) ; +527 opérations par tour, +0,03 % ; questions tranchées par les recommandations : code de liaison et héritage EnemyAttribution acceptés (rejeu complet identique), pas de garde à 40 000 octets (la règle reste 50 000))"
_fiche("177")["etat"] = "en cours (lancée sur fb8cd00 : version 36 + 182 ; en parallèle de la 326)"
_fiche("326")["etat"] = "en cours (lancée sur fb8cd00, en parallèle de la 177)"
_fiche("179")["dep"] = ["132", "150", "176", "177", "178", "181", "221"]
_fiche("179")["par"] = "Non : après la 177 et le diagnostic de la distance des bulbes."
_fiche("179")["etat"] = "à faire (corrigée après le brief du stratège sur les bulbes inactifs : defense nul pour un bulbe, collatéral dans le périmètre, repère 55489073 T3 ; deux mondes des bulbes mesurés ici ; décision de l'éleveur : après la 177)"
# ---------------------------------------------------------------- Distance des bulbes : brief du stratège (7 décembre)
_apres("182", id="183", slug="le-contact-d-un-bulbe-se-mesure", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Le contact d'un bulbe se mesure, et sa vie le lit : le chef n'invoque plus trop tôt, le bulbe vivant ne se croit plus déjà au contact",
	par="Non : après l'intégration de la 177 (même couloir), avant la 179 (elle change sa base).", dep=["132", "171", "172", "177", "182"],
	etat="à faire (brief du stratège sur la distance des bulbes, faille 1 ; décision de l'éleveur : ouvrir, après la 177, avant la 179)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("179")["dep"] = ["132", "150", "176", "177", "178", "181", "183", "221"]
_fiche("179")["par"] = "Non : après la 183 (contact des bulbes), qui change sa base."
_fiche("179")["etat"] = "à faire (corrigée après les deux briefs du stratège sur les bulbes : defense nul, collatéral dans le périmètre, repère 55489073 T3, deux mondes des bulbes mesurés ici, recalibration de BULB_DEATH par version si la validation la confirme ; après la 183 ; profil des bulbes inchangé, rejoué après la 183 et la 179)"
# ---------------------------------------------------------------- 177 et 326 intégrées (7 décembre)
_fiche("177")["etat"] = "fait (mesurée, non codée : règle d'arrêt, une mise à mort immédiate perdue en 55449543 T9 ; banc Kc 15 mises à mort perdues pour 2 gagnées ; cause : chaîne finie sans marge qui paie encore le danger de la cible morte ; recommandation : fiche sur la valeur d'une mise à mort sans marge, puis rejouer)"
_fiche("326")["etat"] = "fait (intégrée b47bf50, non déployée : inactifs devenus tirs 11 et 7, lancers sur invocations 187 -> 197, sur poireaux 196 -> 193, signal rouge ; cause : objectif sans portée)"
_fiche("183")["etat"] = "à faire (brief du stratège sur la distance des bulbes, faille 1 ; après la 177, intégrée ; avant la 179)"
# ---------------------------------------------------------------- Version 37 : signal rouge de la 326, décision de l'éleveur (7 décembre)
_apres("326", id="327", slug="l-ordre-d-un-bulbe-lit-ce-qu-il-peut-toucher", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="S",
	titre="L'ordre d'un bulbe lit ce qu'il peut toucher ce tour : le poireau touchable garde son ordre face à une invocation hors de portée",
	par="Oui, avec la 183 (couloir FSC, autres fichiers : contact et vie d'un bulbe).", dep=["324", "325", "326"],
	etat="en cours (signal rouge de la version 37 : lancers des bulbes sur les poireaux 196 -> 193 avec la 326 ; décision de l'éleveur : corriger d'abord, puis déployer 182, 326 et 327 ensemble ; question 2 de la 326 incluse, mesurée d'abord)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("183")["etat"] = "en cours (lancée avec la 327, couloir FSC)"
# ---------------------------------------------------------------- 177 : décision de l'éleveur (7 décembre) : la 119 d'abord, puis rejouer la 177
_fiche("119")["prio"] = "P1"
_fiche("119")["moteur"] = "opus"
_fiche("119")["taille"] = "M"
_fiche("119")["titre"] = "Juger une mise à mort sur ses jets, pas sur la moyenne × 1,1 : la mise à mort sans marge qui finit le combat garde sa valeur"
_fiche("119")["dep"] = ["103", "118", "177", "178", "179", "180", "181", "182"]
_fiche("119")["par"] = "Non : après la 179 (même couloir, score du faisceau)."
_fiche("119")["etat"] = "à faire (remise à jour le 7 décembre sur le code découpé ; la 177 en dépend : 55449543 T9, 15 mises à mort perdues par sa prime ; ordre de l'éleveur : 183, 179, 119, puis rejouer la 177)"
_fiche("177")["etat"] = "fait (mesurée, non codée : la prime révèle le jugement d'une mise à mort sans marge ; décision de l'éleveur : la 119 d'abord, puis rejouer la 177)"
# ---------------------------------------------------------------- 327 et 183 faites (7 décembre)
_fiche("327")["etat"] = "fait (intégrée c354bed, version 37 : lancers sur poireaux 196 -> 193 (326) -> 197, inactifs devenus tirs 20, coupures 48 -> 47, mises à mort prévues 46 -> 47 ; question 2 de la 326 mesurée, variante C2 non gardée)"
_fiche("183")["etat"] = "fait (intégrée 69a2ae9, non déployée : forme mesurée, retard 1 ; rejeu v33 à v35 : invocations 396 -> 375, coupures 1 648 -> 1 660 ; questions à l'éleveur : comparaison du journal par clé de décision, seuils de tests relevés, 5 % d'invocations en moins, version 38)"
_fiche("183")["etat"] = "fait (intégrée 69a2ae9, déployée en version 38, tag leek-20261207-2209 ; tests réécrits acceptés par l'éleveur)"
_fiche("179")["etat"] = "en cours (lancée le 7 décembre sur fde0853 : version 37 + 183)"
_fiche("179")["etat"] = "fait (intégrée 4396678, non déployée : fraction de perte d'un bulbe 0,5 -> 0,051 ; lancers sur poireaux 216 -> 224 ; signal rouge : 3 mises à mort prévues perdues sur des invocations ennemies (9, 6, 48 PV), 4 gagnées ; BULB_DEATH remesurée, gardée ; deux mondes du bulbe non confirmés)"
# ---------------------------------------------------------------- 179 : signal rouge, décision de l'éleveur (7 décembre) : diagnostiquer d'abord
_apres("183", id="184", slug="un-bulbe-garde-son-coup-de-grace", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Un bulbe garde son coup de grâce : les mises à mort perdues par la 179 se lisent terme par terme et se corrigent par le score",
	par="Non : elle reprend la 179, intégrée et non déployée.", dep=["132", "176", "178", "179", "181", "183"],
	etat="en cours (signal rouge de la 179 : 3 mises à mort prévues perdues sur des invocations, dont 2 coups de grâce gratuits ; décision de l'éleveur : diagnostiquer d'abord, puis version 39 = 179 + correction si les mises à mort reviennent sans perdre les tirs gagnés)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("184")["etat"] = "fait (diagnostic, aucun code : la chaîne qui tue garde sa valeur, la concurrente monte car la chance de mort simulée du bulbe se lit sur ses PV à sa fraction mesurée ; aucun terme à la mauvaise fraction ; manque au modèle : la valeur d'une mise à mort pour nos autres entités ; signal rouge de la 179 toujours allumé)"
# ---------------------------------------------------------------- Version 39 déployée ; valeur d'une mise à mort pour l'équipe (7 décembre)
_apres("119", id="185", slug="une-mise-a-mort-vaut-pour-toute-l-equipe", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Une mise à mort vaut pour toute l'équipe : le score compte les dégâts que l'ennemi tué ne fera plus à nos autres entités",
	par="Non : après la 119 (certitude d'une mise à mort), avant de rejouer la 177 (même terme du score).", dep=["119", "128", "146", "176", "178", "179", "181", "184"],
	etat="à faire (question 2 de l'agent de la 184 ; décision de l'éleveur : ouvrir, après la 119, puis rejouer la 177)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("179")["etat"] = "fait (intégrée 4396678, déployée en version 39, tag leek-20261207-2249, malgré 3 mises à mort prévues perdues sur des invocations : décision de l'éleveur après le diagnostic de la 184)"
_fiche("119")["etat"] = "en cours (lancée le 7 décembre sur la version 39 ; puis 185, puis la 177 rejouée)"
_fiche("177")["dep"] = ["119", "174", "176", "178", "180", "185", "310", "319"]
_fiche("177")["par"] = "Non : rejouée après la 119 et la 185 (même terme du score)."
_fiche("177")["etat"] = "fait (mesurée, non codée ; décision de l'éleveur : la 119, puis la 185 (valeur d'une mise à mort pour l'équipe), puis rejouer la 177)"
# ---------------------------------------------------------------- Fiche 119 intégrée (8 décembre)
_fiche("119")["etat"] = "fait (intégrée e89bd03, non déployée : signaux rouges, 3 mises à mort au tour joué perdues contre l'état de départ pour 23 gagnées, ops modélisées +5,5 % en v29 et +1,2 % en v34 ; question de déploiement posée à l'éleveur)"
_fiche("119")["etat"] = "fait (intégrée e89bd03, non déployée ; décision de l'éleveur du 8 décembre : elle part avec la 185 en version 40, si plus aucun signal rouge ; 3 mises à mort perdues et coût +1,2 à +5,5 % confiés à la 185)"
_fiche("185")["etat"] = "en cours (lancée le 8 décembre sur la 119 intégrée ; consigne ajoutée : une mise à mort incertaine d'un ennemi qui n'est pas le dernier vaut à sa chance P ; banc contre la version 39)"
# ---------------------------------------------------------------- Fiche 185 intégrée ; version 40 retenue (8 décembre)
_fiche("185")["etat"] = "fait (intégrée bc05b36, non déployée : contre la version 39, ops +4,9 %, COUPURE +7,8 %, 6 mises à mort perdues dont 2 par la lecture prudente ; correction : fiche 186)"
_fiche("119")["etat"] = "fait (intégrée e89bd03, non déployée ; version 40 = 119 + 185 + 186 si aucun signal rouge)"
_apres("185", id="186", slug="version-40-sans-signal-rouge", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Version 40 sans signal rouge : coût de la chance de tuer et mises à mort sûres cédées à une tentative",
	par="Non : corrige la 119 et la 185 ; la 177 est rejouée après.", dep=["119", "185"],
	etat="en cours (lancée le 8 décembre : coût +4,9 % et COUPURE +7,8 % contre la version 39, 2 mises à mort sûres cédées à une tentative, cas dégénéré du dernier ennemi)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("177")["dep"] = ["119", "174", "176", "178", "180", "185", "186", "310", "319"]
_fiche("177")["par"] = "Non : rejouée après la 119, la 185 et la 186 (même terme du score)."
# ---------------------------------------------------------------- Fiche 186 intégrée ; 187 et 188 ouvertes (8 décembre)
_fiche("186")["etat"] = "fait (intégrée 59b2823, critère de coût non atteint : contre la version 39, ops +2,6 %, COUPURE +4,6 % ; P calibrée au tour joué, pas aux tours suivants ; seuil KILL_ODDS_FLOOR à remplacer par une borne exacte : fiche 187)"
_apres("186", id="187", slug="cout-de-la-version-40", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Coût de la version 40 au niveau de la version 39, sans seuil sur la chance de tuer",
	par="Non : suite de la 186 ; la 188 suit.", dep=["119", "185", "186"],
	etat="en cours (lancée le 8 décembre : ops +2,6 % et COUPURE +4,6 % contre la version 39 ; 55452514 T2 et 55528903 T3 perdent une mise à mort par le budget)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("187", id="188", slug="certitude-des-tours-simules", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
	titre="Certitude des tours simulés : une mise à mort prévue un ou deux tours plus loin vaut ce qu'elle se réalise",
	par="Non : après la 187 (même code de la mise à mort) ; la 177 est rejouée après.", dep=["119", "185", "186", "187"],
	etat="en cours (lancée le 8 décembre, après la 187 : mises à mort sûres réalisées 0,80 un tour plus loin et 0,64 deux tours plus loin)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("177")["dep"] = ["119", "174", "176", "178", "180", "185", "186", "187", "188", "310", "319"]
_fiche("177")["par"] = "Non : rejouée après la 119, la 185, la 186, la 187 et la 188 (même terme du score)."
# ---------------------------------------------------------------- Fiche 187 intégrée ; 188 et 189 en parallèle (8 décembre)
_fiche("187")["etat"] = "fait (intégrée 96a9790, close par l'orchestrateur : contre la version 39, ops +0,74 % (critère atteint), COUPURE +2,6 % (garde par parent : fiche 189), 55452514 T2 retrouvée, 55528903 T3 perdue par le budget)"
_fiche("188")["etat"] = "en cours (relancée le 8 décembre sur la 187 intégrée ; n'avait pas tourné : le couloir s'arrête sur une fiche non finie)"
_apres("188", id="189", slug="garde-par-parent-du-faisceau", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="S",
	titre="Garde par parent du faisceau : développer autant de parents que le budget le permet, sans relever le budget",
	par="Oui : en même temps que la 188 (fichiers distincts).", dep=["187"],
	etat="en cours (lancée le 8 décembre : COUPURE +2,6 % contre la version 39, garde par parent qui s'arrête plus tôt ; 55528903 T3)",
	refs=[], audit=[], fichiers=[], commits=[], mission="")
# ---------------------------------------------------------------- Fiches 188 et 189 intégrées (8 décembre)
_fiche("188")["etat"] = "fait (intégrée 85f6312 : c_k = 1 ; 0,79 ; 0,49 mesurés v15 à v39, validation croisée ; 55487810 T11 retrouvée ; contre l'état de départ : ops +0,66 %, COUPURE +8 ; 2 mises à mort immédiates perdues contre la v39 par la décote c_2, chaînes presque à égalité : 55528835 T7, 55452094 T5)"
_fiche("189")["etat"] = "fait (intégrée 67f72ff : garde par parent sur le coût estimé du parent suivant, modèle en log validé par version ; sur la 187 : COUPURE 5 470 -> 5 304 (v39 5 330), ops +0,40 % ; 55528903 T3 toujours perdue, niveau 3 coupé par le plafond)"
_fiche("177")["etat"] = "en cours (relancée sur la version 40 déployée, dca146a : prototype rejoué contre la v40 ; s'il perd encore des mises à mort, fiche de la valeur qui corrige)"
_fiche("177")["par"] = "Non : rejouée sur la version 40 (119, 185 à 189 déployées)."
_fiche("177")["etat"] = "fait (relancée sur la v40, af84cb7 : règle d'arrêt, K 4 mises à mort perdues et 10 sûres devenues P, Kc 6 et 6 ; corrigés 54/35 et 53/29 ; deux défauts : type 1 base de la prime (7 tours), type 2 monde raté à poids plein (10 tours) ; fiches 190 et 191)"
_apres("189", id="190", slug="une-cible-ratee-ne-vit-plus-qu-a-1-moins-p", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Une cible visée au jet incertain ne vit plus qu'à 1 − P : ce qu'on gagne encore sur elle aux tours suivants à ce poids",
       par="Non : suit la mesure de la 177 sur la v40 ; la 191 (mesure seule) en parallèle.", dep=["119", "177", "185", "186", "187", "188"],
       etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("190", id="191", slug="ce-que-vaut-la-mort-d-un-ennemi", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Ce que vaut la mort d'un ennemi : les PV qu'il n'ôtera plus à mon équipe, mesurés",
       par="Oui : mesure seule, aucun code ; la 190 code en parallèle.", dep=["177", "185"],
       etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("190")["etat"] = "fait (intégrée aef92ec, non déployée : chance de vie 1 − P portée par l'état ; banc v40 : 0 mise à mort perdue, 4 P → sûres, 10 tours changés, ops +0,2 %, COUPURE 5 318 -> 5 342 ; 10 tours de type 2 de la 177 retrouvés)"
_fiche("191")["etat"] = "fait (c564ff2, mesure seule : mort d'un poireau ennemi ≈ 160 + 0,19 × part au-delà de l'horizon, invocation ≈ 13 PV ; prototype M1 sur la v40 : 19 mises à mort perdues, 7 gagnées ; soins, boucliers et boosts donnés à son camp non mesurés : fiche 192)"
_apres("191", id="192", slug="ce-qu-un-ennemi-donne-a-son-camp", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Ce qu'un ennemi donne à son camp au-delà de l'horizon (soins, boucliers, boosts) : la valeur de sa mort complétée, rejouée sur la 190",
       par="Non : complète la 191, sur l'état qui porte la 190.", dep=["177", "185", "190", "191"],
       etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("192")["etat"] = "fait (cdf223e, mesure seule : dons d'un poireau ennemi presque mort 275 PV au-delà de l'horizon (IC 117-507, 45 % d'un combat), d'une invocation 67 ; base complétée poireau 434 + 0,19 × part, invocation 74 + 0,53 × part ; banc sur la 190 : (b) espérance +4,40, 12 gagnées / 7 perdues ; (c) +5,08, 8 / 3 ; pertes voulues par la mesure ; question à l'éleveur)"
_apres("192", id="193", slug="prime-de-mise-a-mort-sur-la-base-mesuree", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Prime de mise à mort d'un poireau ennemi sur la base mesurée : ce que sa mort épargne à l'équipe au-delà de l'horizon",
       par="Non : code la variante (c) de la 192, sur l'état qui porte la 190.", dep=["177", "190", "191", "192"],
       etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("193")["etat"] = "fait (intégrée 748764e, version 41 avec la 190 : base 434 + 0,19 × part pour un poireau ennemi non dernier ; contre la v40 : 8 mises à mort gagnées, 3 perdues acceptées, ops +0,1 %, COUPURE 5 318 -> 5 322, bulbes sur poireaux 143 -> 143)"
_fiche("190")["etat"] = "fait (intégrée aef92ec, déployée en version 41 avec la 193)"
_apres("193", id="194", slug="cout-d-une-mise-a-mort-a-portee", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Coût d'une mise à mort à portée : préparation et niveau 1 du faisceau dans les combats réels de la version 40",
       par="Oui : la 195 en parallèle, sur d'autres fichiers.", dep=["186", "187", "189", "190", "193"],
       etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("194", id="195", slug="une-victoire-presque-sure-vaut-la-victoire", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Une victoire presque sûre vaut la victoire : le monde gagné d'une tentative sur le dernier ennemi",
       par="Oui : la 194 en parallèle, sur d'autres fichiers.", dep=["119", "181", "186", "190", "193"],
       etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("194")["etat"] = "fait (intégrée 4dabfcc : zone de tir, compteur de travail, garde par parent sur la moyenne ; Kassbi en équipe COUPURE 1 216 -> 1 086 au banc, 288 -> 260 au rejeu v40 ; choix inchangés hors budget)"
_fiche("195")["etat"] = "fait (9903945, mesure seule : prototype W perd 2 mises à mort et tente des victoires à P faible depuis des cases à risque ; en attente, piste « meilleure étape qui ne gagne pas + mise à mort »)"
_fiche("194")["etat"] = "fait (intégrée 4dabfcc, déployée en version 42, tag leek-20261208-2043)"
_apres("195", id="196", slug="poison-pose-dans-la-limite-letale", couloir="FSC", prio="P1", moteur="opus", effort="high", taille="S",
       titre="Le poison déjà posé compte dans la limite létale du tour joué",
       par="Oui : couloir à part de la 198.", dep=["150", "181"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("196", id="197", slug="base-de-la-prime-d-un-poireau-faible", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Base de la prime d'un poireau ennemi faible : la constante 434 surpaie-t-elle un ennemi qui frappe peu ?",
       par="Non : suit la 196.", dep=["191", "192", "193", "196"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("197", id="198", slug="convoitise-et-gain-de-pt", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="S",
       titre="Convoitise (item 120) : le livre crédite un gain de PT que le jeu ne donne pas",
       par="Oui : couloir à part de la 196.", dep=[], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("198", id="199", slug="cout-de-poireautecteur-en-equipe", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Coût de Poireautecteur en équipe et carte de danger à 5 ennemis",
       par="Non : suit la 198.", dep=["194", "198"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("198")["etat"] = "fait"
_apres("199", id="200", slug="boosts-vises-sur-une-zone-ennemie", couloir="EQP", prio="P2", moteur="opus", effort="high", taille="M",
       titre="Boosts visés : un boost brut multiplié par les cibles lancé sur une zone ennemie (Convoitise, Précipitation)",
       par="Non : suit la 199.", dep=["198"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
for _id in ("196", "197", "199", "200"):
    _fiche(_id)["etat"] = "fait"
_apres("200", id="201", slug="antidote-et-soins-poses-sur-moi", couloir="EQP", prio="P1", moteur="opus", effort="high", taille="M",
       titre="Antidote et soins posés sur moi : retirer un poison sûr devient un candidat",
       par="Oui : couloir à part de la 203.", dep=["196"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("201", id="202", slug="lancer-vise-forme-moins-chere", couloir="EQP", prio="P2", moteur="opus", effort="xhigh", taille="M",
       titre="Lancer visé d'un boost × cibles : la forme moins chère (option du raffinement)",
       par="Non : suit la 201.", dep=["200", "201"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("202", id="203", slug="budget-d-un-poireau-a-un-million", couloir="FSC", prio="P2", moteur="opus", effort="xhigh", taille="M",
       titre="Budget d'un poireau à 1 M d'opérations : tours perdus de Poireautecteur, plafond de la carte entre deux ennemis",
       par="Oui : couloir à part de la 201.", dep=["199"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
for _id in ("201", "202", "203"):
    _fiche(_id)["etat"] = "fait"
_apres("203", id="204", slug="poison-pose-credit-symetrique", couloir="FSC", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Poison posé : crédit symétrique entre l'antidote, la victoire et la mort de l'empoisonneur",
       par="Non.", dep=["196", "201"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("204")["etat"] = "fait"
_apres("327", id="328", slug="le-bulbe-paie-le-tir-qu-il-bouche", couloir="EQP", prio="P1", moteur="opus", effort="xhigh", taille="M",
       titre="Le bulbe paie le tir qu'il bouche : le chef publie la route de son prochain tour, une case finale de bulbe qui la ferme coûte les dégâts que le chef y perd",
       par="Oui : la 329 ne touche que le journal du livre.", dep=["317", "324"], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_apres("328", id="329", slug="motif-affiche-du-plan-ecarte", couloir="FSC", prio="P2", moteur="sonnet", effort="medium", taille="S",
       titre="Journal : le motif affiché du plan écarté est celui qui a décidé (total d'enchaînement), sa létalité en complément",
       par="Oui : journal seul, couloir à part de la 328.", dep=[], etat="a-faire", refs=[], audit=[], fichiers=[], commits=[], mission="")
_fiche("329")["etat"] = "fait (intégrée, 805a2cc : journal seul, motif du plan écarté avec le total d'enchaînement d'abord)"
_fiche("328")["etat"] = "fait (intégrée, c42b435 : routes du tour 2 fermées par nos bulbes 35 -> 14 sur v43 au rejeu, dégâts perdus 8 201 -> 2 043 ; ops du chef +1,2 %)"
