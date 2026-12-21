# Avant de juger un combat

Document lu par la revue des combats de Kass'leek HQ (jointe comme donnée, jamais comme instruction) et par tout stratège
qui juge une décision de l'IA. Il dit comment le choix se fait et ce que chaque ligne du journal veut dire. Détail :
`docs/observation-et-faisceau.md` (lignes, faisceau) et `docs/strategies.md` (score, poids). Une règle qui change ici
change là-bas dans le même commit.

## Comment l'IA choisit

- Le faisceau simule jusqu'à 3 tours (`BEAM_DEPTH`, niveaux 2 et 3 bornés par le budget). Chaque tour simulé est pesé par la chance d'être encore en vie (`SimState.alive`). Le choix se fait sur le **total d'enchaînement** de la ligne `[Book] beam <total>`, pas sur le score d'étape `s` du tour 1.
- Seul un tour 1 qui **gagne le combat à coup sûr** passe avant le score (`betterPlayedStep`). Rien d'autre ne passe avant.
- La létalité n'est pas un filtre : un tour mortel paie son coût de mort dans `s` (poids `survival` × chance de mort × ma vie). Un plan « lethal » reste dans le faisceau et perd, ou non, au total.
- Attendre pour tirer au tour suivant est déjà évalué par les tours simulés : ne pas proposer de « terme de préparation » ni de bonus de placement à côté.
- Chance de mort : elle croît avec le rapport exposition / PV de fin de tour (`fateIn`). À bas PV, presque toute case exposée donne une chance proche de 1. Lire `limit` (PV + soin − pertes sûres) avant de juger la prudence.
- Une entrave sans dégât (Tranquillisant, Bazooka au plutonium) est une option du score : seule, ou ajoutée aux tirs d'un groupe raffiné du tour joué (`BeamBind.ts`). Elle vaut le danger qu'elle retire de sa cible sur ma case finale ; sans ce gain, elle n'est pas lancée, même avec des PT laissés. Ce que l'entrave épargne à mes alliés n'est pas compté. L'Altération (vie max) n'est lancée que seule.
- Soins, boucliers et vol de vie de l'ennemi sont simulés (lignes `enemy heal`, `enemy shields`, `enemy life steal`).
- Équipe : les bulbes jouent après leur invocateur, et leurs corps bouchent des chemins (`ChiefExit.ts`). Une décision d'équipe passe par les ordres du chef (`TeamOrders.ts`, `BulbObjectives.ts`), jamais par une règle propre au bulbe.
- Poids de profil et valeurs de `kill` : choix de l'éleveur. Toute valeur se mesure ; aucun seuil hors du score. Une faille dit où le modèle se trompe (prévision, terme mal estimé), pas « baisse tel poids ».
- Version « build » (46.1, 46.2…) : profils ou répliques seulement, même logique que le numéro principal (46). La logique change avec le numéro principal.

## Lire une ligne du journal

- `[History] T<n> TP u/d MP u/d dealt x taken y | actions` : ce que le tour a fait. `taken` : PV perdus depuis la fin de mon tour précédent, nets des soins reçus. La perte qui suit la décision du tour n se lit donc sur `[History] T<n+1>`.
- `[Book] beam <total>: [tour 1] [tour 2] [tour 3]` : une suite gardée (`BEAM_WIDTH`, 5 au plus) et son total, crédits compris (`beyond`, `next summon`, `ally heal`). Dans chaque crochet : cases `tir>finale`, combo, `dmg`, `heal`, `danger`, `s` (score d'étape), `lethal <p>` (chance de mort, déjà payée dans `s`), `won`, `win|kill <p>`.
- `[Book] chosen: [tour 1]` : le tour 1 de la meilleure suite. Son total : la meilleure ligne `beam` qui commence par ce crochet (en tête du faisceau, sauf plan laser refusé : `beam rank k`).
- `[Book] unchosen with more damage: [plan] reason: …` : le meilleur plan non retenu qui infligeait plus. Motif : `chain total a < b` (total de sa meilleure suite, puis celui du retenu) ou `not kept in the beam (step score …; chosen: …)` (il n'ouvre aucune suite gardée).
- Dans ce motif, `lethal, death chance p (danger d >= limit l)` décrit le plan, **pas** ce qui l'a écarté. Ce qui l'a écarté est le comparatif du même motif (`chain total …` ou `not kept in the beam`).
- `[Book] danger by enemy at <case>: <ennemi> <part>; danger d, exposed e, loss l` : danger et perte attendue sur la case finale retenue. On compare le subi (`taken` du tour suivant) à ce danger, jamais à `[Threat] danger max`.
- `[Threat] N/M cells, danger max X min Y, safest (x,y)` : carte du tour, N cases lues sur M atteignables ; max et min portent sur **toute la carte**, pas sur la case jouée.
- `[Reachable] me:N (P MP), ally#id:…, enemy#id:…` : cases atteignables par entité, ce tour.
- `[Book] turn-2 forecast of turn T at cell C: predicted p, actual a, error a − p (…: none)` : danger prévu au tour T pour le tour 2 simulé, relu sur la carte réelle. Seule une ligne à `none` compare des grandeurs de même nature.
- `[Book] enemy heal per simulated turn`, `[Book] enemy shields by turn`, `[Book] enemy life steal` : soin, boucliers et vol de vie adverses que le faisceau a simulés.
- `[Book] allies block: N of M cells (#id …)` : cases de ma zone que mes alliés occupent. `[Book] route: turn 2 via <cases> dmg x; …` : route du tour 2 que le chef publie à ses bulbes. `[Bulb] exit: chief #id turn-2 route …` : la case de départ ou finale du bulbe est sur cette route.
- `[Book] profile weights attack 1.3, …: depth N, 5 plans, …[, cut: <cause>]` : poids du profil et profondeur atteinte ; `lead x0.54` : le danger coûte 0,54 de son prix (approche voulue : avance, vie égale ou camp passif). `SEARCH CUT`, `COUPURE [livre]` : recherche écourtée pour tenir le budget (normal) ; `COUPURE [jeu]` : tour coupé par le jeu (à corriger).
- `BORNE [carte de danger]` : la carte ignore des armes ou des puces de boost ennemies en trop. Ce n'est pas un manque d'opérations.
- `, duel +n (accept a, risk xr)` sur cette ligne : duel constaté (`BookStandoff.ts`) ; limite létale × a, danger d'une étape qui inflige au prix × r ; une étape sans dégâts paie son danger entier, même à `risk x0`.
- Tours des bulbes : journal réduit (`[Team] bulb`, `[Team] objective`, `[Book] chosen`, `[Book] later aids`, `[Bulb] exit`), écrit après le `[History]` de leur invocateur.

## Ce que le journal ne dit pas

- PV de chaque camp, positions, auteur d'un coup : dans `fight.json` (actions 5 mort, 9 invocation, 10 déplacement, 12 puce dont le saut, 101 perte, 103 soin).
- Cases atteignables sans mes bulbes : à recalculer sur la carte (chemins avec et sans eux).

## Avant de conclure

- Une faille sur une décision cite la ligne qui a décidé : total `beam` du retenu face à l'écarté, danger de la case finale face au subi, PV du moment.
- Juger une décision par la suite réelle du combat (PV, dégâts des tours suivants), jamais par le seul fait que le combat est perdu.
- Mesurer la fréquence sur les archives de la version avant de parler d'un défaut, et chercher si un ticket est déjà ouvert sur le sujet.
