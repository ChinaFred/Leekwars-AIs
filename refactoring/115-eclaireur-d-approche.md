---
id: "115"
titre: "Un candidat d'approche dans le faisceau, puis l'approche passive jugée par le score"
couloir: FSC
priorite: P2
moteur: fable
reflexion: high
taille: M
depend_de: [105, 114]
parallele_avec_precedente: non
etat: a-faire
---
# 115 · Un candidat d'approche dans le faisceau, puis l'approche passive jugée par le score

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (114) | Non : même couloir. |
| Dépend de | 105, 114 |
| Débloque | 116 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Quand aucun tir n'existe ce tour, le faisceau ne garde qu'une case sans tir, choisie sur la seule note du tour : une approche en deux tours à travers le danger n'est jamais explorée. Ajouter au tour 1 un « éclaireur » (le candidat sans tir non mortel de plus grand progrès) et laisser les tours 2 et 3 décider. Ensuite seulement, faire de l'approche passive un candidat du faisceau.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « tours-simules », verdict 6 ; constats d'audit : faisceau-2.

**Ce qui est établi.** Quand aucun tir n'existe ce tour, le faisceau ne garde au tour 1 qu'une case sans tir : la meilleure sur la seule note du tour (1,25 x progrès - 0,5 x danger), répétée pour chaque variante de boost. Une case qui coûte plus de 2,5 points de danger par case gagnée n'est jamais développée, quel que soit le tir qu'elle ouvre au tour 2. Confirmé. Je corrige trois points : « jamais » ne vaut que pour les tours sans tir, la fréquence annoncée vient de mondes artificiels, et la 2e partie de la proposition ferait perdre les boosts d'ouverture.

**Ampleur.** MESURÉ : 5,8 % des tours sont une attente en lisière sans tir prévu ; ce relevé est compatible avec le défaut, il ne le prouve pas tour par tour. MESURÉ par sonde : 1,25 contre 17,31 sur le scénario. SUPPOSÉ : le gain en combat.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « tours-simules », verdict 5 ; constats d'audit : objectifs-en-combat-3.

**Ce qui est établi.** Deux affirmations. (a) Aucun candidat ne mène vers une meilleure case de tir quand un tir faible existe : les tours simulés repartiraient « toujours » de la case de repli. (b) Les boucliers de la cible sont lus à leur valeur actuelle à tous les tours simulés, sans durée. (b) est exact. (a) est exagéré : le faisceau a exploré l'approche dans le combat même qui sert de preuve, et la cause principale de ce nul est ailleurs.

**Ampleur.** MESURÉ : les faits du combat 55082502. NON VÉRIFIÉ : « 6 guerres d'usure sur 19 combats non gagnés » dues à ce défaut ; l'attribution est une interprétation. SUPPOSÉ : le gain des deux propositions.

### Constat 3 — audit, gravité majeure (mesure-dans-journaux)

Source : constat d'audit execution-repli-budget-6, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** L'approche passive (seuil de 3 tours) court-circuite le livre, n'emploie aucun PT pendant la marche et confie le tir au plan B gelé

**Emplacements.** src/Classes/Plannification/PassiveApproach.ts:15, src/Classes/Plannification/PassiveApproach.ts:26, src/Brain/BookTurn.ts:84, src/Brain/BookTurn.ts:98, src/Classes/Plannification/TacticalStagnation.ts:125

**Effet.** Une décision de déplacement et de ciblage du chemin principal est prise par une règle à seuil (3 tours, 0,75 x mes PV) avec le code du repli gelé ; le livre ne compare jamais cette marche à ses propres plans, et le tir qui suit ignore les combos du livre.

## Travail demandé

**Pour le constat 1.** La plus petite modification de la génération : au tour 1 seulement, ajouter AUX cinq étapes gardées le candidat sans tir non létal de meilleur potentiel « danger mis à part », c'est-à-dire de plus grand progrès (à égalité, le moindre danger), puis garder six nœuds à l'issue du niveau 1 et de nouveau cinq ensuite. C'est le critère que le code applique déjà aux groupes de tir pour le raffinement (`ceilingOf`). Rien n'est retiré ; c'est la valeur des tours 2 et 3 qui décide ; aucun seuil.
Coût mesuré (copie P2, patch-scout.mjs, variante « a ») :
- nœuds : un nœud de plus au niveau 2 quand l'éclaireur existe et n'est pas déjà gardé ; niveau 3 inchangé ;
- tests existants (16 fichiers, 211 tests, 413 faisceaux) : 686 824 unités de travail contre 702 157 (+2,2 %) ; nœuds par niveau 413 / 1 299 / 946 contre 413 / 1 303 / 946 ; aucun test de comportement cassé, 2 compteurs `work` figés à mettre à jour (book-beam-equivalence 11 et 12 : 41 030 devient 50 328 sur le monde le plus lourd) ;
- 1 000 mondes aléatoires : éclaireur ajouté 258 fois, +4,8 % d'unités, niveau 2 de 5 000 à 5 258 nœuds, total meilleur 8 fois (médiane +31,8), pire 0 fois ; scénario : 1,25 devient 17,31 (62,63 avec boosts) ;
- opérations, déduit des journaux : un nœud du niveau 2 coûte 57 138 opérations en médiane (934 tours), soit environ 1,9 % de la limite par tour où l'éclaireur est ajouté ; `affordable` le retire le premier quand le budget manque, puisqu'il est le dernier au classement.
La version de l'auditeur (largeur + 1 à tous les niveaux) coûte +8,1 % sur les tests et +12 % sur les mondes, et casse 14 tests. Une variante qui admet aussi les tirs (étape non létale de plus grand progrès) : +7,3 % sur les tests, 177 nœuds de plus au niveau 2, 32 totaux meilleurs et 1 pire sur 1 000 mondes, 12 tests de compteurs cassés dont un test de réserve du chef (team-plans 15).
Ordre : après la correction des PT simulés et du danger figé, car l'éclaireur fait reposer la décision sur le tour 2.

**Pour le constat 2.** Ne pas ajouter le « progrès en distance de marche crédité au prorata des dégâts manquants » : c'est un nouveau terme heuristique dans le score, coûteux (un parcours inverse par cible et par tour) et sans mesure de gain.
- Pour (a) : laisser la valeur du tour 2 trancher en donnant au faisceau un candidat d'approche (voir le verdict sur faisceau-2 ; sa variante qui admet les tirs couvre « tirer d'ici puis mieux tirer de plus près »), et traiter d'abord la valeur de la victoire et le soin ennemi (autre lot).
- Pour (b) : porter dans `SimEnemy` les boucliers de la cible avec leurs tours restants (effets de l'entité : type, valeur, tours) et résoudre la table du tour k avec le bouclier restant. Modèle exact du moteur, sans seuil. À faire après les corrections de modèle des tours simulés.

**Pour le constat 3.** Faire de la marche vers la zone de tir un candidat du faisceau (progrès = baisse de la distance de marche, passivité = poids), ce qui supprime le seuil. À défaut : après la marche, relancer `planWithBook` depuis la nouvelle case (la carte de début de tour reste valable, comme `startThreat`), et rendre à l'appelant les listes natives déjà obtenues.

## Tests de régression attendus

- **Constat 1.** Scénario de approach.mjs : moi en (2,5), 3 PM, portée 6, ennemi immobile en (14,5), danger 40 à 10 cases ou moins. Le meilleur enchaînement doit finir le tour 1 en (5,5) et tirer au tour 2 (total 17,31) ; aujourd'hui (3,5), total 1,25. Second test : avec protéine et motivation prêtes et un ennemi qui avance, le tour 1 garde ses boosts (total 122,41).
- **Constat 2.** (b) : cible dont le bouclier absolu expire avant mon tour suivant ; le combo du tour 2 simulé doit être lu sans bouclier (dégâts nets supérieurs à ceux du tour 1), et la case finale du tour 1 doit permettre ce combo. (a) : le scénario d'approche du verdict sur faisceau-2.

## Risques et points d'attention

- **Constat 1.** L'éclaireur entre dans le danger au tour 1 pour un tir promis au tour 2 : tant que le danger des tours simulés est figé et que la prévision de tir est fausse une fois sur quatre, il peut payer l'entrée sans toucher. Un nœud de plus dans les tours déjà chargés (18 tours récents sur 934 au-dessus de 80 % des opérations). Une approche en trois tours demande le même ajout au niveau 2 : non mesuré.
- **Constat 2.** (b) : une table de combos par valeur de bouclier, donc plus de tables et d'opérations (non mesuré) ; un ennemi qui relance son bouclier rend la prévision optimiste. (a) : voir faisceau-2.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/PassiveApproach.ts
- src/Brain/BookTurn.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): un éclaireur d'approche au tour 1 du faisceau`
- `fix(tour): l'approche passive devient un candidat du livre` (second temps, après mesure du premier)

## Hors périmètre

- Le « progrès au prorata des dégâts manquants » : nouveau terme heuristique, écarté.

## Critères de fin

- Coût mesuré : environ 57 000 opérations par tour attendues (un nœud de plus au niveau 2).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

LECTURE : BookBeam.ts:1191 (un groupe sans tir par variante), :774-795 (`selectTop` : le meilleur de chaque groupe, puis les suivants par note), :764-767 (`betterStep`).
SCRIPT, refait sur la copie A de dist (approach.mjs de l'auditeur, puis scout.mjs) : ennemi immobile à 12 cases, danger 40 à 10 cases ou moins, 3 PM, portée 6. Largeur 5 : total 1,25, aucun tir en 3 tours. Largeur 60 : 17,31. classify.mjs relancé : 70 mondes sur 600 où un faisceau de largeur 40 fait mieux avec un autre tour 1 ; mais 52 de ces 70 sont des tours AVEC tir. C'est un taux de mondes artificiels (danger en rampe, PV jusqu'à 60), pas un taux de combat.
JOURNAUX (diversity.py, 934 tours récents de Kassbi avec faisceau journalisé) :
- tours sans tir (291) : les cinq enchaînements finissent le tour 1 sur la MÊME case dans 234 cas (80 %) ;
- 54 tours (5,8 %, 19 combats) sont « sans tir, case retenue à danger 0 alors que la zone contient du danger, aucun tir prévu sur tout le meilleur enchaînement » ; séries de 3 tours au plus, l'approche passive prenant le relais (34 plans d'approche passive, 78 « does nothing ») ;
- tours avec tir (643) : plusieurs cases finales dans 41 % des cas ; l'approche n'y est donc pas « jamais explorée » (voir 55082502, tour 7).
PROPOSITION, partie 2 (« un groupe sans tir par case ») : sondée sur la copie P3 (percell.mjs). Ouverture avec protéine et motivation prêtes : le total passe de 122,41 à 102,63 et les boosts quittent le tour 1. Cause : à note égale, `betterStep` garde le moins de PT, donc la variante sans boost. Or 87 tours 1 réels sur 99 sont « sans tir + boost ». À rejeter.

</details>

<details>
<summary>Constat 2</summary>

FAITS du combat 55082502, refaits (f502.py) : nul en 64 tours, 4 143 dégâts infligés, 68 subis, 540 puis 472 PV, étincelle x3 choisie 54 fois, distance 11 au début de 58 tours, aucune approche passive.
(a) CONTREDIT EN PARTIE par le journal du tour 7 de ce combat : « beam 95.4: [132>132 spark+spark+spark ... danger 72] [152>152 ...] [239>239 flash+spark+spark boost:protein dmg 159.7 danger 91.8] ». Le faisceau a gardé la case de tir (pas le repli), a vu un éclair à la case 239 au tour 3, et a joué cette étape. Au tour 8 il recule parce que la carte a changé (danger maximal 200,9) et que l'étincelle ne fait plus que 51,8. Mesure sur 643 tours récents avec tir (diversity.py) : les cinq enchaînements finissent le tour 1 sur plusieurs cases dans 41 % des cas ; « toujours » est faux.
Ce qui reste vrai, par lecture : après un tir, la seule case finale générée en plus est celle de moindre danger (`bestRetreat`, BookBeam.ts:814-861) ; « tirer puis avancer » n'est jamais un candidat. othercell.mjs, sur les 36 mondes aléatoires où un faisceau large garde le même groupe d'actions sur une autre case : la case du large est plus PRÈS de l'ennemi 21 fois.
Cause dominante du nul, déduite : le score crédite chaque tour 94 dégâts que l'ennemi soigne ensuite (4 143 infligés et soignés), à danger 0 ; entrer dans la zone coûte 0,5 x 92 à 201. C'est le défaut « la victoire n'a pas de valeur » d'un autre lot.
(b) LECTURE : `shieldOf` lit `enemy.enemy.absoluteShield` de l'entité réelle pour tout k (BookBeam.ts:1135, 1146). Exact. La géométrie rejouée par l'auditeur (ligne de vue seulement depuis une case à 15 PM) n'a pas été refaite.

</details>

<details>
<summary>Constat 3</summary>

MESURÉ : 43 tours dans 11 combats (1,7 % ; 14 sur 359 tours des 6 dernières versions). 20 tours « marche seule » : 0 PT utilisé sur 208 (ni boost, ni soin, ni bouclier, ni invocation : le plan de marche n'en porte pas). 23 tours arrivés en zone de tir : tir décidé par le plan B (`planAct` avec `reachable: null`), 210 PT sur 232, 1 199 dégâts, soit 52 dégâts par tour contre 95 pour les tours d'attaque du livre (1 392 tours). Combat 55055291 tours 6 à 8 : marche vers une case de danger 190,9 (origine 142,1), puis trois `spark` à 0 dégât par tour sur un ennemi sous bouclier, 27 PT pour 0 dégât, le compteur passif ne redescend donc pas. Tentative refusée : 53 des 96 tours commencés avec 3 tours passifs ou plus ; `stagnationEscape` y appelle les listes natives de toutes les armes et puces offensives (TacticalStagnation.ts:125-135) sans les ranger dans la préparation : opérations hors planification du livre 355 000 en médiane contre 195 000 pour un tour normal à 3 000 000 (DÉDUIT par différence, 50 tours contre 671).

</details>
