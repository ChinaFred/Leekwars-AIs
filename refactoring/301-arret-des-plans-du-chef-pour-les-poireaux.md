---
id: "301"
titre: "Le chef ne calcule plus de plan complet pour un poireau allié"
couloir: EQP
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 301 · Le chef ne calcule plus de plan complet pour un poireau allié

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (207) | Oui : premier du couloir EQP, indépendant des couloirs FSC et ENN. Attend 02 et 06. |
| Dépend de | 02, 06 |
| Débloque | 109, 302, 303 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le plan complet que le chef calcule pour un poireau allié ne lui apprend rien (mêmes données visibles, même livre), est périmé dès qu'un ennemi joue entre eux (toujours le cas en N contre N), et coûte au chef 0,25 à 0,45 M d'opérations plus une réserve de 20 %. Combat réel 55086002 : aucun des plans reçus par Poireautecteur n'a été exécuté tel quel. Chaque poireau cherche lui-même, sur l'état réel de son tour. Les bulbes gardent le plan du chef jusqu'à la fiche 304.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `TeamPlans.ts`, `TeamOrders.ts`, `TeamRoles.ts`, `TeamChannel.ts`, `TeamProfiles.ts`, `AllyPlanReserve.ts` et `BulbTurn.ts` sont sous `src/Team/` ; `BookTurn.ts` et `TurnObservation.ts` sous `src/Brain/` ; `BookPlanner.ts` et `BookSummon.ts` sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`).

Portée des mesures. L'archive n'a aucun combat avec deux de nos poireaux : toutes les mesures en combat de cette fiche viennent de nos bulbes (combats 55084891 et 55084979). Le combat 55086002 cité dans la mission est un combat de test, non archivé : il a été lu par l'API pendant l'étude, ses journaux ne sont pas dans le dépôt.

### Constat 1 — confirmé avec corrections, gravité majeure, effort L

Source : vérification « equipe-protocole », verdict 9 ; constats d'audit : equipe-communication-8.

**Ce qui est établi.** Le plan complet que le chef calcule pour un allié ne lui apporte aucune information : l'allié voit les mêmes données et possède le même livre. Exemple mesuré, combat 55084891 : le chef note pour un bulbe « ally boost:protein>#0 81.2 … s 82.5 » (action 191), et un bulbe sans plan trouve seul la même ligne (action 195). Les plans ne coordonnent rien : ils sont calculés un par un sur le même état, sans tenir compte de l'ordre de jeu. Le coût est payé deux fois : le chef calcule la carte de danger de l'allié (`TeamPlans.ts:230`), et l'allié paie quand même sa propre observation avant de lire le plan (`BulbTurn.ts:32`, puis `:33-34`).

**Ampleur.** Mesuré : un plan d'allié coûte au chef 0,25 à 0,45 M d'opérations (lignes `[Book] ops` des plans d'alliés : 13 plans de 321 267 à 447 609 dans 55084979, 20 plans de 249 577 à 361 889 dans 55084891), soit 27,6 % et 11,6 % des opérations du chef dans ces deux combats. Réserve : 15 tours de Kassbi sur 785 à 3 M dépassent 75 % du total (1,9 % ; une première estimation donnait 1 tour sur 631, et 4 sur 785 pour la seule recherche). Bénéfice mesuré des plans : aucun ; 1 plan sur 27 refusé, 1 sur 26 joué sur un état périmé.

### Constat 2 — confirmé, gravité majeure, effort M

Source : vérification « equipe-protocole », verdict 4 ; constats d'audit : equipe-communication-3.

**Ce qui est établi.** `bindPlan` (`TeamPlans.ts:284-370`) accepte un plan dont l'état a changé. Il vérifie : même tour ; ma case = case d'origine ; chaque ennemi listé dans le plan vivant et à sa case ; cible (et cible de la suite) vivante ; PT et PM suffisants ; puces présentes et prêtes ; armes présentes ; allié soutenu vivant ; cases visées, de tir et finale existantes. Il ne vérifie pas : mes PV et mes effets ; les PV, boucliers et effets des ennemis ; un ennemi absent de la liste (invocation apparue) ; la position des alliés (case de tir, case finale, ligne de vue) ; la ligne de vue ; le score et le danger, recopiés tels quels. En N contre N, un ennemi joue toujours entre deux poireaux de la même équipe (contrat, section 8) : le plan d'un poireau est donc toujours lu après un tour ennemi. Pour un bulbe, seul un autre bulbe peut changer l'état entre-temps.

**Ampleur.** Poireau suiveur : aucun combat archivé (0 ligne « role: follower »). Déduit : l'ennemi se déplace dans 64,9 % de ses tours (3 441 sur 5 300, 443 combats ; une première estimation donnait 63,9 % sur 191 combats), donc au plus 35 % environ des plans passent le contrôle « enemies moved » en 2 contre 2, et ceux qui passent sont joués sur un état où l'ennemi a pu frapper, se soigner ou se protéger. Reproduit par script (`refactoring/sondes/equipe-protocole/v2-plan-perime.mjs`, cas 1) : le chef calcule le plan du suiveur (2 tirs sur A, 45 dégâts prévus) ; A joue sans bouger et pose un bouclier absolu de 30 ; le suiveur écrit « executed as is » et dépense 8 PT pour 0 dégât ; le livre libre, sur le même état, fait 44 dégâts sur B. Bulbes : 1 plan sur 26 joué sur un état périmé (mesuré).

### Constat 3 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 3 ; constats d'audit : equipe-communication-2.

**Ce qui est établi.** `planForAllies` (`TeamPlans.ts:207-260`) calcule les plans des alliés un par un sur le même état : ni la case finale ni la ligne de vue d'un allié déjà planifié ne sont retirées pour le suivant. Il trie les bulbes par `id` croissant (`:211`) alors qu'ils jouent du plus récent au plus ancien. Un plan du chef arrêté avant toute action (« shot cell blocked », puce refusée) n'a aucun repli : le tour de l'allié s'arrête (`BulbTurn.ts:37-40`, `BookTurn.ts:85-103`).

**Ampleur.** Mesuré : 1 tour de bulbe perdu sur 26 plans exécutés. Combat 55084891, manche 10 : le bulbe #3 joue d'abord et se pose en 391, sur la ligne 408 → 321 ; le bulbe #2 exécute son plan tel quel, va en 408, puis `[Tactical] execution: chip unavailable: bandage` : soin de 29,6 non lancé, 4 PT inutilisés. C'est 1 des 3 manches où deux plans ont été exécutés (55084979 manche 12, 55084891 manches 10 et 14). Même case de tir pour deux alliés : 0 cas réel. Balayage synthétique (monde de test avec des bulbes armés, pas l'équipement réel) : 0 collision sur 180 mondes en carte ouverte ; avec obstacles, 14 sur 297, 20 sur 279 et 23 sur 250, soit 5 à 9 % des manches à deux alliés.

### Constat 4 — confirmé, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 1 ; constats d'audit : equipe-communication-1, livre-preparation-3.

**Ce qui est établi.** Quand le chef calcule le plan d'un allié, l'état de départ du livre lit `chip.currentCooldown` (`BookPlanner.ts:208` ; `TeamOrders.ts:154` pour `focusInReach`). Cette valeur est la recharge de l'entité qui joue, donc celle du chef, pas celle de l'allié (contrat, section 8). La bonne lecture existe : `chip.currentCooldownOf(entité)`, déclarée dans `types/leekwars.d.ts:107` et déjà utilisée pour les bulbes simulés (`BookSummon.ts:139`). Deux effets. Cas A : la puce de l'allié est en recharge mais vue prête ; le plan la contient et il est refusé à la lecture (« chip not ready »). Cas B : la puce du chef est en recharge, celle de l'allié est prête ; le plan est appauvri et exécuté tel quel.

**Ampleur.** Mesuré : 1 plan refusé sur 27 envoyés (2 combats, 49 lignes « leader plan » : 26 exécutés, 22 sans plan, 1 « chip not ready »). Ce plan est dans 55084979 : le bulbe #2 lance la protéine au tour 1, le chef lui envoie « boost:protein » au tour 3 alors qu'il lui reste 1 tour de recharge. Coût du plan perdu : 0,25 à 0,45 M d'opérations du chef (mesuré). Cas B : mécanisme certain (lecture et sonde), aucune perte prouvée dans les journaux (aux tours 4, 5, 6, 8, 9 et 10 de 55084979 la protéine du chef était en recharge et celle du bulbe prête, mais le chef était déjà boosté ou hors de portée : non concluant). Supposé pour un poireau suiveur : aucun combat.

### Constat 5 — confirmé, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 2 ; constats d'audit : faisceau-15, carte-danger-8, livre-preparation-3.

**Ce qui est établi.** Dans un plan calculé par le chef pour un allié, la ligne de vue du faisceau est `Field.lineOfSight(from, to)` à deux arguments (`BookPlanner.ts:244`). Sans troisième argument, le moteur ignore la case de l'appelant, donc celle du chef : le corps du chef est transparent et la case actuelle de l'allié bloque. La carte de danger du même allié, elle, ignore bien l'allié (`updateAllyContext`, `src/Classes/Context/EnemyMemory.ts:392`). Le troisième argument est déclaré dans `types/leekwars.d.ts:166`.

**Ampleur.** Reproduit par script (`refactoring/sondes/equipe-protocole/v1-ligne-de-vue.mjs`) : bulbe en (4,5), chef en (5,5), ennemi en (10,5), arme à ligne de vue ; le chef envoie « tir depuis (4,5) », le bulbe l'exécute tel quel puis `[Tactical] execution: weapon/target unavailable`, 0 action, 10 PT restants ; sans plan du chef, il se décale et tire deux fois. Jamais observé en combat réel : 0 refus de ce type sur les 26 plans exécutés par des bulbes. Les soutiens au chef (protéine, bandage : la case du chef est l'arrivée de la ligne) ne sont touchés que par le faux négatif ; seul le caillou (6 lancers archivés) peut passer « à travers » le chef. Fréquence réelle : supposée faible. Les PT ne sont pas perdus (le jeu refuse avant de payer) : c'est l'attaque du tour qui n'est pas jouée.

### Constat 6 — confirmé, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 6 ; constats d'audit : equipe-communication-5.

**Ce qui est établi.** Tout allié vivant, même d'un autre éleveur, arme la réserve du chef (`AllyPlanReserve.ts:51` : seul `ally.life > 0` est testé). Sans plan calculé, aucune mesure n'est notée (`TeamPlans.ts:255`) : l'amorce de 20 % est reposée à chaque tour et le plafond de recherche du chef passe de 95 % à 75 %. Tout bulbe allié, même étranger, reçoit un plan calculé et diffusé (`TeamPlans.ts:210-219`). `sendAll` envoie à toutes les entités vivantes de l'équipe, quel que soit l'éleveur.

**Ampleur.** Combats concernés : 2 sur 443 (55005849, guerre ; 54979777, colosse ; recompté sur les `fight.json` ; la chasse au coffre 54982229 n'a aucun allié). Dans ces combats : 20 points de plafond perdus à chaque tour (reproduit par un script non conservé), 0,25 à 0,45 M d'opérations par bulbe étranger planifié (coût mesuré d'un plan de bulbe), 2 à 3 messages CUSTOM par tour lus par des IA étrangères (100 opérations par message à leur charge, source du moteur). Dans 54979777 (9 contre 1, 8 poireaux et 26 bulbes d'autres éleveurs), 30 tours de Kassbi sur 31 finissent entre 81 % et 88 % des opérations (mesuré) : la réserve y aurait coupé la recherche à presque tous les tours (déduit). Ces combats précèdent le code d'équipe : effet réel non observé.

### Constat 7 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 7 ; constats d'audit : equipe-communication-6.

**Ce qui est établi.** Sans Kassbi vivant, `electLeader` (`TeamRoles.ts:47-57`) prend le plus petit `id` parmi tous les poireaux alliés vivants : un poireau d'un autre éleveur peut être « chef ». Nos poireaux deviennent alors suiveurs d'une IA qui n'envoie rien, et restreignent leur livre à l'ennemi le plus proche de cet étranger dès qu'il est touchable (`followerFocus`, `TeamOrders.ts:164-173`). Deux points vérifiés en sens inverse : il n'y a jamais deux chefs (la règle lit le même état visible pour tous) ; en combat anonyme, un poireau de notre éleveur garde son vrai nom pour nos IA, donc Kassbi reste élu par son nom.

**Ampleur.** Concerne tout combat à plusieurs éleveurs joué par Poireautecteur ou le subalterne sans Kassbi, ou après la mort de Kassbi. Aucun combat archivé de ce type (0). Perte par tour concerné : jusqu'au tour entier. Reproduit par script (`refactoring/sondes/equipe-protocole/v4-election.mjs`) : Poireautecteur seul des nôtres avec un étranger d'`id` 0 : `role: follower (#1), leader #0`, cible A sous bouclier absolu, 0 dégât, 10 PT inutilisés ; sans l'étranger : B tué, score 60,0.

### Constat 8 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 5 ; constats d'audit : equipe-communication-4.

**Ce qui est établi.** Un suiveur placé avant le chef dans l'ordre de jeu lit toujours le plan du tour précédent, que `bindPlan` refuse (« plan from another turn », `TeamPlans.ts:285`) : le chef paie ce plan et la réserve pour rien. Le moteur expose l'ordre de jeu (`Entity.turnOrder`, pont JavaScript `objects.js` ligne 332), mais `types/leekwars.d.ts` ne le déclare pas.

**Ampleur.** Nulle aujourd'hui (déduit) : Kassbi a une fréquence de 110 dans ses 406 combats, Poireautecteur 100 dans ses 37 ; Kassbi joue toujours le premier des deux. Pour un futur poireau à nous de fréquence supérieure à 110 : 100 % des plans refusés (déduit).

### Constat 9 — confirmé, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 11 ; constats d'audit : equipe-communication-11.

**Ce qui est établi.** `planForAllies` s'exécute avant `recordMyTurnEnd`, `actionHistory.end` et `tellLeekLife` (`BookTurn.ts:107-121`). Si la limite d'opérations du moteur tombe pendant un plan d'allié, la clôture du tour du chef n'a pas lieu : ce dépassement ne se rattrape pas. Une exception ordinaire, elle, est rattrapée par `guarded` (`BookTurn.ts:116`, `TeamPlans.ts:228`) et ne pose pas ce problème. `endMyTurn` (`src/Classes/Context/EnemyMemory.ts:177-191`) ne mémorise que mes PV et la photographie des ennemis, `actionHistory.end` ferme l'historique : aucun des deux ne dépend des plans d'alliés.

**Ampleur.** Probabilité faible, supposée : aucun dépassement observé (les plans d'alliés s'arrêtent à 95 %). Conséquence : attribution des dégâts fausse au tour suivant et tour non clos dans l'historique.

### Constat 10 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « equipe-protocole », verdict 10 ; constats d'audit : equipe-communication-10.

**Ce qui est établi.** `Network.getMessages` est à la charge du lecteur : 100 opérations, plus 100 par message en boîte, plus le clonage des tableaux. La boîte est ouverte aux ennemis en écriture (`sendTo`) et en lecture (`getMessages(entité)`). Un suiveur lit sa boîte 3 à 4 fois par tour (`exchangeProfiles`, `logTeamMessages`, `receivePlan`, `receiveOrders`). Un bulbe la lit aussi à chaque tour, pour le seul journal (`logTeamMessages`, appelé par `followerPlanning`).

**Ampleur.** Déduit des coûts officiels : environ 2 400 opérations par tour, moins de 0,1 % de 3 M en usage normal. Inondation par un ennemi : supposée, jamais observée ; le message n'est pas copié à l'envoi mais cloné à chaque lecture, donc un gros tableau envoyé 200 fois coûte au lecteur 200 × (1 + taille) par lecture.

## Travail demandé

Trois commits, dans cet ordre. La voie retenue par l'étude est « aucun plan transmis entre poireaux » : chaque poireau cherche à son tour, sur l'état réel. Cette fiche l'applique aux poireaux seulement.

Règles pour toute la fiche :

- Chaque changement reste un interrupteur de quelques lignes. Ne supprime aucune fonction devenue inutile (`announcedProfile`, `exchangeProfiles`, la lecture d'un plan par message…) : leur suppression est la fiche 305, après validation en combat.
- Ne touche pas au tour des bulbes (`BulbTurn.ts`) ni à leurs plans : c'est la fiche 304. Les bulbes continuent de recevoir et d'exécuter le plan du chef.
- Ne touche ni à la cible désignée (`focus`) ni au soutien imposé (`allyAid`) : c'est la fiche 302.
- Pour chaque commit : écris le test, vois-le échouer, corrige, incrémente `// file version: N` dans chaque `.ts` modifié, mets les documents à jour dans le même commit, ajoute une ligne à `ChangeLog.md`.
- `docs/strategies.md` est à 250 lignes pour un budget de 250, et son paragraphe « Équipe, chef et bulbes » tient sur une seule ligne très longue (ligne 32) : modifie les phrases en place, n'ajoute pas de ligne.

### Commit 1 — `fix(equipe): chaque poireau allié cherche son plan sur l'état réel`

1. Écris les tests A, B, C et le test « plan périmé » (section suivante) et vois échouer ceux qui doivent échouer.
2. Dans `planForAllies` (`TeamPlans.ts:207-260`), ne planifie plus que pour les bulbes : retire les poireaux de la liste des alliés (`isAllySummon(ally)` les distingue). Un poireau allié ne reçoit plus de plan, qu'il ait annoncé un profil ou non. La ligne `[Team] plan for #… : none (profile not yet announced)` n'est plus écrite pour lui.
3. Dans `armAllyPlansReserve` (`AllyPlanReserve.ts:48-59`, condition de la ligne 51), ne pose la réserve que s'il existe un bulbe allié vivant, c'est-à-dire un allié qui recevra un plan. Un poireau allié seul n'arme plus rien : le plafond de recherche du chef reste à 95 %.
4. Dans `playBookTurn` (`BookTurn.ts:81`), un poireau suiveur ne lit plus de plan du chef : il ne passe plus par `followLeaderPlan`. Il garde pour l'instant le journal des messages (`logTeamMessages`) et la cible désignée (`followerFocus`), que la fiche 302 retirera. Prends la forme la plus courte, par exemple un paramètre de `followerPlanning` (`TeamPlans.ts:403-413`) qui saute la lecture du plan pour un poireau. `playBulbTurn` appelle `followerPlanning` comme aujourd'hui.
5. Vérifie les conséquences, sans code de plus : pour un poireau, `team.plan` vaut toujours null, donc `passiveApproach` puis `planWithBook` tournent à chaque tour d'un suiveur (`BookTurn.ts:84-90`) ; `allyAid` n'est plus jamais posé pour un poireau.
6. Mets à jour les commentaires devenus faux : en-tête de `playBookTurn` (`BookTurn.ts:42-47`), en-tête de `TeamPlans.ts` (lignes 22 à 35), en-tête de `AllyPlanReserve.ts` (lignes 8 à 23), en-tête de `TeamProfiles.ts` (lignes 9 à 16 : les profils annoncés ne servent plus à aucun plan ; dis-le, sans retirer le code).
7. Documents : `docs/strategies.md`, paragraphe « Équipe, chef et bulbes » (ligne 32) ; `docs/observation-et-faisceau.md`, paragraphes « Début du tour du chef » (ligne 295), « Après le plan » (ligne 308) et « Plan du chef reçu » (ligne 323) ; `README.md` de la racine du dépôt, lignes 30 et 31, si la phrase sur les plans du chef devient fausse.
8. Dans le message de commit, la ligne `Stratégie:` dit que le chef gagne des opérations (0,25 à 0,45 M par poireau allié planifié, mesuré sur des plans de bulbe) et 20 points de plafond quand il n'a pas de bulbe : sa recherche peut aller plus profond (contrat, section 4).

### Commit 2 — `fix(equipe): réserve, plans et élection limités à notre éleveur`

1. Vérifie `farmerID` dans la source officielle (pont JavaScript `objects.js`, ligne 344 : `get farmerID()` ; `summoner`, ligne 325), puis déclare `farmerID` sur `Entity` dans `types/leekwars.d.ts` : il n'y est pas aujourd'hui. Coût annoncé par l'étude : 15 opérations par lecture ; relis-le dans `https://leekwars.com/api/function/get-all`.
2. Écris les tests D et E et vois-les échouer.
3. Dans `TeamRoles.ts`, écris une fonction « cette entité est à nous ». Un poireau est à nous si son `farmerID` est lu et égal à celui de `Fight.me`. Un bulbe est à nous si son invocateur (`entity.summoner`, `types/leekwars.d.ts:32`) l'est. Propriété absente ou nulle, invocateur inconnu : l'entité n'est pas à nous. En combat anonyme le moteur rend `null` pour un autre éleveur et la vraie valeur pour le nôtre : l'égalité suffit.
4. `armAllyPlansReserve` (`AllyPlanReserve.ts:51`) : seul un bulbe à nous arme la réserve. `planForAllies` (`TeamPlans.ts:210`) : seul un bulbe à nous reçoit un plan.
5. `exchangeProfiles` (`TeamProfiles.ts:59`) et `publishOrders` (`TeamOrders.ts:88`) : même filtre. Rien n'est envoyé s'il n'y a pas d'autre entité à nous.
6. Élection (`teamMembers` et `electLeader`, `TeamRoles.ts:39-57`) : n'élis que parmi les poireaux de notre éleveur (porte l'information dans `TeamMember`). Sans autre poireau à nous, je suis mon propre chef : le livre joue librement, sans cible désignée. Ne change pas le reste de la règle (Kassbi par son nom, sinon le plus petit `id`).
7. Les mondes de test n'ont pas `farmerID` (`tests/helpers/turn-world.mjs`). Donne le même éleveur à `me` et aux alliés du monde par défaut ; sinon tous les tests d'équipe existants perdent leurs plans de bulbe. Ne change pas l'intention de ces tests.
8. Documents : mêmes paragraphes que le commit 1 (règle d'élection, réserve, plans).

### Commit 3 — `fix(equipe): le tour du chef est clos avant les plans d'alliés`

Ce commit traite le constat 9. Il reste utile tant que `planForAllies` existe pour les bulbes, donc au moins jusqu'à la fiche 304.

1. Écris le test F et vois-le échouer.
2. Dans `playBookTurn` (`BookTurn.ts:107-121`), déplace `recordMyTurnEnd(me)`, `actionHistory.end()` et l'appel à `tellLeekLife` avant le bloc `if (leading)`. Garde leur ordre entre eux. `equipOpeningWeapon` reste avant ; `logTurnOperations` et `logTurnRam` restent en dernier.
3. Document : `docs/observation-et-faisceau.md`, paragraphe « Après le plan » (l'ordre de la fin de tour y est décrit).

### Variante « si les plans sont gardés » — seulement si l'éleveur le demande

Ne fais rien de cette liste sans cette demande (voir « Critères de fin »). Elle remplace alors le commit 1 ; les commits 2 et 3 restent. Un commit par point.

1. Recharges de l'allié (constat 4). Dans `viewOf` (`TeamPlans.ts:177-186`), donne à l'allié des puces dont `currentCooldown` vaut `max(0, chip.currentCooldownOf(allié) - 1)`. Sans cette fonction : aucun plan pour cet allié. Le « moins 1 » vient de ce que la recharge d'une entité est décomptée au début de son tour. Pour une puce à recharge d'équipe (invocation : `puny_bulb`), le décompte se fait au changement de manche : pas de « moins 1 » pour un allié qui joue dans la même manche. Garde l'identité des objets puce de `view.chips` (le catalogue les indexe par objet). Coût : 30 opérations par puce et par allié.
2. Ligne de vue vue de l'allié (constat 5). `Field.lineOfSight(from, to, me.id)` à `BookPlanner.ts:244` (`me` est la vue de l'entité planifiée). Pour mon propre plan et pour un bulbe qui joue son tour, l'effet est identique à la forme à deux arguments.
3. Repli (constat 3). Quand `executeTacticalPlan` d'un plan du chef s'interrompt avant sa première action payante (case bloquée ou non atteinte, puce ou tir refusé), relance le livre de l'allié depuis l'état réel. Coût : une recherche de livre en plus au tour de l'allié (0,25 à 0,45 M d'opérations).
4. Ordre de jeu (constat 8). Ne planifie que pour un allié dont `turnOrder` est supérieur à celui du chef. Ajoute `turnOrder` à `types/leekwars.d.ts` et journalise-le une fois avant de t'en servir : il n'a jamais été lu en combat par cette IA. Ne change pas la règle d'élection pour cela.

## Tests de régression attendus

Aides disponibles dans `tests/team-plans.test.mjs` (existe) : `teamWorld({ bulb })`, `playAs`, `playBulb`, `withClock`, `announcement`, et `withNetwork`, `teamMessage`, `captureLines` de `tests/helpers/turn-world.mjs`.

- **Commit 1, test A** — `tests/team-plans.test.mjs`. Kassbi chef, poireau allié « Sub » qui a annoncé son profil (`teamWorld({ bulb: false })`). Attendu : après `kassbi.turn`, aucun message `kassbi-plan-1` envoyé et aucune ligne `[Team] plan sent to #9 (leek)`. Échoue aujourd'hui : le plan est envoyé (test existant de la ligne 159).
- **Commit 1, test B** — même fichier. Tour du subalterne (`subordinate.turn`) avec, dans sa boîte, un message `kassbi-plan-1` valable pour lui (à construire comme dans le test de la ligne 105). Attendu : aucune ligne `leader plan for #9: executed as is`, une ligne `[Book] chosen`, la ligne `[Book] planning ops` ne finit pas par `plan leader plan`, au moins un tir. Échoue aujourd'hui : le plan reçu est exécuté tel quel.
- **Commit 1, test C** — même fichier, `armAllyPlansReserve` avec un `System` simulé. Chef avec un seul poireau allié vivant : `searchGlobalCap()` reste à 0,95 et aucune ligne `[Team] ops reserve`. Chef avec un bulbe allié vivant : 0,75, comme aujourd'hui. Échoue aujourd'hui pour le premier cas (lecture du code : `AllyPlanReserve.ts:51` ne teste que `life > 0`).
- **Commit 1, plan périmé (constat 2)** — même fichier, monde de `refactoring/sondes/equipe-protocole/v2-plan-perime.mjs`, cas 1 : après le tour du chef, l'ennemi A reçoit un bouclier absolu de 30 sans bouger, un second ennemi B est à portée. Le plan du chef (2 tirs sur A) est mis à la main dans la boîte du suiveur, comme au test B. Attendu ici : le suiveur n'écrit pas « executed as is » et lance son propre livre. Échoue aujourd'hui (8 PT pour 0 dégât). L'attendu complet, « le suiveur inflige des dégâts à B », ne passe qu'après la fiche 302 : voir la première ligne des risques. Ne l'écris pas ici.
- **Commit 2, test D** — `tests/team-plans.test.mjs`. Kassbi avec un poireau d'un autre éleveur (`farmerID` différent) et le bulbe de ce poireau. Attendu : `searchGlobalCap()` reste à 0,95 pendant la recherche, aucune ligne `plan sent`, aucun appel à `sendAll`. Échoue aujourd'hui (script non conservé : 3 tours de suite `ops reserve … 600000 ops (20.0 % …, primer)`, plafond 75 %, puis `plan sent to #10 (bulb)` avec le bulbe étranger).
- **Commit 2, test E** — `tests/poireautecteur-entry.test.mjs` (existe), ou `tests/team-bulbs.test.mjs` pour la seule règle d'élection (tests de `electLeader`, ligne 20). Monde de `refactoring/sondes/equipe-protocole/v4-election.mjs` : Poireautecteur avec un poireau étranger d'`id` inférieur, deux ennemis (A, 300 PV, sous bouclier absolu, près de l'étranger ; B, 40 PV, tuable). Attendu : aucune ligne `follow leader`, le livre tue B. Échoue aujourd'hui : `follow leader #0: focus #2 (local rule), in reach: book targets it only`, 0 dégât.
- **Commit 3, test F** — `tests/turn-robustness.test.mjs` (existe ; il teste déjà l'ouverture et la fermeture de l'historique, ligne 52), ou `tests/team-plans.test.mjs`, qui a déjà le monde `teamWorld` avec un bulbe. Kassbi avec un bulbe allié, contexte de journal `COMBAT` actif. Attendu : dans les lignes du tour, la ligne `[History]` précède la première ligne `[Team] plan sent to`. Échoue aujourd'hui : l'ordre est inverse (lecture du code).
- **Tests existants dont l'attendu change au commit 1.** Réécris-les en gardant leur intention et nomme-les dans ta réponse. `tests/team-plans.test.mjs` : « subordinate: the leader sends its plan by message; the subordinate executes it as is » (ligne 159) ; « leader: the plan for an allied leek uses the weights it announced… » (ligne 423) ; « leader: an allied leek that has not announced its profile gets no plan… » (ligne 439) ; la fin de « profile encoding… » (ligne 446, elle lit la ligne `none (profile not yet announced)`) ; « leader: an announced profile is kept from one turn to the next… » (ligne 464, il attend un plan avec soin). `tests/team-messages.test.mjs`, ligne 36 : le message de l'assertion parle de trois lectures « journal + plan + order » ; il en reste trois (profils, journal, ordre). L'intention « les poids d'un poireau décident de son plan » reste couverte par `tests/poireautecteur-entry.test.mjs` (« Poireautecteur heals himself or a wounded allied leek where Kassbi, same world, fires both shots »).
- **Tests qui ne sont pas à cette fiche.** Les tests de bulbes (monde de 55084891 manche 10 : le second bulbe doit soigner ; deux bulbes sur la même case de tir : le second doit jouer) échouent encore après cette fiche : ils appartiennent à la fiche 304.
- **Variante « si les plans sont gardés » seulement.** Recharges : un objet puce partagé dont `currentCooldown` dépend de `Fight.me` et `currentCooldownOf` de l'entité ; cas A, le plan envoyé ne contient pas la puce en recharge de l'allié ; cas B, il contient la puce prête de l'allié alors que celle du chef est en recharge (script non conservé). Ligne de vue : monde de `v1-ligne-de-vue.mjs` (chef sur le segment allié → ennemi, allié à 2 PM) ; le plan envoyé ne tire pas depuis la case alignée derrière le chef, il choisit la case décalée. Ordre de jeu : suiveur de `turnOrder` inférieur à celui du chef : aucune ligne `plan sent to` pour lui, aucune réserve s'il est le seul allié.

Validation en combat. Tu ne lances aucun combat. Donne à l'éleveur ce qu'il doit relever dans un combat d'éleveur Kassbi + Poireautecteur joué avant puis après (fiche 01) : une ligne `[Book] chosen` à chaque tour des deux poireaux ; aucune ligne `[Team] plan sent to #… (leek)` ; aucune ligne `leader plan for` aux tours de Poireautecteur ; dégâts par cible et tours sans action ; ligne `Operations:` de Kassbi (valeur avant, rapport de l'étude, combat 55086002 non archivé : 96,4 %, 95,6 % et 96,5 % aux tours 1, 3 et 4).

## Risques et points d'attention

- À VÉRIFIER AVANT D'AGIR : la fiche d'origine comptait parmi les tests de cette fiche « monde de v2 : le suiveur frappe l'ennemi non protégé ». Le code montre que ce test ne peut pas passer après cette fiche seule. Sans plan, le suiveur reçoit encore l'ordre de cible du chef (`followerFocus`, `TeamOrders.ts:164-173`) ; la cible A est touchable, donc le livre ne vise qu'elle et fait 0 dégât (cas 3 de `v2-plan-perime.mjs` : `in reach: book targets it only`). Le gain complet demande la fiche 302. Ici, le test vérifie seulement que le plan périmé n'est plus exécuté.
- À VÉRIFIER AVANT D'AGIR : la fiche d'origine proposait pour le constat 9 le test « faire lever une exception par le calcul d'un plan d'allié ». Ce test passe déjà aujourd'hui : `guarded` rattrape l'exception (`BookTurn.ts:116`, `TeamPlans.ts:228`) et le tour est clos. Seul un dépassement de la limite d'opérations du moteur coupe la clôture, et il ne se simule pas dans un test. Le test F porte donc sur l'ordre des lignes.
- **Bulbes.** Ils gardent le plan du chef : les défauts des constats 3, 4 et 5 (collision, recharges lues chez le chef, ligne de vue vue du chef) restent pour eux jusqu'à la fiche 304. Le risque « à 3 bulbes vivants, le dernier n'a plus de place pour sa carte de danger » ne concerne pas cette fiche (chaque poireau a son propre compteur) ; il est traité par les fiches 303 et 304.
- **Cible et concentration.** Le suiveur cherche seul mais garde la cible désignée jusqu'à la fiche 302. Effet en combat d'équipe : inconnu, faute de combat archivé.
- **Coût pour le suiveur.** Il paie sa recherche à chaque tour : Poireautecteur (1 M d'opérations), médiane 27,8 %, maximum 62,2 %, 0 coupure sur 286 tours (mesuré en solo, niveaux 1 à 7 ; non mesuré à plusieurs ennemis).
- **`farmerID`.** Absent de `types/leekwars.d.ts` et jamais lu en combat par cette IA. Si la propriété manque, tout allié est « pas à nous » : pas de réserve, pas de plan, chacun joue son livre. C'est le repli voulu.
- **Retour arrière.** Le commit 1 tient en quelques lignes (deux filtres et un appel). Ne le rends pas plus large : la validation en combat vient avant la suppression du code (fiche 305).
- **Documents.** La ligne 32 de `docs/strategies.md` porte aussi l'invocation et la valeur des bulbes : un conflit au rebase est probable avec les fiches qui la modifient (06, 109, 120). Règle du contrat : garder les deux apports.
- **Sondes.** Les scripts de `refactoring/sondes/` sont des points de départ non maintenus : leurs chemins absolus sont à adapter et ils tournent sur `dist/` compilé. Conservés sous `refactoring/sondes/equipe-protocole/` : `v1-ligne-de-vue.mjs`, `v2-plan-perime.mjs`, `v3-collision-naturelle.mjs`, `v3b-collision-obstacles.mjs`, `v4-election.mjs`, `v5-combat-55084891-t10.mjs`, `archive_stats.py`, `trace_cooldown.py`. Les sondes de l'audit (`probe1` à `probe7b`) ne sont pas conservées.

## Fichiers concernés (prévision)

- `src/Team/TeamPlans.ts` (commits 1 et 2 : `planForAllies`, `followerPlanning`, commentaire d'en-tête)
- `src/Team/AllyPlanReserve.ts` (commits 1 et 2 : `armAllyPlansReserve`, commentaire d'en-tête)
- `src/Brain/BookTurn.ts` (commit 1 : appel du suiveur et commentaire ; commit 3 : ordre de la fin de tour)
- `src/Team/TeamRoles.ts` (commit 2 : entité « à nous », élection)
- `src/Team/TeamProfiles.ts` (commit 1 : commentaire ; commit 2 : filtre de `exchangeProfiles`)
- `src/Team/TeamOrders.ts` (commit 2 : filtre de `publishOrders`)
- `types/leekwars.d.ts` (commit 2 : `farmerID`)
- `tests/team-plans.test.mjs` (commits 1 et 2)
- `tests/team-messages.test.mjs` (commit 1 : message d'une assertion)
- `tests/poireautecteur-entry.test.mjs` ou `tests/team-bulbs.test.mjs` (commit 2)
- `tests/team-orders.test.mjs` (commit 2, seulement si le filtre de `publishOrders` change un attendu)
- `tests/helpers/turn-world.mjs` (commit 2 : `farmerID` du monde de test)
- `tests/turn-robustness.test.mjs` ou `tests/team-plans.test.mjs` (commit 3)
- `docs/strategies.md`, `docs/observation-et-faisceau.md`, `README.md` de la racine du dépôt (lignes 30 et 31), `ChangeLog.md`
- Non modifiés par les trois commits : `src/Team/BulbTurn.ts`, `src/Team/TeamChannel.ts`.
- Variante « si les plans sont gardés » seulement : `src/Classes/Plannification/BookPlanner.ts` (ligne 244).

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(equipe): chaque poireau allié cherche son plan sur l'état réel`
- `fix(equipe): réserve, plans et élection limités à notre éleveur`
- `fix(equipe): le tour du chef est clos avant les plans d'alliés` (ajout de la relecture : constat 9, encore valable tant que les bulbes reçoivent des plans)

## Hors périmètre

- Supprimer le code devenu mort : fiche 305, après validation en combat (le retour arrière doit rester un interrupteur de quelques lignes).
- Les bulbes : fiche 304.
- Un protocole d'« intentions » : le contenu est déjà observable, gain nul.
- Retirer la cible désignée et le soutien imposé (`focus`, `allyAid`) : fiche 302. Corriger le budget des tours de bulbe : fiche 303.
- La variante « si les plans sont gardés » de « Travail demandé », tant que l'éleveur ne l'a pas demandée.
- Compléter `bindPlan` par d'autres égalités (PV, boucliers, alliés) : cela grossit le message et ajoute des règles de validité ; écarté par l'étude. De même « le plan reçu devient une graine du livre » : conforme à la règle d'or, mais sans apport, le livre de l'allié retrouve ce candidat seul.
- Réserver des cases « dans l'ordre réel de jeu » entre plans d'alliés : plus lourd, et cela ne couvre pas les lignes de vue ; écarté par l'étude.
- Mettre en cache `Network.getMessages` (constat 10) : coût déduit sous 0,1 % du tour. Le contrat (section 2) interdit d'optimiser une phase sous 5 %.

## Critères de fin

- Décision d'architecture retenue par l'étude : aucun plan transmis entre poireaux. Si l'éleveur préfère garder les plans du chef, appliquer à la place la liste « si les plans sont gardés » des constats.
- Le chef ne pose plus de réserve pour un allié qui ne reçoit pas de plan.
- Validation : combat d'éleveur Kassbi + Poireautecteur avant et après (fiche 01).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Les trois commits ne touchent aucun fichier d'un autre couloir. La variante « si les plans sont gardés » toucherait `src/Classes/Plannification/BookPlanner.ts` (couloir FSC) : ne pas l'intégrer pendant une fiche FSC en cours.
- Les tests existants réécrits sont nommés dans la réponse, avec leur intention gardée.

## À trancher par l'éleveur

Confirmer l'architecture avant de lancer : aucun plan transmis entre poireaux (recommandé par l'étude), ou plans du chef gardés et corrigés (variante de la fiche). Le combat d'éleveur Kassbi + Poireautecteur de référence doit être joué avant l'intégration.

**Recommandation de l'étude.** Aucun plan transmis entre poireaux.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`). Scripts conservés : ceux dont le nom commence par `v1` à `v5`, `archive_stats.py` et `trace_cooldown.py`, sous `refactoring/sondes/equipe-protocole/`. Les sondes `probe1` à `probe7b` ne sont pas conservées.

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
