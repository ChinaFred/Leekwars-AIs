---
id: "301"
titre: "Le chef ne calcule plus de plan complet pour un poireau allié"
couloir: EQP
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [02]
parallele_avec_precedente: oui
etat: a-faire
---
# 301 · Le chef ne calcule plus de plan complet pour un poireau allié

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (207) | Oui : premier du couloir EQP, indépendant des couloirs FSC et ENN. |
| Dépend de | 02 |
| Débloque | 302 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le plan complet que le chef calcule pour un poireau allié ne lui apprend rien (mêmes données visibles, même livre), est périmé dès qu'un ennemi joue entre eux (toujours le cas en N contre N), et coûte au chef 0,25 à 0,45 M d'opérations plus une réserve de 20 %. Combat réel 55086002 : aucun des plans reçus par Poireautecteur n'a été exécuté tel quel. Chaque poireau cherche lui-même, sur l'état réel de son tour. Les bulbes gardent le plan du chef jusqu'à la fiche 304.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité majeure, effort L

Source : vérification « equipe-protocole », verdict 9 ; constats d'audit : equipe-communication-8.

**Ce qui est établi.** Le plan complet calculé par le chef n'apporte à l'allié aucune information qu'il n'a pas : mêmes données visibles, même livre, mêmes valeurs. Il ne coordonne rien (plans indépendants sur le même état, pas d'ordre de jeu) et coûte au chef 0,25 à 0,45 M ops par allié et par tour, plus la réserve.

**Ampleur.** Mesuré : 11,6 % et 27,6 % des opérations du chef dans les 2 combats à plans ; réserve : 15 tours de Kassbi sur 785 à 3 M dépassent 75 % du total (1,9 %, mon recomptage ; l'auditeur écrivait 1 sur 631 et 4 sur 785 pour la seule recherche). Bénéfice mesuré des plans : aucun ; 1 plan sur 27 refusé, 1 sur 26 joué sur un état périmé.

### Constat 2 — confirmé, gravité majeure, effort M

Source : vérification « equipe-protocole », verdict 4 ; constats d'audit : equipe-communication-3.

**Ce qui est établi.** `bindPlan` (TeamPlans.ts:284-370) accepte un plan dont l'état a changé. Il vérifie : même tour ; ma case = case d'origine ; chaque ennemi LISTÉ dans le plan vivant et à sa case ; cible (et cible de la suite) vivante ; PT et PM suffisants ; puces présentes et prêtes ; armes présentes ; allié soutenu vivant ; cases visées, de tir et finale existantes. Il ne vérifie pas : mes PV et mes effets ; PV, boucliers et effets des ennemis ; un ennemi absent de la liste (invocation apparue) ; la position des alliés (case de tir, case finale, ligne de vue) ; la ligne de vue ; le score et le danger, recopiés tels quels.

**Ampleur.** Poireau suiveur : aucun combat réel (0 ligne « role: follower »). Déduit : l'ennemi se déplace dans 64,9 % de ses tours (3 441 sur 5 300, 443 combats, mon recomptage ; l'auditeur donnait 63,9 % sur 191 combats), donc au plus 35 % environ des plans passent le contrôle « enemies moved » en 2 contre 2, et ceux qui passent sont joués sur un état où l'ennemi a pu frapper, se soigner ou se protéger. Bulbes : 1 plan sur 26 joué sur un état périmé (mesuré).

### Constat 3 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 3 ; constats d'audit : equipe-communication-2.

**Ce qui est établi.** Les plans des alliés sont calculés un par un sur le même état (TeamPlans.ts:207-260) : ni la case finale ni la ligne de vue d'un allié déjà planifié ne sont retirées pour le suivant. Un plan du chef arrêté avant toute action (« shot cell blocked », puce refusée) n'a aucun repli : le tour de l'allié s'arrête (BulbTurn.ts:37-40, BookTurn.ts:85-103).

**Ampleur.** Mesuré en combat réel : 1 tour de bulbe perdu sur 26 plans exécutés, et sur 1 des 3 manches où deux plans ont été exécutés (55084979 manche 12, 55084891 manches 10 et 14). Même case : 0 cas réel ; 5 à 9 % des manches à deux alliés dans un balayage synthétique à obstacles (reproduit par script, monde de test avec des bulbes armés, pas l'équipement réel).

### Constat 4 — confirmé, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 1 ; constats d'audit : equipe-communication-1, livre-preparation-3.

**Ce qui est établi.** Quand le chef calcule le plan d'un allié, l'état de départ du livre lit `chip.currentCooldown` (BookPlanner.ts:208, et TeamOrders.ts:154 pour focusInReach), qui est la recharge de l'entité QUI JOUE, donc celle du chef, pas celle de l'allié. La bonne lecture existe (`chip.currentCooldownOf(entité)`) et le dépôt l'utilise déjà pour les bulbes simulés (BookSummon.ts:139).

**Ampleur.** Mesuré : 1 plan refusé sur 27 envoyés (2 combats, 49 lignes « leader plan » : 26 exécutés, 22 sans plan, 1 « chip not ready ») ; coût du plan perdu 0,25 à 0,45 M ops du chef (mesuré). Cas B (plan appauvri exécuté tel quel) : mécanisme certain (lecture + sonde), aucune perte prouvée dans les journaux (aux tours 4, 5, 6, 8, 9 et 10 de 55084979 la protéine du chef était en recharge et celle du bulbe prête, mais le chef était déjà boosté ou hors de portée : non concluant). Supposé pour un poireau suiveur : aucun combat.

### Constat 5 — confirmé, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 2 ; constats d'audit : faisceau-15, carte-danger-8, livre-preparation-3.

**Ce qui est établi.** Dans un plan calculé par le chef pour un allié, la ligne de vue du faisceau est `Field.lineOfSight(from, to)` à deux arguments (BookPlanner.ts:244) : la case ignorée est celle de l'APPELANT, le chef. Le corps du chef est donc transparent et la case actuelle de l'allié bloque, alors que la carte de danger du même allié, elle, ignore bien l'allié.

**Ampleur.** Reproduit par script ; jamais observé en combat réel : 0 refus de ce type sur les 26 plans exécutés par des bulbes. Les soutiens au chef (protéine, bandage : la case du chef est l'arrivée de la ligne) ne sont touchés que par le faux négatif ; seul le caillou (6 lancers archivés) peut passer « à travers » le chef. Fréquence réelle : supposée faible.

### Constat 6 — confirmé, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 6 ; constats d'audit : equipe-communication-5.

**Ce qui est établi.** Tout allié vivant, même d'un autre éleveur, arme la réserve du chef (AllyPlanReserve.ts:51) ; sans plan calculé la mesure reste nulle et l'amorce de 20 % est reposée à chaque tour (plafond de recherche 75 % au lieu de 95 %) ; tout bulbe allié, même étranger, reçoit un plan calculé et diffusé (TeamPlans.ts:210-219).

**Ampleur.** Combats concernés : 2 sur 443 (55005849 guerre, 54979777 colosse ; la chasse au coffre 54982229 n'a aucun allié). Dans ces combats : perte de 20 points de plafond à chaque tour (reproduit par script), 0,25 à 0,45 M ops par bulbe étranger planifié (coût mesuré d'un plan de bulbe), 2 à 3 messages CUSTOM par tour lus par des IA étrangères (100 ops par message à leur charge, source du moteur). Ces combats précèdent le code d'équipe : effet réel non observé.

### Constat 7 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 7 ; constats d'audit : equipe-communication-6.

**Ce qui est établi.** Sans Kassbi vivant, `electLeader` prend le plus petit id parmi TOUS les poireaux alliés vivants : un poireau d'un autre éleveur peut être « chef ». Nos poireaux deviennent suiveurs d'une IA qui n'envoie rien et restreignent leur livre à l'ennemi le plus proche de cet étranger dès qu'il est touchable.

**Ampleur.** Concerne tout combat à plusieurs éleveurs joué avec Poireautecteur ou le subalterne sans Kassbi, ou après la mort de Kassbi. Aucun combat archivé de ce type (0). Perte par tour concerné : jusqu'au tour entier (reproduit par script).

### Constat 8 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 5 ; constats d'audit : equipe-communication-4.

**Ce qui est établi.** Un suiveur placé AVANT le chef dans l'ordre de jeu lit toujours le plan du tour précédent, que bindPlan refuse (« plan from another turn ») : le chef paie ce plan et la réserve pour rien.

**Ampleur.** Nulle aujourd'hui (déduit des fréquences mesurées) ; 100 % des plans refusés pour un futur poireau à nous de fréquence supérieure à 110 (déduit).

### Constat 9 — confirmé, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 11 ; constats d'audit : equipe-communication-11.

**Ce qui est établi.** `planForAllies` s'exécute avant `recordMyTurnEnd`, `actionHistory.end` et `tellLeekLife` (BookTurn.ts:107-121) : si la limite d'opérations tombe pendant un plan d'allié, la clôture du tour du chef n'a pas lieu.

**Ampleur.** Probabilité faible, supposée : aucun dépassement observé. Conséquence : attribution des dégâts fausse au tour suivant et tour non clos dans l'historique.

### Constat 10 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 10 ; constats d'audit : equipe-communication-10.

**Ce qui est établi.** `Network.getMessages` est à la charge du lecteur (100 ops + 100 par message en boîte + clonage des tableaux) et la boîte est ouverte aux ennemis en écriture (`sendTo`) et en lecture (`getMessages(entité)`) ; un suiveur lit sa boîte 3 à 4 fois par tour.

**Ampleur.** Déduit des coûts officiels : moins de 0,1 % de 3 M en usage normal. Inondation : supposée, non observée ; le message n'est pas copié à l'envoi mais cloné à chaque lecture, donc un gros tableau envoyé 200 fois coûte au lecteur 200 × (1 + taille) par lecture.

## Travail demandé

**Pour le constat 1.** Comparaison sur le code actuel. (1) ACTUELLE : coût chef 0,25 à 0,45 M par allié + carte de l'allié + réserve ; fragile à l'ordre de jeu (valable seulement pour qui joue après le chef dans la même manche sans qu'un ennemi listé bouge) ; elle CRÉE sur-mise à mort et collisions (plans périmés), concentration par filtre dur. (2) INTENTIONS : coût négligeable (sendAll 40 ops, une lecture 100 + 100 par message), robuste à l'ordre si elles sont datées ; mais le contenu demandé (cible, dégâts, case finale, PV) est observable après coup : gain nul pour la manche en cours ; seule une intention pour le tour SUIVANT serait nouvelle, et elle est spéculative (l'ennemi bouge dans 64,9 % de ses tours). (3) AUCUN MESSAGE : coût nul pour le chef, robuste par construction ; sur-mise à mort et collisions impossibles pour les actions déjà jouées puisque chaque entité cherche sur l'état réel ; la concentration ne vient que du score. RECOMMANDATION : (3). Migration la plus courte : étape 1 (2 fichiers), dans Brain/BookTurn.ts ne plus appeler `armAllyPlansReserve`, `planForAllies` ni `followerPlanning`, et dans Team/BulbTurn.ts appeler `planWithBook` sans plan du chef ; étape 2, retirer `focus` et `allyAid` (equipe-communication-7) ; étape 3, corriger le budget des tours de bulbe (constat nouveau) ; étape 4, supprimer le code mort (TeamPlans.ts, AllyPlanReserve.ts, TeamProfiles.ts, TeamOrders.ts, TeamChannel.ts, options `focus` et `allyAid` du livre, `searchReserve`), leurs tests, et mettre à jour docs/strategies.md et docs/observation-et-faisceau.md. Un commit par changement de stratégie.

**Pour le constat 2.** Ne plus exécuter de plan « tel quel » : l'allié cherche lui-même sur l'état réel (equipe-communication-8). La variante « le plan reçu devient une graine du livre » est conforme à la règle d'or mais n'apporte rien : le livre de l'allié retrouve ce candidat seul. Compléter bindPlan par d'autres égalités (PV, boucliers, alliés) grossit le message et ajoute des règles de validité : à écarter.

**Pour le constat 3.** Recommandé : chaque allié cherche lui-même à son tour, sur les positions réelles (equipe-communication-8) : collisions de case et de ligne disparaissent par construction. Si les plans sont gardés, le plus simple est le repli proposé par l'auditeur, étendu : quand `executeTacticalPlan` d'un plan du chef s'interrompt avant sa première action payante (case bloquée ou non atteinte, puce ou tir refusé), relancer le livre de l'allié depuis l'état réel. La réservation de cases « dans l'ordre réel de jeu » est plus lourde et ne couvre pas les lignes de vue : à écarter.

**Pour le constat 4.** Recommandé : ne plus calculer de plan pour un allié (voir equipe-communication-8) : le défaut disparaît. Si les plans du chef sont gardés : dans `viewOf` (TeamPlans.ts), donner à l'allié des puces dont `currentCooldown` vaut `max(0, chip.currentCooldownOf(allié) - 1)` ; sans cette fonction, aucun plan pour cet allié. Précision absente de la proposition : pour une puce à recharge d'ÉQUIPE (invocations : puny_bulb `team_cooldown` vrai), le décompte se fait au changement de manche (state/State.java endTurn -> Team.applyCoolDown), donc pas de « moins 1 » pour un allié qui joue dans la même manche. Ce n'est pas une règle tactique : conforme à la règle d'or.

**Pour le constat 5.** Recommandé : disparaît avec la suppression des plans d'alliés. Si les plans sont gardés : `Field.lineOfSight(from, to, me.id)` à BookPlanner.ts:244 (`me` est la vue de l'entité planifiée). Pour mon propre plan et pour un bulbe qui joue son tour, l'effet est identique à la forme à deux arguments. Conforme à la règle d'or (exactitude du modèle).

**Pour le constat 6.** Sans objet si plans et réserve sont supprimés. Sinon : ne compter que les alliés à nous, `allié.farmerID === Fight.me.farmerID` (objects.js l.344 ; 15 ops ; en combat anonyme le moteur rend null pour un autre éleveur et la vraie valeur pour le nôtre) et, pour un bulbe, celui de son invocateur. Réserve, plans, ordres et profils ne s'adressent qu'à eux.

**Pour le constat 7.** Avec l'architecture recommandée (ni plan ni cible imposée), l'élection ne sert plus qu'au journal : le défaut disparaît. Sinon : élire parmi les poireaux de notre éleveur (`farmerID`) et, sans autre poireau à nous, jouer le livre libre.

**Pour le constat 8.** Sans objet si les plans d'alliés sont supprimés. S'ils sont gardés : ne planifier que pour un allié dont `turnOrder` est supérieur à celui du chef. Ne pas changer la règle d'élection pour cela.

**Pour le constat 9.** Déplacer `recordMyTurnEnd`, `actionHistory.end` et `tellLeekLife` avant le bloc `if (leading)`. Sans objet si `planForAllies` disparaît.

**Pour le constat 10.** Sans objet si plus aucun message n'est lu (architecture recommandée). Sinon : une seule lecture par entité et par tour, mise en cache dans TeamChannel (aucun message ne peut arriver pendant mon propre tour), et aucune lecture pour le seul journal dans un tour de bulbe.

## Tests de régression attendus

- **Constat 1.** Trois tests qui échouent aujourd'hui : monde de 55084891 manche 10 (le second bulbe soigne), monde de v2 (le suiveur frappe l'ennemi non protégé), probe5 (plafond de recherche à 0,95 avec un allié étranger). Combat de validation : A. combat de test Kassbi avec puny_bulb contre un bot soigneur, version actuelle puis migrée : plus de `[Team] plan sent` ni `ops reserve`, `[Book] chosen` à chaque tour de bulbe, aucun `chip unavailable` en tour de bulbe, `Operations:` du chef en baisse de 10 à 28 %, PT utilisés par les bulbes au moins égaux aux 34 % de référence. B. combat d'éleveur du jardin Kassbi + Poireautecteur (archivé) : `[Book] chosen` à chaque tour des deux poireaux, dégâts par cible et tours sans action relevés.
- **Constat 2.** Monde de v2 : après le plan du chef, la cible reçoit un bouclier absolu supérieur aux dégâts d'un tir et un second ennemi est à portée : le suiveur doit infliger des dégâts au second ennemi (aujourd'hui : 8 PT pour 0).
- **Constat 3.** Deux tests : (1) probe2 converti (deux bulbes, même case de tir) : le second doit jouer. (2) Monde tiré de 55084891 manche 10 : le premier bulbe se pose sur la ligne du second vers le chef ; le second doit quand même soigner, depuis une autre case.
- **Constat 4.** Monde de probe3 : un objet puce partagé dont `currentCooldown` dépend de `Fight.me` et `currentCooldownOf` de l'entité. Cas A : le plan envoyé ne contient pas la puce en recharge de l'allié. Cas B : il contient la puce prête de l'allié alors que celle du chef est en recharge.
- **Constat 5.** Monde de v1 (chef sur le segment allié -> ennemi, allié à 2 PM) : le plan envoyé ne doit pas tirer depuis la case alignée derrière le chef ; il doit choisir la case décalée, comme le témoin.
- **Constat 6.** probe5 converti : Kassbi avec un poireau étranger et son bulbe : `searchGlobalCap()` reste à 0,95 pendant la recherche, aucun `plan sent`, aucun `sendAll`.
- **Constat 7.** Monde de v4 : Poireautecteur avec un poireau étranger d'id inférieur : aucune ligne `follow leader`, le livre tue l'ennemi tuable.
- **Constat 8.** Suiveur de `turnOrder` inférieur à celui du chef : aucune ligne `plan sent to` pour lui et aucune réserve posée s'il est le seul allié.
- **Constat 9.** Faire lever une exception par le calcul d'un plan d'allié : `[History]` du tour est émise et `lifeLostSinceMyTurn` est correct au tour suivant.
- **Constat 10.** Compteur sur `Network.getMessages` : au plus 1 appel par entité et par tour, pour un suiveur comme pour un bulbe.

## Risques et points d'attention

- **Constat 1.** Aucune concentration imposée : effet inconnu faute de combat d'équipe. À 3 bulbes vivants, le dernier bulbe de la manche n'a plus de place pour sa carte de danger tant que le budget des tours de bulbe n'est pas corrigé (étape 3, à livrer avec l'étape 1). Retour arrière simple : l'étape 1 est un interrupteur de quelques lignes, à valider avant l'étape 4.
- **Constat 2.** Le suiveur paie sa recherche à chaque tour : Poireautecteur (1 M ops) médiane 27,8 %, maximum 62,2 %, 0 coupure sur 286 tours (mesuré en solo, niveaux 1 à 7 ; non mesuré à plusieurs ennemis).
- **Constat 3.** Repli : coût d'une recherche de livre en plus au tour de l'allié (0,25 à 0,45 M ops), sur un compteur déjà entamé pour le 3e bulbe (voir le constat nouveau).
- **Constat 4.** Faible : une seule lecture changée ; l'identité des objets puce doit rester celle de `view.chips` (le catalogue les indexe par objet). 30 ops par puce et par allié.
- **Constat 5.** Très faible. La sémantique du 3e argument est confirmée par la source du moteur et déjà utilisée par la carte de danger des alliés.
- **Constat 6.** `farmerID` absent de types/leekwars.d.ts et jamais lu en combat : sans la propriété, retomber sur « aucun allié à nous ».
- **Constat 7.** Faible ; même réserve que pour `farmerID` ci-dessus.
- **Constat 8.** `turnOrder` n'a jamais été lu en combat par cette IA : l'ajouter à types/leekwars.d.ts et le journaliser une fois avant de s'en servir.
- **Constat 9.** Aucun : pas de dépendance (lecture).
- **Constat 10.** Aucun.

## Fichiers concernés (prévision)

- src/Brain/BookTurn.ts
- src/Team/TeamPlans.ts
- src/Team/AllyPlanReserve.ts
- src/Team/TeamRoles.ts
- src/Team/TeamChannel.ts
- tests/team-*.test.mjs
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(equipe): chaque poireau allié cherche son plan sur l'état réel`
- `fix(equipe): réserve, plans et élection limités aux entités de notre éleveur`

## Hors périmètre

- Supprimer le code devenu mort : fiche 305, après validation en combat (le retour arrière doit rester un interrupteur de quelques lignes).
- Les bulbes : fiche 304.
- Un protocole d'« intentions » : le contenu est déjà observable, gain nul.

## Critères de fin

- Décision d'architecture retenue par l'étude : aucun plan transmis entre poireaux. Si l'éleveur préfère garder les plans du chef, appliquer à la place la liste « si les plans sont gardés » des constats.
- Le chef ne pose plus de réserve pour un allié qui ne reçoit pas de plan.
- Validation : combat d'éleveur Kassbi + Poireautecteur avant et après (fiche 01).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Confirmé. (1) Mêmes valeurs des deux côtés : combat 55084891, le chef note pour un bulbe « ally boost:protein>#0 81.2 … s 82.5 » (action 191) et un bulbe sans plan trouve seul « ally boost:protein>#0 81.2 … s 82.5 » (action 195). (2) Coût recalculé sur les lignes `[Book] ops` des plans d'alliés : 55084979, 13 plans de 321 267 à 447 609 ops, 27,6 % des opérations du chef ; 55084891, 20 plans de 249 577 à 361 889, 11,6 %. (3) Double paiement non relevé par l'auditeur : le bulbe paie toujours son observation avant de lire le plan (BulbTurn.ts:32 puis 33) et le chef paie la même carte pour lui (TeamPlans.ts:230). (4) Les défauts de ce lot (recharges, ligne de vue, collisions, état périmé, ordre de jeu, réserve) viennent tous du fait de planifier pour une autre entité depuis un autre tour. Deux corrections. (a) « Le bulbe a son propre compteur d'opérations » est inexact : voir le constat nouveau (cumul hôte de la manche conservé). (b) La proposition « intentions diffusées en fin de tour : case finale, dégâts par ennemi » ne porte aucune information non plus : en fin de tour ces valeurs sont déjà réalisées et visibles par quiconque joue après.

</details>

<details>
<summary>Constat 2</summary>

Liste établie par lecture ligne à ligne. Sonde de l'auditeur relancée (probe1 partie B, probe7). Ma reproduction de bout en bout dans l'ordre de jeu du moteur en 2 contre 2 (v2-plan-perime.mjs) : le chef calcule le plan du suiveur (2 tirs sur A, 45 dégâts prévus) ; A joue SANS bouger (bouclier absolu 30, 60 dégâts sur le suiveur) ; le suiveur : « executed as is », 8 PT dépensés pour 0 dégât (deux tirs à -0 : le bouclier absolu retire un montant fixe à chaque coup, règle du moteur notée dans la mémoire du dépôt). Témoin sur le même état réel avec le livre libre : deux tirs sur B, 44 dégâts. Ordre de jeu vérifié : state/StartOrder.java (équipes alternées, tri par fréquence décroissante) et combat 55005849 (ordre relevé par mon script archive_stats.py) : en N contre N, un ennemi joue toujours entre deux poireaux de la même équipe ; un bulbe joue juste après son invocateur. Pour un bulbe, seul un autre bulbe peut changer l'état entre-temps : c'est le cas réel de 55084891 manche 10 (allié posé sur la ligne de vue, non vérifié par bindPlan).

</details>

<details>
<summary>Constat 3</summary>

Sonde de l'auditeur relancée (probe2-collision.mjs) : deux plans vers (5,4), le second allié fait 0 action, 10 PT restants ; témoin sans plan : il tire deux fois. Mes propres balayages : v3-collision-naturelle.mjs, carte ouverte, 180 configurations (deux bulbes voisins du chef, ennemi à 4 distances) : 0 collision ; le « structurel » de l'auditeur est donc exagéré sans obstacle. v3b-collision-obstacles.mjs, obstacles aléatoires (graine fixe), ligne de vue du moteur : 14 collisions sur 297 mondes (densité 10 %), 20 sur 279 (20 %), 23 sur 250 (30 %) ; dans les 57 cas le second allié est arrêté par « shot cell blocked ». FAIT NOUVEAU, combat réel 55084891, manche 10 (v5-combat-55084891-t10.mjs, fight.json + logs) : le chef envoie à #2 « bandage sur le chef depuis 408 » et à #3 « protéine depuis 391 » ; #3 joue d'abord et se pose en 391 = (17,5), qui est sur la ligne 408 -> 321 ; #2 exécute son plan « as is » (action 206), se déplace en 408, puis `[Tactical] execution: chip unavailable: bandage` (action 207) : soin de 29,6 non lancé, 4 PT inutilisés. Ligne recalculée avec l'algorithme du moteur : vraie sur l'état vu par le chef, fausse après le déplacement de #3, vraie sans #3. Autre fait vérifié : `planForAllies` trie les bulbes par id croissant alors qu'ils jouent du plus récent au plus ancien (state/Order.java addSummon, actions 195, 200, 206).

</details>

<details>
<summary>Constat 4</summary>

Moteur relu par GET : polyglot/objects.js l.218 `get currentCooldown() { return F.getCooldown(this.id) }` et l.234 `currentCooldownOf(entity) { return F.getCooldown(this.id, eid(entity)) }` ; classes/ChipClass.java l.41-44 : getCooldown(ai, chip) lit `ai.getEntity()`. Doc des fonctions : getCooldown(chip, entity) coûte 30 ops. Recharge par entité décomptée au DÉBUT de son tour (state/Entity.java startTurn -> applyCoolDown), d'où le « moins 1 ». Sonde de l'auditeur relancée (probe3-cooldown.mjs) : A. puce de l'allié en recharge -> plan avec la puce, refusé « chip not ready » ; B. puce du chef en recharge, celle de l'allié prête -> plan vide (0 PT) « executed as is ». Journal 55084979 retracé par mon script trace_cooldown.py (fight.json + logs) : le bulbe #2 lance protein au tour 1 (action 11) ; au tour 3 le chef lui envoie « boost:protein » (action 54) alors qu'il lui reste 1 tour de recharge -> action 57 « chip not ready ». Correction d'un détail de l'auditeur : Kassbi et son bulbe ont bien une puce commune (protein : action 81 pour le chef, action 11 pour le bulbe), donc le cas B s'applique aux bulbes réels, pas seulement à un subalterne.

</details>

<details>
<summary>Constat 5</summary>

Moteur : classes/FieldClass.java l.256-311 : sans 3e argument, `cells.add(ai.getEntity().getCell())` (appelant ignoré) ; avec un nombre, seule la case de cette entité est ignorée ; maps/Map.java verifyLoS l.906-917 : case de départ et case d'arrivée occupées ne bloquent pas, toute autre case occupée non ignorée bloque. objects.js l.532 transmet le 3e argument tel quel ; coût 31 ops dans les deux formes. Aucun auditeur ne l'avait rejoué : mon script v1-ligne-de-vue.mjs (ligne de vue recopiée du moteur, tests/helpers/engine-sight.mjs) : bulbe en (4,5), chef en (5,5), ennemi en (10,5), arme à ligne de vue. Ligne (4,5)->(10,5) : vraie vue par le chef, fausse vue par le bulbe. Le chef envoie « tir depuis 159 = (4,5) », le bulbe l'exécute « as is » puis `[Tactical] execution: weapon/target unavailable`, 0 action, 10 PT restants ; témoin sans plan du chef (2 PM) : il se décale et tire deux fois. Pendant le tour du chef : 58 appels à 2 arguments, 0 avec entité ignorée. Correction de l'impact annoncé : les PT ne sont pas « perdus » (le contrôle natif refuse avant de payer), c'est l'attaque du tour qui n'est pas jouée.

</details>

<details>
<summary>Constat 6</summary>

Lecture : `armAllyPlansReserve` ne teste que `ally.life > 0` ; `planForAllies` sort sans mesure quand `costs` est vide. Moteur : classes/NetworkClass.java sendAll l.31-38 envoie à toutes les entités vivantes de l'équipe ayant une IA, quel que soit l'éleveur. Sonde probe5 relancée : 3 tours de suite `ops reserve … 600000 ops (20.0 % …, primer)`, plafond 75 %, `plan for #6: none (profile not yet announced)` ; avec un bulbe étranger : `plan sent to #10 (bulb)`. L'ampleur est plus forte que ce qu'écrit l'auditeur (« mord rarement ») : dans le combat de colosse archivé 54979777 (9 contre 1, 8 poireaux et 26 bulbes d'autres éleveurs), 30 tours de Kassbi sur 31 finissent entre 81 % et 88 % des opérations (mon relevé des lignes `Operations:`) : la réserve y aurait coupé la recherche à presque tous les tours.

</details>

<details>
<summary>Constat 7</summary>

Reproduit par mon script v4-election.mjs : Poireautecteur seul des nôtres avec un étranger d'id 0 : `role: follower (#1), leader #0`, `follow leader #0: focus #2 (local rule), in reach: book targets it only`, cible A sous bouclier absolu : 0 dégât, 10 PT inutilisés ; témoin sans l'étranger : B tué, score 60,0. Deux corrections. (1) « Deux poireaux qui se croient chefs » : NON reproductible ; la règle est une fonction du même état visible, et mon tableau des vues (4 compositions) donne un seul chef par vue. (2) Le sous-cas « combat anonyme : la règle du nom ne joue plus » est FAUX : classes/EntityClass.java l.273 et l.1070 (`canReadIdentity` : `!anonymous || même éleveur`) ; un poireau de notre éleveur garde son vrai nom pour nos IA, donc Kassbi reste élu par son nom. Le « point sain » correspondant de l'auditeur est à corriger aussi.

</details>

<details>
<summary>Constat 8</summary>

Mécanisme exact : boîte vidée à la fin du tour du destinataire (fight/entity/EntityAI.java, bloc finally de runTurn, l.630-634) ; tri stable par fréquence décroissante (StartOrder.java l.30-37) ; sonde probe1 partie A relancée : `plan from another turn, own plan inspired by it`. Mais le cas ne se produit pas avec les poireaux réels : Kassbi a une fréquence de 110 dans les 406 combats, Poireautecteur 100 dans les 37 (fight.json, mon recomptage) : Kassbi joue toujours le premier des deux. Le cas « fréquence égale » dépend de l'ordre d'insertion (55005849 : thepouaro 110 avant Kassbi 110). `Entity.turnOrder` existe bien (objects.js l.332, getEntityTurnOrder 30 ops).

</details>

<details>
<summary>Constat 9</summary>

Ordre vérifié dans BookTurn.ts. `endMyTurn` (EnemyMemory.ts:177-191) ne mémorise que mes PV et la photographie des ennemis ; `actionHistory.end` ferme l'historique : aucun des deux ne dépend des plans d'alliés. Moteur polyglot (StatementCounter : au-delà du budget chaque opération lève l'erreur, même rattrapée elle revient à l'opération suivante) : un dépassement arrête bien le tour. Plafond des plans : 95 %.

</details>

<details>
<summary>Constat 10</summary>

Moteur relu : classes/NetworkClass.java l.79 `ai.ops(100)` et l.94 `ai.ops(taille × 100)` sur l'IA appelante ; LeekMessage.getArray clone les paramètres pour le lecteur (EntityAI.java l.70-76) ; sendTo l.16-27 sans contrôle d'équipe (le booléen `fromAlly` ne sert qu'au quota : 200 messages alliés et 200 ennemis, EntityAI.java l.483-490) ; readableMessages l.83-93 rend la boîte de toute entité qui n'est pas un mob. Doc : sendAll 40, sendTo 15, getMessages variable. sendAll exclut l'émetteur (l.33) et inclut bulbes et alliés d'autres éleveurs. Les 3 à 4 lectures : exchangeProfiles, logTeamMessages, receivePlan, receiveOrders (lecture + compteur de probe4 relancé). L'auteur d'un message est posé par le moteur et ne peut pas être usurpé. Corrections : en usage normal le coût est négligeable (environ 2 400 ops par tour, déduit) ; l'inondation par un ennemi est théorique (aucun adversaire observé) ; oubli de l'auditeur : un bulbe lit aussi sa boîte à chaque tour, pour le seul journal (`logTeamMessages` appelé par `followerPlanning`).

</details>
