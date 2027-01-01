# Observation du tour, faisceau et exécution

Ce document suit un tour de l'IA dans l'ordre où il se déroule : observer, chercher un plan, choisir, exécuter. Pour chaque moment, il donne les lignes que l'IA écrit au journal du combat et la façon de les lire. Le code de départ est `src/Brain/BookTurn.ts`, lancé par chaque fichier de `src/Main/`.

Les règles, les seuils et le vocabulaire (tour joué, tour simulé, étape, danger, perte attendue…) sont dans `docs/strategies.md`. Ce document y renvoie par le titre de la section, entre guillemets.

## 1. Observation du tour

### Ce qui est observé

`observeTurn` (`src/Brain/TurnObservation.ts`) s'exécute au début du tour, avant toute décision. Chaque étape est protégée : une erreur est écrite au journal et le tour continue.

1. **Ennemis.** Un ennemi vu pour la première fois est identifié : nom, niveau, PV max, armes et puces. À chaque tour, la mémoire (`EnemyMemory.ts`) note ce qu'il vient de montrer : les items utilisés, son déplacement, et les PV qu'il m'a pris. Le détail est dans « Mémoire de l'adversaire ».
2. **Coffres.** Les coffres vivants sont suivis à part. Voir « Coffres ».
3. **Cases atteignables.** Les miennes avec mes PM du tour ; celles de chaque allié et de chaque ennemi avec les PM de son prochain tour.
4. **Carte de danger.** Pour chaque case que je peux atteindre, les dégâts que les ennemis pourraient m'y infliger à leur prochain tour. En équipe et en guerre, un ennemi n'y compte que si j'y suis l'une de ses deux cibles les plus proches, ou le plus fragile des nôtres à sa portée ; en battle royale, l'un de ses deux poireaux les plus proches. Le soigneur du tournoi d'IA compte tous les ennemis.
5. **Tours passifs.** L'IA compte les tours de suite où je n'ai infligé aucun dégât.
6. **Historique.** L'IA ouvre la ligne `[History]` du tour, qui notera chaque action réellement faite.

Si les cases atteignables ou la carte de danger sont absentes, le livre ne joue pas ce tour-là : le repli gelé prend la main. Si la carte de danger est seulement incomplète, le livre joue avec une estimation prudente des cases non lues (« Carte de danger », garde-fous).

### Comment le journal est écrit

- Toute ligne passe par `log(texte, contexte)` (`src/Toolbox/Logger.ts`). Un contexte coupé n'écrit rien et ne coûte rien.
- Les contextes sont : `movement`, `strategy`, `combat`, `weapon`, `armor`, `chip`, `planning`, `memory`, `reachable`, `threat`, `operations`, `speech`, `error`, `system`, `debug`, `team_message`, et trois contextes d'affichage de zones (`accessible_zone`, `danger_zone`, `target_zone`).
- Tous sont actifs, sauf les trois affichages de zones, qui coûtent cher. Ils se rallument dans le profil : `.showAccessibleZone()`, `.showDangerZone()`, `.showTargetZone()`. `.showTeamMessages(false)` coupe `team_message`.
- Les erreurs sortent en rouge et les messages d'équipe en vert foncé.
- **Lignes essentielles.** Certaines lignes sont toujours écrites, même quand le journal est réduit : les erreurs, `[Book] chosen`, `[Book] later aids`, `[Guard] …`, `[Team] bulb #…`, `[Team] objective #…`, `[Bulb] exit`, `[Bulb] … ops`, `[Plant] … awakening`, `[History]`, `=== KASSBI BOOK TURN END ===`, `Operations:` et `[Book] fight end`.
- **Tour d'un bulbe.** Seules les lignes essentielles sortent.
- **Quota du jeu.** Le jeu garde 500 000 caractères de journal par éleveur et par combat, puis plus rien. Chaque poireau prend sa part de ce quota. Une ligne ordinaire n'est écrite que si elle laisse assez de place pour les lignes essentielles des tours restants.

### Lignes de l'observation

| Ligne | Contexte | Sens |
|---|---|---|
| `[EnemyMemory] Identified <nom> (#id) lvl, PV, armes, puces` | memory | Première apparition d'un ennemi. |
| `[EnemyMemory] <nom> observed: ...` | memory | Une arme ou une puce vue pour la première fois. |
| `[EnemyMemory] <nom> stance <posture> over <n> turns (…), advance <a>, kept <k>/<n> <p>` | memory | Comportement de l'ennemi. `advance` : cases gagnées vers moi en moyenne sur ses 2 derniers tours. `kept` : nombre de fois où il a reculé quand je me suis approché, et la chance `p` qu'il le refasse. |
| `[EnemyMemory] <nom> hit N with X (source)` | memory | Coup reçu. La source dit si l'item est certain ou supposé (`inferred`). |
| `[EnemyMemory] <nom> may have hit me (...)` | memory | Cet ennemi devient suspect : j'ai perdu des PV sans auteur certain, et il avait de quoi me frapper. |
| `[EnemyMemory] loss <n> explained by <nom> #<id> (<arme>): no other enemy becomes suspect` | memory | La perte s'explique par l'arme d'un ennemi à portée : personne d'autre ne devient suspect. |
| `[EnemyMemory] losses since my turn: <n> HP (old poison <p>[, healed <h>]); <nom> #<id> announced <x> share <s> fraction <f>, ...` | memory | PV perdus pendant la phase adverse. Pour chaque ennemi : le danger qu'il représentait (`announced`), la part de la perte qui lui revient (`share`) et sa fraction apprise (`fraction`). |
| `[Team] aid share #<id>: guard <g> (…), damage <d> (…), tp <t> (…)` | memory | Part des aides reçues qui m'ont vraiment servi (« Part servie »). |
| `[Reachable] me:<n> (<PM> MP), ally#<id>:<n> (...), enemy#<id>:<n> (...)` | reachable | Nombre de cases atteignables par entité. Un `+` après le nombre : la liste est tronquée. |
| `[Threat] N/M cells, danger max, min, safest, ...` | threat | Résumé de la carte de danger. `TRUNCATED` : carte incomplète. `[Threat] unavailable` : pas de carte. `[Threat] aimed at me: k/n` : en équipe, en guerre, en combat d'éleveur et en battle royale, seuls k ennemis sur n me visent et comptent ; `per cell` : sur une case à ma portée. `cores cap: k/n` : un ennemi compté par cœur. |
| `[Observe] ops: memory <a>, reachable <b>, threat <c>` | operations | Coût de l'observation en opérations. |

## 2. Recherche du plan par le faisceau

Le faisceau est une recherche qui, à chaque tour imaginé, ne garde que les 5 meilleures suites d'actions au lieu de toutes les explorer. Le code est dans `BookPlanner.ts` (préparation), `BookBeam.ts` et ses modules `Beam*.ts` (recherche), `BookObjective.ts` (score) et `CombatBook.ts` (table de combos).

### Préparation

- **Conditions.** Le livre joue s'il y a un ennemi vivant, si les cases atteignables et la carte de danger sont à jour, et s'il reste assez d'opérations. Sinon il rend la main au repli gelé et le journal écrit `[Book] no beam: <cause>`.
- **Cibles.** La liste vient de `livingTargets` (« Cibles et invocations ennemies »). Au-delà de 4 cibles, le livre garde les plus dangereuses ; le journal écrit `[Book] targets beyond 4: kept …; danger sources only: …`.
- **Alliés.** Le livre note les poireaux alliés qu'il peut soigner, booster ou protéger, et les amis qu'un de mes coups de zone pourrait toucher (`[Book] friends in my zone shots`).
- **Ordre du chef.** L'ordre ne restreint pas les cibles du livre. Il donne seulement un objectif pour le tour (« Équipe et bulbes »).
- **État de départ.** Ma case, mes PV, PT, PM, recharges, boosts et entraves en cours ; pour chaque ennemi, sa case, ses PV, ses boucliers et le poison que je lui ai posé ; mes bulbes vivants.
- **Table de combos.** Pour une distance, une ligne de vue, un alignement et un nombre de PT donnés, la table donne le meilleur enchaînement d'armes et de puces, et ses dégâts une fois les boucliers de la cible retirés. Elle est calculée une fois, puis le faisceau la lit au lieu de recalculer chaque tir.

### Un tour imaginé, pas à pas

Pour chaque tour (le tour joué, puis les deux tours simulés), et à partir de chaque suite gardée, le faisceau fait cinq choses.

1. **Lister les candidats.** Un candidat est un trio : une case que je peux atteindre, un ennemi, une variante de boost (aucun boost, force, PT, agilité, PM…). Le combo de tirs est lu dans la table.
   S'y ajoutent les candidats sans tir, les aides à un allié, la suite sur une seconde cible et, au tour joué, le saut, l'Inversion et la réduction d'effets (« Candidats et combos »). Une cible que son poison tue déjà avant son tour n'ouvre pas de suite.
2. **Évaluer chaque candidat** (`stepOf`). L'IA calcule ses dégâts utiles, la chance de tuer, le danger de la case finale (sans la part des ennemis tués), ce que mes boucliers en retirent, et s'il s'agit d'un tour mortel.
3. **Noter.** Le score est la somme des termes, chacun multiplié par son poids (« Score et poids »).
4. **Compléter les meilleurs** (raffinement). Les candidats sont regroupés par ensemble d'actions : même cible, même combo, même boost. Pour les 12 meilleurs groupes, l'IA cherche la meilleure case de repli après le tir, le meilleur soin ou bouclier, et la meilleure invocation. Au tour joué, elle essaie aussi d'ajouter au combo chaque puce ou arme d'entrave sans dégât, gardée si l'étape y gagne.
5. **Sélectionner.** Les 5 meilleurs sont gardés, en prenant d'abord le meilleur de chaque groupe. Ainsi, un plan qui investit dans un boost n'est pas éliminé avant d'avoir pu rapporter. Au tour joué, l'éclaireur et le second repli sont gardés en plus (« Candidats et combos »).

### Passage au tour suivant

Pour chaque candidat gardé, l'IA calcule l'état dans lequel commencerait le tour suivant.

- **Moi.** Mes PT et PM complets. Mes PV, diminués de la perte attendue et des pertes sûres, augmentés de mes soins. Mes recharges et mes boosts restants.
- **Les ennemis.** Leurs PV après mes coups et mon poison, leurs entraves, leurs boucliers. Chacun avance, se soigne et vole de la vie selon les hypothèses de « Tours simulés ».
- **Mes bulbes.** Ceux qui sont sur le terrain jouent un tour simplifié juste après moi.
- **Le danger aux tours simulés.** Un ennemi que la simulation a déplacé menace ma case selon ce qu'il peut faire depuis sa nouvelle case. Un ennemi resté sur place garde sa part de la carte de danger.

Le score d'une suite additionne les scores de ses tours, pondérés 1, puis 0,6, puis 0,4, chacun multiplié par ma chance d'y arriver vivant. S'y ajoutent la valeur des boosts encore actifs après le dernier tour et celle de la prochaine invocation (« Boosts… » et « Invocation »).

### Profondeur et budget

Les règles sont dans « Profondeur et budget du faisceau ». En résumé : le premier tour est toujours cherché en entier ; les tours 2 et 3 le sont tant que le budget d'opérations le permet. Un niveau interrompu n'est gardé que s'il a traité au moins deux suites complètes. Chaque coupure écrit une ligne rouge.
Les aides à un allié essayées avec un même combo, depuis la même case et sur la même cible, partagent la lecture de ce combo (`stepReaderOf`) : seul le crédit de l'aide est relu pour chacune. Le choix ne change pas, seules des opérations sont épargnées.

Aux tours simulés, une aide sur le combo de son candidat vaut le score de ce candidat plus le crédit de l'aide. Si cette somme reste sous le meilleur de son groupe et sous le dernier candidat gardé, son étape n'est pas construite (`BeamAidBound.ts`). La borne ne sert pas avec une entrave ou un vol de vie dans deux mondes, où la note rapide du candidat diffère de son étape.

### Choix du plan

- **Classement** (`selectNodes`, `BeamRank.ts`). Une suite dont le premier tour gagne le combat passe en tête. Viennent ensuite le score total, puis le moindre danger au premier tour, puis le moins de PT dépensés.
- **Seul le premier tour est joué.** Il est transformé en plan (`toPlan`) : cible, case de tir, armes et nombre de tirs, puces, protections, boosts, case finale, invocation.
- **Contrôle du laser.** Voir « Candidats et combos ». Si le plan est écarté, la suite classée juste après le remplace.
- **Ne rien faire est un plan.** Un premier tour sans action est exécuté comme un autre. Le repli gelé ne joue que si le faisceau ne rend aucun plan.

### Lignes de la recherche

Contexte `planning`, sauf mention.

- **Début du tour.** `=== KASSBI BOOK TURN START ===`. Au premier tour du combat : `Version : <numéro> (<commit>) — <phrase de la version>`, puis `Profil <IA> : attack offensif, kill normal, …`, qui donne chaque poids par son niveau nommé.
- **Profil qui change.** `[Profile] situation <noms>: <poids> a -> b` quand une situation change un poids. `[Profile] imposed leek: role <rôle>` en tournoi d'IA ; au tour 1 hors équipe, `[Teams] reading: … fragile <nom>` dit qui est notre poireau le plus fragile. `[Colossus] hunters' mode: …` contre un colosse.
- **`[Book] profile <poids>: depth N, <n> plans, <n> work units[, cut: <cause>][, skipped <niveau>: <raison>][, duel +…][, lead x0.54]`.** Résumé de la recherche. `depth` : nombre de tours imaginés. `cut` : cause d'une coupure. `skipped` : pourquoi un niveau n'a pas été ouvert. `lead x…` : le prix de mes PV perdus est multiplié par ce facteur (« Avance », « Camp passif », « Ennemis inertes »).
- **`[Book] beam <score>: [<étape>][<étape>][<étape>]`.** Une ligne par suite gardée. Chaque étape entre crochets se lit ainsi : `case de tir>case finale`, le combo, `dmg` (dégâts), `heal` (soin), `danger` (danger de la case finale), `s` (score de l'étape). Marqueurs possibles :

| Marqueur | Sens |
|---|---|
| `won` | L'étape gagne le combat à coup sûr. |
| `win <p>` / `kill <p>` | L'étape tue le dernier ennemi, ou un autre ennemi, avec la chance `p`. |
| `lethal <p>` | Tour mortel : chance `p` d'y mourir. Son coût est déjà dans le score. |
| `poison <n>` | Poison déjà posé sur moi qui tombera avant mon prochain tour. |
| `allies <PV> (-<prix>)` | PV que mes coups de zone retirent à mes amis, et ce que cela coûte au score. |
| `team <v>` | Ce que la mise à mort épargne à mes alliés. |
| `return <n>` | Dégâts renvoyés par un renvoi de dégâts. |
| `keep #<id> <p>:<b>` | Chance `p` que cet ennemi garde sa distance, et score de l'étape dans ce cas. |
| `bulb now <v>` | Valeur du bulbe invoqué, relue sur les tours simulés. |
| `beyond <b>` | Valeur des boosts encore actifs après le dernier tour imaginé. |
| `next summon <n>` | Valeur de la prochaine invocation. |
| `ally heal <PV>` | PV que mes alliés soigneurs devraient me rendre. |

- **`[Book] chosen: ...`.** Le plan retenu, avec les mêmes marqueurs.
- **Écriture d'un combo.** `flash*` : puce de zone lancée sur une case voisine de la cible ; `grenade_launcher*` : arme de zone tirée sur une case voisine. `flame+spark>#2 puis magnum>#3` : plan avec suite sur une seconde cible. `boost:covetousness(+2)` : boost visé et son gain. `leap:<puce>@<départ>><arrivée>` : saut. `swap:<puce>@<C>><X>` : Inversion. `release:<puce>>#<id>` : réduction d'effets.
- **Invocation dans le plan.** `summon:<puce>@<case> bulb <total> (<tours> x <valeur par tour>: heal <soin>, boost <protéine>, pebble <caillou>, decoy <leurre>)` (« Invocation »).
- **Aide à un allié dans le plan.** `ally <heal|boost|protect>:<puce>>#<allié> <valeur>[ x<part servie>]`. `[Book] later aids: T+<k> <aide>` donne les aides prévues aux tours simulés.
- **`[Book] danger by enemy at <case>: <nom> #<id> <leek|summon> <part>, ...; danger <d>, exposed <e>, loss <l>`.** Juste après `[Book] chosen`. La part de chaque ennemi dans le danger de ma case finale, puis le danger total, le danger après mes boucliers (`exposed`) et la perte attendue (`loss`).
- **`[Book] unchosen with more damage: ...`.** Le meilleur plan non retenu qui infligeait plus de dégâts, et la raison de son rejet. `chain total <écarté> < <choisi>` : son score total était plus bas. `not kept in the beam` : il n'a pas passé la sélection. `none` : aucun plan n'infligeait plus.
- **`[Book] scout: [<étape>] progress <p> exposed <e>; chain total <t> (chosen <c>)`.** Le sort de l'éclaireur. `dropped at level <n>` : il a été éliminé à ce niveau.
- **`[Book] retreat exit: chosen <case> … ; retreat <case> …`.** Le tour joué a pris le second repli ; la ligne compare les deux cases.
- **`[Book] release kept|rejected: …`.** La réduction d'effets a été retenue ou non, et son gain.
- **`[Book] summon: <puce>: best candidate [...], in beam N/M; my bulbs N, team slots N`.** La meilleure invocation possible ce tour, ou la raison pour laquelle elle ne l'était pas : `cooldown N`, `used (once per fight)`, `tp N < cost N`, `team summons at the limit (8)`, `not modeled`.
- **`[Book] fight end: turn <t>/<max>, …; last turn win chance <p>`.** Écrite quand la recherche atteint le dernier tour du combat.
- **Ce que le livre suppose des ennemis.** `[Book] enemy shields by turn` (leurs boucliers à chaque tour imaginé), `[Book] enemy heal per simulated turn` (leur soin), `[Book] enemy life steal` (leur vol de vie), `[Book] enemy bulbs` (bulbes de soutien et invocations non visées), `[Book] idle enemies` (ennemis inertes).
- **Marche.** `[Book] walk zones: fire>#1 112.9 at 5, heal:bandage>#0 102.0 at 13, group>#3 436.5 at 0, …` : les zones vers lesquelles je marche, leur valeur et leur distance en pas ; `group` : près d'un allié. `[Book] support walk` : les alliés à soigner. `[Book] ally healers` : les alliés qui peuvent me soigner. `[Book] allies block` : les cases que mes alliés me bouchent.
  Une zone de tir compte aussi les cases d'où une arme ou une puce de zone touche l'ennemi par sa zone, tant que les zones de tir de la recherche ont coûté moins de 3 % du maximum d'opérations (`WALK_SPLASH_SHARE`) ; au-delà, seulement les tirs directs.
- **`[Book] route: turn 2 via <cases> dmg <d>; …`.** La route de mon prochain tour, publiée pour que mes bulbes ne la bouchent pas.
- **`[Book] turn-2 forecast of turn <T> at cell <case>: predicted <p>, actual <a>, error <e>`.** Compare le danger que le livre prévoyait au tour précédent avec le danger réel de ce tour. Aucune décision ne la lit ; elle sert à juger la qualité des tours simulés.
- **`[Book] cut threat map: <lues>/<zone> cells read; …`.** La carte de danger était incomplète et le livre a joué quand même. `N of them at the sum of their aimers' strongest parts` : N cases non lues valent la somme des plus fortes parts lues des ennemis qui les visent. Dans la coupure de la carte, `sans_tireur=N` : N cases lues sans calcul, aucun ennemi ne m'y vise.

Coût en opérations (contexte `operations`) :

- **`[Book] ops: prepare ..., beam ..., levels 1:1n/96000 (…) 2:5n/437000! (...), tables 3`.** Opérations de la préparation et de la recherche, puis par niveau : `niveau:suites développées n/opérations`. Un `!` signale un niveau coupé par le budget.
- **Détail d'un niveau**, entre parenthèses dans la même ligne : lister les candidats (`cand`), regrouper et chercher le repli (`retreat`), soin et bouclier (`support`), invocation (`summon`), le reste (`rest`), et le nombre d'appels à la ligne de vue (`LoS`).
- **`[Book] planning ops: <n>, plan <found|none>`.** Coût de toute la planification du tour et son issue. `[Book] skipped: …; plan B` : le livre a été sauté faute d'opérations (jamais en tournoi d'IA).
- **`[Guard] search at <n> ops, guard ceiling <c>`** puis `[Guard] level <k> at <n> ops`. Repères de la garde de temps. Quand le jeu coupe un tour, la dernière de ces lignes dit où en était la recherche. `[Guard] context reloaded at turn <t>` : le jeu a coupé un tour précédent, et la garde est abaissée jusqu'à la fin du combat.
- **Coupures.** Une ligne rouge en clair, `COUPURE [origine] : <raison> — N opérations utilisées sur M permises ; <détail>`, puis la ligne technique `SEARCH CUT [origine] cause=... ops=...`. `COUPURE [jeu]` au tour suivant : c'est le jeu qui a coupé le tour.
- **Bornes.** Quand la carte de danger ignore des armes ou des puces de boost ennemies en trop, la ligne en clair commence par `BORNE [carte de danger]`. C'est une borne de structure, pas un manque d'opérations.

## 3. Exécution du plan

`executeTacticalPlan` (`TacticalExecution.ts`) joue le plan retenu. Avant la première action, il écrit le plan complet : `[Tactical] plan before execution {...}`. Chaque action est écrite juste avant d'être faite : `[Tactical] phase before action {...}`.

Ordre des actions :

1. Le boost de PM, s'il y en a un.
2. Le déplacement vers la case de tir. Avec un saut : marche jusqu'à la case de départ du saut, saut, puis fin de l'approche.
3. Les boosts : PT d'abord, puis force et agilité, qui servent aux actions suivantes.
4. Les protections (soin, bouclier), puis le soin ou le boost d'un allié, puis l'Inversion si le plan en a une.
5. Le changement d'arme, au prix de 1 PT.
6. Les puces offensives, la réduction d'effets en premier.
7. Les tirs d'arme. Avec deux armes : les tirs de la première, le changement d'arme, les tirs de la seconde. Une arme de zone visée à côté de la cible tire sur sa case (`useWeaponOnCell`), après avoir revérifié que la zone contient la cible et ni moi, ni un allié, ni un coffre ; le journal écrit la case dans `aim` et `cell`. Puis la suite sur une seconde cible, si le plan en a une.
8. Le déplacement final vers la case de repli.
9. L'invocation, en dernier : le bulbe ne bouche ainsi ni ma ligne de vue ni mon chemin. Le journal écrit `[Tactical] summon: <puce> on (x,y) -> <code>, …, name "<nom du bulbe>"`.

Garde-fous :

- Avant chaque action, le jeu est interrogé : puce prête, PT suffisants, cible à portée, ligne de vue. Un refus annule cette action seulement ; le journal écrit `execution: ...` et le reste du plan continue.
- Le plan entier s'arrête dans quatre cas : le boost de PM échoue, la case de tir n'est pas atteinte, le saut échoue, ou l'Inversion n'échange pas les places. Les cases prévues ne seraient plus les bonnes.
- Si les ennemis ne sont plus là où le plan les attendait, le plan est abandonné ou le déplacement final annulé.
- **Suite sur une seconde cible.** Si la première cible est morte, la suite vise la seconde : `[Tactical] follow-up: #A dead, actions on #B`. Si elle a survécu, la suite continue de la viser, item par item, quand le jeu l'accepte.
- L'exécution s'arrête quand il ne reste presque plus d'opérations (« Budgets d'opérations », garde d'exécution).
- Aucun second plan n'est cherché après une dépense de PT.

### Fin du tour

Après le plan, dans l'ordre :

1. L'arme d'ouverture est équipée si besoin (« Chaîne de décision »).
2. Mes PV de fin de tour sont enregistrés. Ils serviront, au tour suivant, à mesurer ce que les ennemis m'ont pris.
3. La ligne `[History] T<tour> TP <utilisés>/<dispo> MP <utilisés>/<dispo> dealt <n> taken <n> passive <n> | <action>:<résultat>:<dégâts>` est fermée. Elle dit ce que le tour a réellement fait. Un `-` veut dire « dégâts non mesurables », un `?` « appel sans retour ».
4. Les paroles.
5. Si je suis le chef, j'envoie l'ordre de l'équipe : `[Team] orders`.
6. Je publie la route de mon prochain tour pour mes bulbes.
7. `Operations: utilisées/max (pourcentage)` : le coût du tour. C'est la toute dernière ligne du tour d'un poireau.

### Le tour en équipe

- **Élection du chef.** Elle a lieu au tout début du tour, avant l'observation, sans message : chaque poireau applique la même règle et trouve le même chef (« Équipe et bulbes »).
- **Profils.** Après l'observation, je lis les annonces de mes alliés. Après la recherche et avant l'exécution, j'envoie mes poids et les dégâts que je prévois. Une annonce nouvelle est écrite : `[Team] profile of #<auteur> announced: attack 1, kill 0.5, …`.
- **Suiveur.** Un poireau qui n'est pas le chef lit l'ordre du chef et en tire son objectif du tour. Le journal écrit les messages reçus (`[Team] message from #<auteur> type <type>: <paramètres>`), la perte que le chef annonce (`[Team] leader loss: expected <reste> …`), puis l'objectif.
- **Objectif.** `[Team] objective #<moi>: <heal|boost>:<puce> #<allié> | attack #<cible> value <v>`. `none (no order)` : pas d'ordre du chef. `none (no value)` : aucune action ne vaut quelque chose.
- **Autres lignes d'équipe.** `[Team] succession` : le chef est mort, un autre lui succède. `[Team] stance assault (leader #<id>): defense <a> -> <b>` : nous sommes en surnombre. `[Team] guard: base #<id> (…): <actions>` : un suiveur garde la base. `orders: focus #<id> (base defense)` : la cible est l'agresseur de notre tourelle.

### Le tour d'un bulbe

Le tour d'un bulbe (`Team/BulbTurn.ts`) s'exécute dans le programme de son invocateur, juste après lui. À chaque tour :

1. Le bulbe observe l'état réel : ses cases atteignables et sa propre carte de danger. Il ne tient ni mémoire des coups, ni historique.
2. Il lit l'ordre du chef et en tire son objectif.
3. Il regarde la route et la sortie de son invocateur, pour ne pas les boucher.
4. Il joue le livre avec les poids des bulbes, puis exécute son plan. Un plan vide le laisse immobile.

Lignes d'un tour de bulbe :

- `[Team] bulb #<id>: leader #<chef>, focus #<cible désignée|none>`, puis `[Team] objective` et `[Book] chosen`.
- `[Bulb] exit: final cell <c> closes the best exit of chief #<id>: … loss <a> -> … loss <b> (+<n> HP)` : la case finale du bulbe gêne la retraite de son invocateur, et de combien.
- `[Bulb] exit: chief #<id> turn-2 route <cases> dmg <d>, …` : la case du bulbe est sur la route de son invocateur.
- `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>` : opérations au début et à la fin du tour du bulbe. Le bulbe partage le compteur d'opérations de son invocateur : `E` est donc déjà élevé quand il commence. Le début de cette ligne, jusqu'à `(<p> %)`, est lu par le résumé des combats : ne pas le changer.
- `[Plant] #<id> awakening: <lancers>` (essentielle) : réveil d'une plante pendant le tour d'une autre entité, ses puces lancées sans recherche (`nothing` : aucune).

### Mémoires entre combats

Les hooks du jeu (`Hook/hooks.ts`) écrivent : au premier tour, `[Foes] …` (ce que nous savons de cet adversaire) et `[Results] …` (nos résultats dans ce genre de combat) ; à la fin du combat, `[Bilan] résultat | genre | tour | vie | profil | …`.

## 4. Lire un tour dans un journal

Ces lignes sont celles que lit `npm run fights:summary -- --fight <id> --turns` (`scripts/fights/summary.mjs`). Exemple abrégé, avec à droite ce que dit chaque ligne :

```
[Threat] 47/47 cells, danger max 249.3 min 0.0 ...          la carte de danger est complète
[Book] profile weights attack 1, ...: depth 1, 5 plans      un seul tour imaginé, 5 suites gardées
[Book] beam 79.5: [340>340 flame+flash+spark dmg 204.1 heal 0.0 danger 249.3 s 79.5]
[Book] chosen: [340>340 flame+flash+spark ...]              le plan retenu
[Book] danger by enemy at 340: ... #1 leek 249.3; ...       qui menace ma case finale
[Tactical] phase before action {"phase":"approach",...}     je me déplace
[Tactical] phase before action {"phase":"offensive chip","chip":"flame",...}
[History] T2 TP 10/10 MP 4/5 dealt 186 taken 0 ...          ce qui s'est vraiment passé
```

Ce tour a été cherché sur un seul tour (`depth 1`) : les tours suivants n'ont pas été simulés. Pour juger une décision à partir de ces lignes, voir `docs/avant-de-juger.md`.
