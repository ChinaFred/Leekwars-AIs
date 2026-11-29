---
id: "304"
titre: "Bulbes : décider sur mesures entre le plan du chef et la recherche propre"
couloir: EQP
priorite: P2
moteur: fable
reflexion: xhigh
taille: M
depend_de: [303, 01, 101]
parallele_avec_precedente: non
etat: a-faire
---
# 304 · Bulbes : décider sur mesures entre le plan du chef et la recherche propre

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (303) | Non : même couloir. |
| Dépend de | 303, 01, 101 |
| Débloque | 305 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Deux vérifications de l'étude divergent : l'une recommande que chaque entité, bulbes compris, cherche seule ; l'autre demande de ne pas basculer avant d'avoir les mesures `[Bulb] ops` (chaque bulbe qui cherche reporte environ 0,44 M d'opérations sur le suivant). Lire au moins 10 combats avec bulbes, décider, puis appliquer : soit le bulbe cherche seul, soit le plan du chef est gardé et corrigé (verdict « rien » transmis, réserve seulement pour les alliés planifiables, mesure censurée ignorée).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 4 ; constats d'audit : execution-repli-budget-7.

**Ce qui est établi.** Quand le livre du chef conclut « rien d'utile » pour un bulbe, le tableau est vidé ; le bulbe refait le même livre, puis le plan conjoint et le plan B. Correction du chiffre : sur les 12 tours de bulbe « livre : rien, puis plan B », 6 seulement suivent un verdict du chef (les 6 autres suivent une carte d'allié coupée à l'ancien plafond de 60 %), et sur ces 6 verdicts, 2 sont CONTREDITS par le livre du bulbe.

**Ampleur.** MESURE : 4 recalculs vraiment redondants sur 49 tours de bulbe (8 %), environ 0,38 M (livre) + 0,17 M (plan B) chacun ; 1 cas sur 13 tours au dernier combat avec bulbes. Aucun effet en combat mesuré (le tour de bulbe le plus cher finit vers 70 %). Avec un ordre « rester » accepté tel quel, 2 actions utiles sur 6 auraient été perdues.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 5 ; constats d'audit : mesures-ops-8.

**Ce qui est établi.** La mesure qui fixe la réserve des plans d'alliés est censurée par le plafond : un plan coupé à TEAM_PLANS est noté comme un coût réel et remplace l'amorce de 20 %. La réserve ne peut donc pas apprendre un besoin supérieur à la place qu'elle a laissée tant que le chef sature. Correction : « elle ne peut que baisser » est un artefact de la sonde.

**Ampleur.** MESURE : aucune ligne `[Team] ops reserve` ni `ally plans cost` dans l'archive (0 combat du code actuel). Fréquence de la condition : 1 coupure au plafond de 95 % sur toute l'archive (55085491 T1) ; 15 tours sur 785 à 3 M finissent à 75 % ou plus (1,9 %, borne haute recalculée par opsdist.py). Il faut deux tours saturés de suite pour qu'un allié perde son plan : SUPPOSE, jamais observé.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 7 ; constats d'audit : equipe-communication-5.

**Ce qui est établi.** La réserve des plans d'alliés est armée dès qu'un allié est vivant, même s'il ne recevra jamais de plan (poireau d'un autre éleveur, ou allié sans profil annoncé au tour 1) : faute de mesure, l'amorce de 20 % revient à chaque tour. Et tout bulbe allié, même étranger, reçoit un plan calculé et diffusé. Correction : le chef ne « perd pas 20 % de sa recherche à chaque tour », son plafond passe de 95 à 75 %, ce qui ne le limite que dans de rares tours.

**Ampleur.** MESURE : 3 combats sur 443 avec des alliés d'autres éleveurs (0,7 %), tous antérieurs au module d'équipe : jamais observé avec ce code. Le plafond de 75 % n'aurait limité le chef que dans 0,5 % (auditeur) à 1,9 % (borne haute recalculée) des tours à 3 M. Plan d'un bulbe étranger : 250 à 448 k ops par plan (MESURE sur nos bulbes), sans effet de jeu sauf le report hôte sur nos propres bulbes.

### Constat 4 — confirmé avec corrections, gravité majeure, effort L

Source : vérification « equipe-protocole », verdict 9 ; constats d'audit : equipe-communication-8.

**Ce qui est établi.** Le plan complet calculé par le chef n'apporte à l'allié aucune information qu'il n'a pas : mêmes données visibles, même livre, mêmes valeurs. Il ne coordonne rien (plans indépendants sur le même état, pas d'ordre de jeu) et coûte au chef 0,25 à 0,45 M ops par allié et par tour, plus la réserve.

**Ampleur.** Mesuré : 11,6 % et 27,6 % des opérations du chef dans les 2 combats à plans ; réserve : 15 tours de Kassbi sur 785 à 3 M dépassent 75 % du total (1,9 %, mon recomptage ; l'auditeur écrivait 1 sur 631 et 4 sur 785 pour la seule recherche). Bénéfice mesuré des plans : aucun ; 1 plan sur 27 refusé, 1 sur 26 joué sur un état périmé.

## Travail demandé

**Pour le constat 1.** Ne rien envoyer tant que le test d'inaction (soutien d'allié seul) et la lecture des recharges de l'allié ne sont pas corrigés. Ensuite : poser sur le tableau le verdict daté « livre complet, rien d'utile » ; le bulbe qui le lit dans le même état (contrôles de bindPlan) saute SON LIVRE seulement et suit ce que le chemin principal fait après un livre nul. Supprimer aussi le plan B relève du constat « le meilleur enchaînement ne fait rien » (autre lot) : une seule décision pour le chef et le bulbe, pas une règle propre au bulbe.

**Pour le constat 2.** Dans planForAllies, ne pas baisser la réserve sur une mesure censurée : si après le plan System.operations atteint maximum x TEAM_PLANS (plan ou carte coupé), noter max(mesure, réserve en vigueur). Extraire ce choix dans une fonction pure à côté de allyPlansReserve. Aucune décision tactique en jeu.

**Pour le constat 3.** Un allié est « planifiable » s'il est un bulbe dont l'invocateur (entity.summoner, getSummoner 15 ops) est l'un de nos poireaux, ou un poireau dont le profil est annoncé (announcedProfile non nul). armAllyPlansReserve ne pose la réserve que s'il existe un allié planifiable ; planForAllies ignore les bulbes dont l'invocateur n'est pas à nous. Ordres et profils peuvent continuer d'être diffusés (coût négligeable).

**Pour le constat 4.** Comparaison sur le code actuel. (1) ACTUELLE : coût chef 0,25 à 0,45 M par allié + carte de l'allié + réserve ; fragile à l'ordre de jeu (valable seulement pour qui joue après le chef dans la même manche sans qu'un ennemi listé bouge) ; elle CRÉE sur-mise à mort et collisions (plans périmés), concentration par filtre dur. (2) INTENTIONS : coût négligeable (sendAll 40 ops, une lecture 100 + 100 par message), robuste à l'ordre si elles sont datées ; mais le contenu demandé (cible, dégâts, case finale, PV) est observable après coup : gain nul pour la manche en cours ; seule une intention pour le tour SUIVANT serait nouvelle, et elle est spéculative (l'ennemi bouge dans 64,9 % de ses tours). (3) AUCUN MESSAGE : coût nul pour le chef, robuste par construction ; sur-mise à mort et collisions impossibles pour les actions déjà jouées puisque chaque entité cherche sur l'état réel ; la concentration ne vient que du score. RECOMMANDATION : (3). Migration la plus courte : étape 1 (2 fichiers), dans Brain/BookTurn.ts ne plus appeler `armAllyPlansReserve`, `planForAllies` ni `followerPlanning`, et dans Team/BulbTurn.ts appeler `planWithBook` sans plan du chef ; étape 2, retirer `focus` et `allyAid` (equipe-communication-7) ; étape 3, corriger le budget des tours de bulbe (constat nouveau) ; étape 4, supprimer le code mort (TeamPlans.ts, AllyPlanReserve.ts, TeamProfiles.ts, TeamOrders.ts, TeamChannel.ts, options `focus` et `allyAid` du livre, `searchReserve`), leurs tests, et mettre à jour docs/strategies.md et docs/observation-et-faisceau.md. Un commit par changement de stratégie.

## Tests de régression attendus

- **Constat 1.** Verdict nul posé au tour courant, état inchangé : playBulbTurn ne construit pas de livre (aucune ligne `[Book] profile`) et joue comme après un livre nul ; ennemi déplacé depuis : le bulbe refait son livre.
- **Constat 2.** Fonction pure : (réserve 600 000, mesure 550 000, censurée) rend 600 000 ; (mesure 500 000, non censurée) rend 500 000. Aujourd'hui la première rend 550 000.
- **Constat 3.** Monde de probe5 : Kassbi + poireau sans annonce : aucune ligne `ops reserve`, plafond lu pendant la recherche 0,95 ; avec le bulbe de ce poireau : aucune ligne `plan sent to`.
- **Constat 4.** Trois tests qui échouent aujourd'hui : monde de 55084891 manche 10 (le second bulbe soigne), monde de v2 (le suiveur frappe l'ennemi non protégé), probe5 (plafond de recherche à 0,95 avec un allié étranger). Combat de validation : A. combat de test Kassbi avec puny_bulb contre un bot soigneur, version actuelle puis migrée : plus de `[Team] plan sent` ni `ops reserve`, `[Book] chosen` à chaque tour de bulbe, aucun `chip unavailable` en tour de bulbe, `Operations:` du chef en baisse de 10 à 28 %, PT utilisés par les bulbes au moins égaux aux 34 % de référence. B. combat d'éleveur du jardin Kassbi + Poireautecteur (archivé) : `[Book] chosen` à chaque tour des deux poireaux, dégâts par cible et tours sans action relevés.

## Risques et points d'attention

- **Constat 1.** Si le verdict du chef est faux (état lu pour le chef, bulbe déplacé), le bulbe perd une action : d'où les préalables et le contrôle d'état.
- **Constat 2.** Une réserve trop haute persiste jusqu'au premier plan complet ; elle reste bornée à la moitié du plafond global.
- **Constat 3.** Si summoner est absent pour un bulbe à nous, il perd le plan du chef et cherche seul (comportement de repli déjà testé) : garder « summoner absent = à nous » pour les bulbes invoqués par ce module.
- **Constat 4.** Aucune concentration imposée : effet inconnu faute de combat d'équipe. À 3 bulbes vivants, le dernier bulbe de la manche n'a plus de place pour sa carte de danger tant que le budget des tours de bulbe n'est pas corrigé (étape 3, à livrer avec l'étape 1). Retour arrière simple : l'étape 1 est un interrupteur de quelques lignes, à valider avant l'étape 4.

## Fichiers concernés (prévision)

- src/Team/BulbTurn.ts
- src/Team/TeamPlans.ts
- src/Team/AllyPlanReserve.ts
- src/Brain/BookTurn.ts
- tests/
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- selon la décision : `fix(bulbes): le bulbe cherche son plan lui-même` ou les correctifs des plans gardés, un commit par changement

## Hors périmètre

- Une réserve « bulbes » chez le chef.
- Un terme leurre.

## Critères de fin

- La décision est écrite avec ses chiffres (opérations à l'entrée de chaque bulbe, coupures, tours perdus) dans la réponse, et soumise à l'éleveur avant le code.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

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
