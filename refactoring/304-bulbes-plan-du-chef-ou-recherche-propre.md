---
id: "304"
titre: "Bulbes : décider sur mesures entre le plan du chef et la recherche propre"
couloir: EQP
priorite: P2
moteur: fable
reflexion: xhigh
taille: M
depend_de: [303, 01, 101, 106]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: oui
etat: a-faire
---
# 304 · Bulbes : décider sur mesures entre le plan du chef et la recherche propre

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (303) | Non : même couloir, une fiche à la fois. |
| Dépend de | 303, 01, 101, 106 |
| Débloque | 305 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | passe 1 : `stratege` (mesure et proposition), puis décision de l'éleveur ; passe 2 : `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Deux vérifications de l'étude divergent : l'une recommande que chaque entité, bulbes compris, cherche seule ; l'autre demande de ne pas basculer avant d'avoir les mesures `[Bulb] ops` (chaque bulbe qui cherche reporte environ 0,44 M d'opérations sur le suivant). Lire au moins 10 combats avec bulbes, décider, puis appliquer : soit le bulbe cherche seul, soit le plan du chef est gardé et corrigé (verdict « rien » transmis, réserve seulement pour les alliés planifiables, mesure censurée ignorée).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `TeamPlans.ts`, `AllyPlanReserve.ts` et `BulbTurn.ts` sont sous `src/Team/` ; `BookTurn.ts` sous `src/Brain/` ; `BookPlanner.ts` sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/`. Toutes les mesures viennent de deux combats avec bulbes, 55084891 et 55084979, joués sur des versions antérieures au code actuel.

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 4 ; constats d'audit : execution-repli-budget-7.

**Ce qui est établi.** Quand le livre du chef conclut « rien d'utile » pour un bulbe, le tableau est vidé (`TeamPlans.ts:239-243`). À son tour, le bulbe refait le même livre, puis le plan conjoint et le plan B (`BulbTurn.ts:41-46`). Le chiffre de départ était trop haut : sur les 12 tours de bulbe « livre : rien, puis plan B », 6 seulement suivent un verdict du chef ; les 6 autres suivent une carte d'allié coupée à l'ancien plafond de 60 %. Et sur ces 6 verdicts, 2 sont contredits par le livre du bulbe : dans 55084891 au tour 19, le livre du chef trouve `ally heal:bandage>#0 29.6` sans déplacement, le jette comme « does nothing », et le bulbe #6, en recalculant, lance le bandage ; au tour 13, le bulbe #2 trouve un plan après un verdict nul du chef. Deux causes : un plan de soutien seul, sans bouger, est pris pour « ne fait rien » (corrigé par la fiche 101) ; le chef lit ses propres recharges à la place de celles de l'allié (`BookPlanner.ts:208`).

**Ampleur.** Mesuré : 4 recalculs vraiment redondants sur 49 tours de bulbe (8 %), le livre presque identique des deux côtés : 55084891 tour 6 (266 679 puis 266 171), tour 13 (249 577 puis 252 591), tour 27 (309 309 puis 314 077), 55084979 tour 2 (382 140 puis 379 293). Chacun coûte 0,25 à 0,38 M pour le livre, plus environ 0,17 M pour le plan B (la fiche d'origine arrondissait le livre à 0,38 M). 1 cas sur 13 tours au dernier combat avec bulbes. Aucun effet mesuré en combat : le tour de bulbe le plus cher finit vers 70 %. Avec un ordre « rester » accepté tel quel, 2 actions utiles sur 6 auraient été perdues.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 5 ; constats d'audit : mesures-ops-8.

**Ce qui est établi.** La mesure qui fixe la réserve des plans d'alliés est censurée par le plafond. `planForAllies` note le coût d'un plan même s'il a été coupé à `TEAM_PLANS` (`TeamPlans.ts:253`), puis `noteAllyPlansCost` (`TeamPlans.ts:257`, `AllyPlanReserve.ts:67-69`) remplace l'amorce de 20 % par cette mesure. Tant que le chef sature, la réserve ne peut donc pas apprendre un besoin supérieur à la place qu'elle a laissée. Elle ne dérive pas pour autant vers le bas : la mesure suivante vaut la réserve à quelques milliers d'opérations près (une première lecture disait « elle ne peut que baisser » ; c'était un artefact d'une sonde, non conservée). Un plan coupé d'emblée au tour d'invocation (mesure d'environ 100 000, réserve à 3 %) est possible ; il se corrige seul au premier tour où le chef ne sature pas.

**Ampleur.** Mesuré : aucune ligne `[Team] ops reserve` ni `ally plans cost` dans l'archive (0 combat du code actuel). Fréquence de la condition : 1 coupure au plafond de 95 % sur toute l'archive (55085491, tour 1) ; 15 tours sur 785 à 3 M finissent à 75 % ou plus (1,9 %, borne haute ; script `refactoring/sondes/bulbes-compteur/opsdist.py`). Il faut deux tours saturés de suite pour qu'un allié perde son plan : supposé, jamais observé.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 7 ; constats d'audit : equipe-communication-5.

**Ce qui est établi.** Au commit `791ed05`, la réserve des plans d'alliés est armée dès qu'un allié est vivant (`AllyPlanReserve.ts:51`), même s'il ne recevra jamais de plan : poireau d'un autre éleveur, ou allié sans profil annoncé au tour 1. Faute de mesure (`TeamPlans.ts:255`), l'amorce de 20 % revient à chaque tour. Tout bulbe allié, même étranger, reçoit un plan calculé et diffusé (`TeamPlans.ts:213-219`). Le chef ne « perd pas 20 % de sa recherche à chaque tour » : son plafond passe de 95 % à 75 %, ce qui ne le limite que dans de rares tours. La fiche 301 traite ce constat : après elle, seul un bulbe de notre éleveur arme la réserve et reçoit un plan.

**Ampleur.** Mesuré : 2 combats sur 443 ont des alliés d'autres éleveurs (55005849 et 54979777, 0,5 % ; la fiche d'origine en comptait 3, le recomptage sur les `fight.json` retire la chasse au coffre 54982229, qui n'a aucun allié). Tous précèdent le module d'équipe : jamais observé avec ce code. Le plafond de 75 % n'aurait limité le chef que dans 0,5 % (première estimation) à 1,9 % (borne haute recalculée) des tours à 3 M. Plan d'un bulbe étranger : 250 à 448 k opérations par plan (mesuré sur nos bulbes), sans effet de jeu sauf le report hôte sur nos propres bulbes.

### Constat 4 — confirmé avec corrections, gravité majeure, effort L

Source : vérification « equipe-protocole », verdict 9 ; constats d'audit : equipe-communication-8.

**Ce qui est établi.** Le plan complet que le chef calcule pour un allié ne lui apporte aucune information : mêmes données visibles, même livre, mêmes valeurs. Exemple mesuré, combat 55084891 : le chef note pour un bulbe « ally boost:protein>#0 81.2 … s 82.5 » (action 191), et un bulbe sans plan trouve seul la même ligne (action 195). Les plans ne coordonnent rien : ils sont calculés un par un sur le même état, sans ordre de jeu. Les défauts connus des plans de bulbe viennent tous de là : recharges lues chez le chef (`BookPlanner.ts:208`), ligne de vue vue du chef (`BookPlanner.ts:244`), collision entre deux bulbes, plan arrêté sans repli (`BulbTurn.ts:37-40`).

**Ampleur.** Mesuré : un plan de bulbe coûte au chef 0,25 à 0,45 M d'opérations, soit 11,6 % (55084891) et 27,6 % (55084979) de ses opérations, plus la réserve : 15 tours de Kassbi sur 785 à 3 M dépassent 75 % du total (1,9 % ; une première estimation donnait 1 tour sur 631, et 4 sur 785 pour la seule recherche). Bénéfice mesuré des plans : aucun. 1 plan sur 27 refusé (recharge), 1 sur 26 joué sur un état périmé : dans 55084891 manche 10, le bulbe #3 se pose sur la ligne du bulbe #2 vers le chef, et le bandage de #2 (29,6 PV) n'est pas lancé. En sens inverse : un bulbe qui cherche lui-même ajoute environ 0,44 M d'opérations hôte au compteur du bulbe suivant (mesuré, 55084891 tour 9).

## Travail demandé

Deux passes. La première ne modifie aucun fichier. La seconde n'a lieu qu'avec la réponse de l'éleveur.

### Passe 1 — mesurer et décider (aucun code)

1. Vérifie les préalables. Fiches 02 et 303 intégrées : le tour d'un bulbe écrit `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>`, l'observation du bulbe est à la demande, le plafond de sa carte est relatif à son entrée. Fiche 101 intégrée : un plan de soutien seul n'est plus jeté. Fiche 01 : au moins 10 combats avec bulbes de la version courante dans `LWGarden/Data/fights/`. S'il en manque, arrête-toi et dis combien il y en a.
2. Pour chaque tour de bulbe de ces combats, relève : l'entrée `E` et la fin `F` ; le rang du bulbe dans la manche ; s'il a exécuté le plan du chef (`leader plan for #…: executed as is`) ou cherché lui-même (`none received`, ou la raison du refus, puis `[Book] chosen`) ; les coupures (`SEARCH CUT`) ; les tours perdus (plan arrêté : `[Tactical] execution: … unavailable`, ou aucune action avec des PT restants) ; les PT utilisés.
3. Pour chaque tour du chef, relève : `Operations:`, `[Team] ops reserve`, `[Team] ally plans cost`, et les coupures de sa propre recherche (`SEARCH CUT [livre]` avec « global cap »).
4. Les scripts `timeline.py`, `bulbscan.py`, `bulbstats.py` et `opsdist.py` de `refactoring/sondes/bulbes-compteur/` sont un point de départ. Ils ne sont pas maintenus : chemins absolus à adapter, et ils datent d'avant la ligne `[Bulb] … ops`.
5. Compare les deux voies avec ces chiffres. Voie A, le bulbe cherche seul : le chef récupère le coût des plans et la réserve ; chaque bulbe paie sa recherche et reporte son coût sur le suivant ; le risque est le dernier bulbe de la manche coupé. Voie B, plans gardés : le chef paie les plans ; le risque est le plan périmé, refusé ou arrêté.
6. Écris la décision dans ta réponse, avec ses chiffres : opérations à l'entrée de chaque bulbe, coupures, tours perdus. Étiquette chaque chiffre (mesuré, déduit, supposé). Arrête-toi là : la décision est soumise à l'éleveur avant tout code.

### Passe 2, voie A — `fix(bulbes): le bulbe cherche son plan lui-même`

1. Écris les tests de la voie A (section suivante) et vois-les échouer.
2. Dans `playBookTurn`, n'appelle plus `armAllyPlansReserve` (`BookTurn.ts:62`) ni `planForAllies` (`BookTurn.ts:116`).
3. Dans `playBulbTurn` (`BulbTurn.ts:26-48`), ne lis plus de plan du chef : plus d'appel à `followerPlanning` ni à `followLeaderPlan`. Le bulbe observe toujours (`observeForBulb`), lance son livre (`planWithBook`), et sans plan du livre le repli (`planAct`). Garde le plafond de carte relatif de la fiche 303. Le journal des messages reçus (`logTeamMessages`) part avec la lecture du plan : dis-le dans ta réponse.
4. Garde l'interrupteur petit : ne supprime ni `TeamPlans.ts`, ni `AllyPlanReserve.ts`, ni leurs tests unitaires. C'est la fiche 305, après validation en combat.
5. Les constats 1, 2 et 3 sont sans objet dans cette voie : n'y touche pas.
6. Documents : `docs/strategies.md` (paragraphe « Équipe, chef et bulbes », ligne 32 ; ligne 113 du tableau, qui cite la réserve) ; `docs/observation-et-faisceau.md` (réserve du chef, ligne 292 ; « Début du tour du chef », ligne 295 ; « Après le plan », ligne 308 ; « Plan du chef reçu », ligne 323 ; « Tour d'un bulbe », ligne 328). Une ligne dans `ChangeLog.md`. `// file version: N` incrémenté.
7. Dans le message de commit, la ligne `Stratégie:` donne les deux effets : le chef gagne le coût des plans et la réserve ; chaque bulbe paie sa recherche.

### Passe 2, voie B — plans gardés et corrigés

Un commit par point, dans cet ordre. Chaque point a son test, vu en échec d'abord.

1. Recharges de l'allié. Dans `viewOf` (`TeamPlans.ts:177-186`), donne à l'allié des puces dont `currentCooldown` vaut `max(0, chip.currentCooldownOf(allié) - 1)` (`currentCooldownOf` : `types/leekwars.d.ts:107`). Sans cette fonction : aucun plan pour cet allié. Pour une puce à recharge d'équipe (invocation), pas de « moins 1 » pour un allié qui joue dans la même manche. Garde l'identité des objets puce de `view.chips` (le catalogue les indexe par objet). C'est le préalable du point 4.
2. Ligne de vue vue de l'allié. `Field.lineOfSight(from, to, me.id)` à `BookPlanner.ts:244` (`me` est la vue de l'entité planifiée). Pour mon propre plan et pour un bulbe qui joue son tour, le résultat est le même qu'avec deux arguments.
3. Repli. Quand `executeTacticalPlan` d'un plan du chef s'interrompt avant sa première action payante (case bloquée ou non atteinte, puce ou tir refusé : `BulbTurn.ts:37-40`), relance le livre du bulbe depuis l'état réel.
4. Verdict « rien » (constat 1). Quand le livre du chef est complet et ne trouve rien d'utile pour un bulbe, pose sur le tableau un verdict daté au lieu de vider l'entrée (`TeamPlans.ts:239-243`). Le bulbe qui le lit dans le même état (mêmes contrôles que `bindPlan` : même tour, même case, ennemis listés à leur case) saute son livre seulement, et fait ce que le chemin principal fait après un livre nul (aujourd'hui : `planAct`). Ne pose pas de verdict quand le livre du chef a été coupé ou sa carte tronquée. Ne retire pas le plan B ici.
5. Mesure censurée (constat 2). Dans `planForAllies`, ne baisse pas la réserve sur une mesure censurée : si, après un plan, `System.operations` atteint `maximum × TEAM_PLANS` (plan ou carte coupé), note le plus grand de la mesure et de la réserve en vigueur. Écris ce choix dans une fonction pure, à côté de `allyPlansReserve` (`AllyPlanReserve.ts:37-42`).
6. Alliés planifiables (constat 3). Vérifie que la fiche 301 l'a livré : seul un bulbe de notre éleveur arme la réserve et reçoit un plan. S'il reste un cas (un bulbe dont l'invocateur n'est pas à nous reçoit un plan, ou la réserve est posée sans allié planifiable), corrige-le avec la même règle que la fiche 301 (`farmerID` de l'invocateur, `entity.summoner`).
7. Documents et `ChangeLog.md` à chaque commit, mêmes paragraphes que la voie A.

Les points 1, 2 et 3 viennent de la fiche 301 (sa variante « si les plans sont gardés », ses constats 4, 5 et 3). Ils valent pour les bulbes dès que leurs plans sont gardés. Si la fiche 301 les a déjà livrés à la demande de l'éleveur, vérifie-les et passe au point 4.

## Tests de régression attendus

Aides disponibles dans `tests/team-plans.test.mjs` (existe) : `teamWorld`, `playAs`, `playBulb`, `withClock`.

- **Voie A, test 1** — `tests/team-plans.test.mjs`. Monde tiré du combat 55084891, manche 10 (cases relevées par `refactoring/sondes/equipe-protocole/v5-combat-55084891-t10.mjs` : chef en 321, ennemi en 309, un bulbe va de 443 à 391, l'autre de 460 à 408) : le premier bulbe se pose sur la ligne du second vers le chef. Attendu : le second bulbe soigne quand même le chef, depuis une autre case. Échoue aujourd'hui : plan du chef exécuté tel quel, puis `chip unavailable: bandage`, 4 PT inutilisés.
- **Voie A, test 2** — même fichier. Deux bulbes dont le meilleur tir part de la même case. Attendu : le second joue (il tire depuis une autre case). Échoue aujourd'hui (script non conservé : deux plans vers (5,4), le second bulbe fait 0 action, 10 PT restants ; sans plan, il tire deux fois).
- **Voie A, test 3** — même fichier. Tour de Kassbi avec un bulbe vivant : aucune ligne `[Team] plan sent`, aucune ligne `[Team] ops reserve`, `searchGlobalCap()` à 0,95 pendant la recherche. Tour du bulbe : une ligne `[Book] chosen`. Échoue aujourd'hui (tests existants des lignes 138 et 254).
- **Voie A, tests existants dont l'attendu change.** Ceux qui attendent `[Team] plan sent to #9 (bulb)` après `kassbi.turn`, ou un plan lu par le bulbe : `tests/team-plans.test.mjs`, lignes 138, 148, 192, 309, 322 et 392 ; `tests/team-messages.test.mjs`, ligne 70. Réécris-les en gardant leur intention, ou retire ceux qui n'en ont plus, et nomme-les dans ta réponse. Les tests qui appellent `planForAllies` ou `followLeaderPlan` directement (lignes 105, 207, 339, 358) restent verts tant que le code existe.
- **Voie B, point 1** — même fichier. Un objet puce partagé dont `currentCooldown` dépend de `Fight.me` et `currentCooldownOf` de l'entité. Cas A : le plan envoyé ne contient pas la puce en recharge chez l'allié. Cas B : il contient la puce prête de l'allié alors que celle du chef est en recharge. Échoue aujourd'hui (script non conservé ; combat 55084979, tour 3 : « chip not ready »).
- **Voie B, point 2** — même fichier. Monde de `refactoring/sondes/equipe-protocole/v1-ligne-de-vue.mjs` : chef sur le segment allié → ennemi, allié à 2 PM, arme à ligne de vue. Attendu : le plan envoyé ne tire pas depuis la case alignée derrière le chef ; il choisit la case décalée. Échoue aujourd'hui.
- **Voie B, point 3** — même fichier. Le monde du test 1 de la voie A. Attendu : après l'arrêt du plan du chef, le second bulbe relance son livre et soigne depuis une autre case. Échoue aujourd'hui.
- **Voie B, point 4** — même fichier. Verdict nul posé au tour courant, état inchangé : `playBulbTurn` ne construit pas de livre (aucune ligne `[Book] profile`) et joue comme après un livre nul. Ennemi déplacé depuis : le bulbe refait son livre. Échoue aujourd'hui : le bulbe refait toujours son livre.
- **Voie B, point 5** — même fichier. Fonction pure : réserve 600 000, mesure 550 000, censurée : rend 600 000 ; mesure 500 000, non censurée : rend 500 000. Échoue aujourd'hui : la fonction n'existe pas, et le code note 550 000 dans le premier cas.
- **Voie B, point 6** — même fichier. Kassbi avec un poireau d'un autre éleveur : aucune ligne `ops reserve`, plafond lu pendant la recherche à 0,95 ; avec le bulbe de ce poireau : aucune ligne `plan sent to`. Passe déjà si la fiche 301 est intégrée.

Validation en combat. Tu ne lances aucun combat. Donne à l'éleveur ce qu'il doit relever, version actuelle puis version migrée. Voie A : plus de `[Team] plan sent` ni de `ops reserve` ; une ligne `[Book] chosen` à chaque tour de bulbe ; aucun `chip unavailable` en tour de bulbe ; `Operations:` du chef en baisse de 10 à 28 % ; PT utilisés par les bulbes au moins égaux aux 34 % de référence. L'étude proposait un combat de test de Kassbi avec `puny_bulb` contre un bot soigneur ; un combat de test n'est pas archivé par le workflow (constaté sur le combat 55086002) : l'éleveur fournit alors ses journaux, ou joue des combats du jardin, qui sont archivés.

## Risques et points d'attention

- À VÉRIFIER AVANT D'AGIR : le constat 3 est déjà traité par la fiche 301 (commits « chaque poireau allié cherche son plan » et « réserve, plans et élection limités aux entités de notre éleveur »). La fiche d'origine le demandait une seconde fois, avec un autre critère (invocateur parmi nos poireaux, ou profil annoncé). Ici il devient une vérification (voie B, point 6).
- À VÉRIFIER AVANT D'AGIR : le constat 1 suppose que `planWithBook` rend null quand le meilleur enchaînement ne fait rien (`BookPlanner.ts:378-382`). La fiche 106 retire cette sortie : le livre rend alors un plan vide. Si la fiche 106 est intégrée, `planForAllies` envoie ce plan vide et le bulbe l'exécute tel quel : le recalcul redondant disparaît sans verdict. Relis `planWithBook` avant le point 4 de la voie B ; s'il ne rend plus null dans ce cas, le point 4 se réduit à un test.
- **Voie B, point 4.** Si le verdict du chef est faux (recharges lues chez le chef, bulbe déplacé), le bulbe perd une action : 2 verdicts sur 6 étaient contredits par le livre du bulbe (mesuré). D'où l'ordre : fiche 101, point 1, puis point 4, et le contrôle d'état.
- **Voie B, point 5.** Une réserve trop haute persiste jusqu'au premier plan complet ; elle reste bornée à la moitié du plafond global.
- **Voie B, point 6.** Si `summoner` est absent pour un bulbe à nous, il perd le plan du chef et cherche seul : c'est le repli déjà testé.
- **Voie A.** Aucune coordination entre bulbes : chacun cherche sur l'état réel, donc pas de collision, mais chaque bulbe qui cherche reporte environ 0,44 M sur le suivant (mesuré avant la fiche 303). À 3 bulbes vivants, le dernier dépend du plafond relatif de la fiche 303 : vérifie-le dans les mesures de la passe 1. Retour arrière simple : la voie A est un interrupteur de quelques lignes, à valider en combat avant la fiche 305.
- **Mesures.** Aucun combat archivé ne porte le code actuel au moment de l'étude : tous les chiffres de cette fiche décrivent des versions antérieures. La passe 1 les remplace.
- **Sondes.** Les scripts de `refactoring/sondes/` sont des points de départ non maintenus (chemins absolus à adapter, `dist/` compilé pour les `.mjs`).

## Fichiers concernés (prévision)

- Passe 1 : aucun fichier.
- Voie A : `src/Brain/BookTurn.ts`, `src/Team/BulbTurn.ts`, `tests/team-plans.test.mjs`, `tests/team-messages.test.mjs`, `docs/strategies.md`, `docs/observation-et-faisceau.md`, `ChangeLog.md`.
- Voie B : `src/Team/TeamPlans.ts` (points 1, 4, 5 et 6), `src/Team/AllyPlanReserve.ts` (points 5 et 6), `src/Team/BulbTurn.ts` (points 3 et 4), `src/Classes/Plannification/BookPlanner.ts` (point 2, ligne 244 ; fichier du couloir FSC), `tests/team-plans.test.mjs`, `docs/strategies.md`, `docs/observation-et-faisceau.md`, `ChangeLog.md`.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- selon la décision : `fix(bulbes): le bulbe cherche son plan lui-même` ou les correctifs des plans gardés, un commit par changement

## Hors périmètre

- Une réserve « bulbes » chez le chef.
- Un terme leurre.
- Un protocole d'« intentions » diffusées en fin de tour (case finale, dégâts par ennemi) : ces valeurs sont déjà visibles par quiconque joue après ; gain nul.
- Retirer le plan B après un livre nul : c'est la fiche 106, une seule décision pour le chef et pour le bulbe, pas une règle propre au bulbe.
- Supprimer le code devenu mort (`TeamPlans.ts`, `AllyPlanReserve.ts`…) : fiche 305, après validation en combat.

## Critères de fin

- La décision est écrite avec ses chiffres (opérations à l'entrée de chaque bulbe, coupures, tours perdus) dans la réponse, et soumise à l'éleveur avant le code.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- La passe 1 ne modifie aucun fichier. La passe 2 ne commence qu'avec la réponse de l'éleveur.
- Voie B, point 2 : touche `src/Classes/Plannification/BookPlanner.ts` (couloir FSC) : ne pas intégrer pendant une fiche FSC en cours.

## À trancher par l'éleveur

Après la passe 1 : garder le plan du chef pour les bulbes (corrigé), ou laisser chaque bulbe chercher seul ? Il faut d'abord au moins 10 combats archivés avec bulbes sur la version courante ; un combat de test n'est pas archivé par le workflow.

Sans réponse, l'agent applique la lecture écrite dans « Travail demandé », le dit dans sa réponse, et ne fait rien d'irréversible sur ce point.

## Décision de l'éleveur (30 novembre 2026) : voie A

Le bulbe cherche son plan lui-même ; la cible désignée par le chef (`followerFocus`) est gardée. Motif mesuré en J3 (`f877e74`) :
la réserve des plans de bulbe coupe la recherche du chef (6,1 % des tours planifiés de Kassbi seul, 30 % en combat d'éleveur,
contre 1,0 % et 1,5 % en J2) ; plans de bulbe du chef ×1,49 en médiane ; un bulbe n'emploie que 11 % de son budget.

## Passe 1 faite le 30 novembre 2026 (agent `stratege`, aucun fichier modifié)

Sur les 45 combats qui portent `[Bulb] … ops` (J1 : 21 ; J2 : 24, dont 3 d'éleveur). `src/Team/` n'a pas changé depuis J2 (vérifié) :
les mesures de J2 valent pour le code actuel. Recommandation du stratège : **voie A** (le bulbe cherche seul), décision de
l'éleveur à prendre.

- **Plan du chef, J2 (mesuré).** 35,5 % des opérations du chef dans les tours avec bulbes (Kassbi seul ; 30,5 % en éleveur) ; réserve
  médiane 13,1 %, plafond de recherche du chef 82 % au lieu de 95 %, 4 recherches du chef coupées. Plans jetés : 14 refusés (5,2 M), 27
  arrêtés à l'exécution (9,5 M).
- **Arrêts sur état périmé (mesuré).** 27 tours de bulbe sur 603 en J2 (`shot cell blocked` 20, `chip unavailable: bandage` 7), tous de
  rang 2 ou plus, 0 PT dépensé : 108 PT perdus, dont 45 PT d'actions prévues. Aucun arrêt sur les 59 recherches propres de J2.
- **Recharges (mesuré).** `BookPlanner.ts` lit `chip.currentCooldown` (celles du chef) pour les puces du bulbe : explique les 14 refus.
  Protéine du bulbe prête mais vue en recharge dans 182 tours, jamais lancée ; perte estimée à environ 4 protéines (déduit).
- **Recherche propre d'un bulbe.** Environ 0,5 M d'opérations (médiane 499 k en J2, mesuré) ; report sur le bulbe suivant 117 k en
  médiane (24 %), et non 0,44 M comme le dit la fiche. Aucun tour de bulbe à 80 % ou plus en J2 (maximum 56 %). Voie A simulée sur les
  517 tours de bulbe de J2 (déduit) : fin de tour au plus 59 % (central) à 68 % (pessimiste), environ 79 % à 8 bulbes vivants.
- **Gain attendu de la voie A (déduit).** Chef −30 à −36 % d'opérations dans les tours avec bulbes, plafond rendu à 95 %, arrêts et
  refus supprimés par construction ; PT des bulbes 27,3 % → environ 29,7 % (supposé).
- **Chiffres de la fiche dépassés.** Report 0,44 M (0,12 M en J2), baisse du chef 10 à 28 % (29 à 36 %), PT des bulbes 34 % (27,3 %),
  verdict nul (4 cas en J2, rendu sans objet par la fiche 106).
- **Test de plus proposé** : d'après 55109809 tour 4, protéine du bulbe prête, celle de Kassbi en recharge, Kassbi non boosté : le
  bulbe lance la protéine (échoue aujourd'hui).
- **Questions à l'éleveur.** Voie A ou B ; garder `followerFocus` en voie A (conseillé : oui) ; Poireautecteur portera-t-il une
  puce d'invocation (1 M d'opérations : 2 à 3 bulbes qui cherchent seuls finiraient vers 77 à 89 %, déduit) ; perte des lignes
  `[Team] message from` dans les tours de bulbe ; au moins 10 combats avec bulbes pour valider, avant la fiche 305.
- **À relever en combat (valeurs de J2).** `[Team] plan sent` et `ops reserve` : 291 et 264 tours sur 322, attendu 0 ; arrêts en
  tour de bulbe : 27 sur 603, attendu 0 ; fin de tour `[Bulb] … ops` : médiane 13 %, maximum 56 %, attendu médiane 20 à 26 %,
  maximum 68 % au plus (alerte à 80 %) ; `Operations:` du chef dans les tours avec bulbes : médiane 1,62 M, baisse attendue de 29 à
  36 %.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`). Scripts conservés sous `refactoring/sondes/bulbes-compteur/` : `bulbstats.py`, `bulbscan.py`, `timeline.py`, `opsdist.py`. Non conservés : `reserve_probe.mjs`, `probe5-allies-etrangers.mjs`, le « script des livres d'alliés ».

<details>
<summary>Constat 1</summary>

Recompte (bulbstats.py et script des livres d'alliés) : le chef a calculé 33 livres d'allié (6 341 815 + 4 997 563 ops), 27 plans envoyés, 6 verdicts « does nothing » (55084891 T6, T13 deux fois, T19, T27 ; 55084979 T2), 16 cartes d'allié coupées. Doublons vrais, livre presque identique des deux côtés : T6 #2 (266 679 puis 266 171), T13 #3 (249 577 puis 252 591), T27 #7 (309 309 puis 314 077), 55084979 T2 (382 140 puis 379 293), tous suivis du plan B (3 fois immobile, 1 fois 1 PM). Contre-exemples : T19 #6, le livre du chef trouve `ally heal:bandage>#0 29.6` sans déplacement, le jette comme « does nothing », et le bulbe, en recalculant, lance le bandage ; T13 #2, le bulbe trouve un plan après un verdict nul du chef. La cause est le défaut d'un autre lot (plan de soutien seul, sans bouger, pris pour « ne fait rien »), auquel s'ajoute la lecture des recharges de l'allié par le chef.

</details>

<details>
<summary>Constat 2</summary>

Code : src/Team/TeamPlans.ts:253 (costs.push même si le plan ou la carte est coupé), :257 (noteAllyPlansCost), src/Team/AllyPlanReserve.ts:67-69 (la mesure écrase l'amorce). La sonde reserve_probe.mjs, relancée, rejoue une arithmétique (cost = min(coût réel, place)), pas planForAllies : elle retire le dépassement de garde du chef (10 000) à chaque tour et oublie celui du livre de l'allié, qui dépasse TEAM_PLANS du même ordre. En reprenant le calcul : mesure suivante = réserve x max - dépassement du chef + dépassement de l'allié, soit la réserve à quelques milliers d'ops près, sans dérive systématique. Le second scénario (plan coupé d'emblée au tour d'invocation, mesure d'environ 100 000, réserve à 3 %) est possible dans le code, mais se corrige seul au premier tour où le chef ne sature pas.

</details>

<details>
<summary>Constat 3</summary>

Code : src/Team/AllyPlanReserve.ts:51 (tout allié vivant arme la réserve), src/Team/TeamPlans.ts:213-219 (bulbe = profil des bulbes sans regarder l'invocateur ; poireau sans annonce : continue sans mesure), :255 (aucune mesure, donc amorce au tour suivant). Sonde probe5-allies-etrangers.mjs relancée sur dist : 3 tours à « primer ... leader search cap 75.0 % » avec un poireau étranger ; avec son bulbe : « plan sent to #10 (bulb) ... board + message », réserve mesurée 5,5 %. La même perte touche nos propres poireaux au tour 1 quand le chef joue avant l'annonce du profil.

</details>

<details>
<summary>Constat 4</summary>

Confirmé. (1) Mêmes valeurs des deux côtés : combat 55084891, le chef note pour un bulbe « ally boost:protein>#0 81.2 … s 82.5 » (action 191) et un bulbe sans plan trouve seul « ally boost:protein>#0 81.2 … s 82.5 » (action 195). (2) Coût recalculé sur les lignes `[Book] ops` des plans d'alliés : 55084979, 13 plans de 321 267 à 447 609 ops, 27,6 % des opérations du chef ; 55084891, 20 plans de 249 577 à 361 889, 11,6 %. (3) Double paiement non relevé par l'auditeur : le bulbe paie toujours son observation avant de lire le plan (BulbTurn.ts:32 puis 33) et le chef paie la même carte pour lui (TeamPlans.ts:230). (4) Les défauts de ce lot (recharges, ligne de vue, collisions, état périmé, ordre de jeu, réserve) viennent tous du fait de planifier pour une autre entité depuis un autre tour. Deux corrections. (a) « Le bulbe a son propre compteur d'opérations » est inexact : voir le constat nouveau (cumul hôte de la manche conservé). (b) La proposition « intentions diffusées en fin de tour : case finale, dégâts par ennemi » ne porte aucune information non plus : en fin de tour ces valeurs sont déjà réalisées et visibles par quiconque joue après.

</details>
