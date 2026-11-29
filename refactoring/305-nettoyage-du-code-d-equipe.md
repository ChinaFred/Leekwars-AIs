---
id: "305"
titre: "Supprimer le code d'équipe que plus rien n'appelle"
couloir: EQP
priorite: P2
moteur: opus
reflexion: medium
taille: M
depend_de: [304]
parallele_avec_precedente: non
etat: a-faire
---
# 305 · Supprimer le code d'équipe que plus rien n'appelle

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (304) | Non : même couloir. |
| Dépend de | 304 |
| Débloque | aucune |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Après les fiches 301, 302 et 304 validées en combat, supprimer le code mort (plans d'alliés, réserve, options `focus` et `allyAid` du livre, `Probe_Team.ts`), ses tests, et mettre à jour les deux documents.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité majeure, effort L

Source : vérification « equipe-protocole », verdict 9 ; constats d'audit : equipe-communication-8.

**Ce qui est établi.** Le plan complet calculé par le chef n'apporte à l'allié aucune information qu'il n'a pas : mêmes données visibles, même livre, mêmes valeurs. Il ne coordonne rien (plans indépendants sur le même état, pas d'ordre de jeu) et coûte au chef 0,25 à 0,45 M ops par allié et par tour, plus la réserve.

**Ampleur.** Mesuré : 11,6 % et 27,6 % des opérations du chef dans les 2 combats à plans ; réserve : 15 tours de Kassbi sur 785 à 3 M dépassent 75 % du total (1,9 %, mon recomptage ; l'auditeur écrivait 1 sur 631 et 4 sur 785 pour la seule recherche). Bénéfice mesuré des plans : aucun ; 1 plan sur 27 refusé, 1 sur 26 joué sur un état périmé.

### Constat 2 — audit, gravité mineure (prouve-par-lecture)

Source : constat d'audit equipe-communication-12, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Commentaires et documents en retard sur les sources officielles ; Probe_Team.ts n'a plus d'objet

**Emplacements.** src/Team/TeamChannel.ts:9-16, src/Team/TeamRoles.ts:9, src/Team/TeamPlans.ts:34, src/Team/TeamPlans.ts:353-354, docs/strategies.md:32, src/Main/Probe_Team.ts:51-69, README.md:30

**Effet.** Des hypothèses du protocole restent écrites comme ouvertes alors qu'elles sont tranchées ; un fichier de sonde reste déployé sur le site et perd tout combat où il serait équipé.

## Travail demandé

**Pour le constat 1.** Comparaison sur le code actuel. (1) ACTUELLE : coût chef 0,25 à 0,45 M par allié + carte de l'allié + réserve ; fragile à l'ordre de jeu (valable seulement pour qui joue après le chef dans la même manche sans qu'un ennemi listé bouge) ; elle CRÉE sur-mise à mort et collisions (plans périmés), concentration par filtre dur. (2) INTENTIONS : coût négligeable (sendAll 40 ops, une lecture 100 + 100 par message), robuste à l'ordre si elles sont datées ; mais le contenu demandé (cible, dégâts, case finale, PV) est observable après coup : gain nul pour la manche en cours ; seule une intention pour le tour SUIVANT serait nouvelle, et elle est spéculative (l'ennemi bouge dans 64,9 % de ses tours). (3) AUCUN MESSAGE : coût nul pour le chef, robuste par construction ; sur-mise à mort et collisions impossibles pour les actions déjà jouées puisque chaque entité cherche sur l'état réel ; la concentration ne vient que du score. RECOMMANDATION : (3). Migration la plus courte : étape 1 (2 fichiers), dans Brain/BookTurn.ts ne plus appeler `armAllyPlansReserve`, `planForAllies` ni `followerPlanning`, et dans Team/BulbTurn.ts appeler `planWithBook` sans plan du chef ; étape 2, retirer `focus` et `allyAid` (equipe-communication-7) ; étape 3, corriger le budget des tours de bulbe (constat nouveau) ; étape 4, supprimer le code mort (TeamPlans.ts, AllyPlanReserve.ts, TeamProfiles.ts, TeamOrders.ts, TeamChannel.ts, options `focus` et `allyAid` du livre, `searchReserve`), leurs tests, et mettre à jour docs/strategies.md et docs/observation-et-faisceau.md. Un commit par changement de stratégie.

**Pour le constat 2.** Mettre à jour les commentaires de TeamChannel, TeamRoles, TeamPlans et le paragraphe Équipe de docs/strategies.md avec les faits du moteur (références des fichiers Java) ; corriger le motif de bindPlan ; retirer Probe_Team.ts et sa ligne du README.

## Tests de régression attendus

- **Constat 1.** Trois tests qui échouent aujourd'hui : monde de 55084891 manche 10 (le second bulbe soigne), monde de v2 (le suiveur frappe l'ennemi non protégé), probe5 (plafond de recherche à 0,95 avec un allié étranger). Combat de validation : A. combat de test Kassbi avec puny_bulb contre un bot soigneur, version actuelle puis migrée : plus de `[Team] plan sent` ni `ops reserve`, `[Book] chosen` à chaque tour de bulbe, aucun `chip unavailable` en tour de bulbe, `Operations:` du chef en baisse de 10 à 28 %, PT utilisés par les bulbes au moins égaux aux 34 % de référence. B. combat d'éleveur du jardin Kassbi + Poireautecteur (archivé) : `[Book] chosen` à chaque tour des deux poireaux, dégâts par cible et tours sans action relevés.

## Risques et points d'attention

- **Constat 1.** Aucune concentration imposée : effet inconnu faute de combat d'équipe. À 3 bulbes vivants, le dernier bulbe de la manche n'a plus de place pour sa carte de danger tant que le budget des tours de bulbe n'est pas corrigé (étape 3, à livrer avec l'étape 1). Retour arrière simple : l'étape 1 est un interrupteur de quelques lignes, à valider avant l'étape 4.

## Fichiers concernés (prévision)

- src/Team/*.ts
- src/Main/Probe_Team.ts
- src/Classes/Plannification/BookPlanner.ts et BookBeam.ts (options mortes)
- tests/team-*.test.mjs
- docs/strategies.md
- docs/observation-et-faisceau.md
- README.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `refactor(equipe): retire le code des plans d'alliés devenu mort` (aucun changement de comportement)

## Hors périmètre

- Supprimer avant la validation en combat des fiches 301, 302 et 304.

## Critères de fin

- Ne supprimer que ce que la décision de la fiche 304 rend réellement mort : lister les fichiers gardés et pourquoi.
- Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours.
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

1) TeamChannel : le coût de getMessages (100 + 100 par message) n'est pas dit ; « author : l'entité alliée » est faux côté moteur (un ennemi peut envoyer par sendTo). 2) TeamRoles : « Registers (non confirmé en TypeScript) » alors que leekwars.d.ts officiel documente Registers (l.1132-1161 : stockage par entité, conservé d'un combat à l'autre). 3) TeamPlans et strategies.md listent comme non vérifiés l'ordre de jeu, la réception et la valeur de CUSTOM : le moteur les donne (StartOrder, NetworkClass, FightConstants MESSAGE_CUSTOM = 13). 4) strategies.md, même paragraphe : « PT/PM d'un allié = maxTP/maxMP » puis « PT = plus grand tp vu, la doc TypeScript n'a pas de PT totaux ». 5) bindPlan rend « chip not ready » pour une case de tir ou finale inconnue (probe6, cas 5). 6) Probe_Team.ts (point d'entrée déployé) ne joue aucune action et écrit `Registers.set` à chaque tour (stockage persistant entre combats) ; ses trois questions ont une réponse officielle (Network documenté, Registers par entité, ordre de jeu par StartOrder et `turnOrder`). Aucune IA active n'utilise Registers (grep).

</details>
