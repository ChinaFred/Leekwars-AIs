---
id: "102"
titre: "Une mise à mort certaine du dernier ennemi passe devant toute autre étape"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: S
depend_de: [101]
parallele_avec_precedente: non
etat: a-faire
---
# 102 · Une mise à mort certaine du dernier ennemi passe devant toute autre étape

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (101) | Non : même couloir que 101. |
| Dépend de | 101 |
| Débloque | 103, 106 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le faisceau ne donne aucune valeur à la victoire : une étape qui tue le dernier ennemi cesse d'accumuler, pendant que les étapes qui attendent ajoutent les tours 2 et 3. Poser, au tour joué seulement, le rang « étape gagnante d'abord », à côté du rang « mortel en dernier » qui existe déjà. C'est la fin du combat telle que le moteur la définit, pas un seuil.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « victoire », verdict 1 ; constats d'audit : faisceau-1, livre-preparation-2, execution-repli-budget-1, combats-equipe-2.

**Ce qui est établi.** Un tour 1 qui tue le dernier ennemi avec la marge (`won`) ne vaut que 1,5 x ses PV restants, son noeud ne reçoit plus rien aux tours simulés suivants et aucun rang ne le place devant les autres. Il est donc classé sous (a) « attendre ou entamer, puis tuer plus tard » dès que le soin ennemi simulé dépasse environ 2/3 des PV restants, ou que l'ennemi a moins d'environ 2 PV par case de progrès gagnée, et sous (b) un soin, une invocation ou un soutien du même tour, dès la profondeur 1. Le défaut est dans le chemin principal (runBeam, selectNodes, stepOf), pas dans le repli gelé.

**Ampleur.** MESURÉ dans l'archive (scan.py, count.py, kill_avail.py, killfail.py) : 2 476 recherches du livre journalisées dans 247 combats, dont 2 172 avec un seul ennemi vivant. Une mise à mort du dernier ennemi était disponible et le tour 1 retenu ne tue pas dans 7 tours de 6 combats.
- Mise à mort certaine (`won`, probabilité exacte 100 %) : 2 tours, 2 combats. 55084979 T12 : Kassbi recule sans tirer, 24,5 contre 19,5. 55085314 T12 : Poireautecteur, 34,2 contre 15,0.
- Les 5 autres sont des mises à mort « en moyenne » sans marge : probabilité recalculée 51,6 % (55085314 T11) et 54,7 % (55085308 T7) ; danger 230 à 369 pour 55005290, 55034025 et 55051393. Le refus y est un arbitrage de risque défendable, pas ce défaut.
- Défaites : 0, les 6 combats sont gagnés. Tours perdus par les 2 refus certains : 0, l'ennemi meurt le même tour (caillou d'un bulbe, repli gelé).
Le « 4 victoires immédiates non jouées » de execution-repli-budget-1 se ramène à 2, et « critique » à « majeure ».
Pourquoi si peu : le soin ennemi simulé n'existe que depuis 17d36bc (45 combats, 8 avec un ennemi soigneur, condition remplie dans 4) ; l'invocation comme action du livre n'a qu'un combat, les poids selfHeal 2 de Poireautecteur un seul.
DÉDUIT pour le code actuel : sur 138 mises à mort finales de Kassbi archivées, 14 visaient un ennemi à moins de 30 PV et 5 à moins de 10 PV ; ce sont les tours qu'une invocation prête ferait rater.
MESURÉ par sonde, distribution synthétique (pas une fréquence de combat) : sur 6 000 mondes aléatoires à kits réels, 577 victoires disponibles sur 1 698 sont refusées : invocation 227, soin ennemi simulé 196, mise à mort sans marge chargée d'un autre crédit 61, soin 61, attente pure 32.

## Travail demandé

**Pour le constat 1.** Rang de victoire au tour JOUÉ seulement, à côté du rang « mortel en dernier » qui existe déjà. Dans runBeam, le tri des étapes de la racine (les deux appels `selectTop(sink, width, betterStep)` quand k = 0) et `selectNodes` classent, après le caractère mortel, `steps[0].outcome.won` d'abord, puis le score. Rien d'autre ne change : ni `betterStep` des tours simulés, ni `objectiveOf`.
C'est la valeur terminale demandée (au moins le meilleur score de toute suite), posée comme rang parce qu'aucune constante n'est une borne : LETHAL_PENALTY = 1 000 est déjà doublé d'un rang pour la même raison. Ce n'est pas une règle à seuil : c'est la fin du combat telle que le moteur la définit.
Vérifié sur une copie patchée de dist/ (variante V1, compare.mjs) : 0 refus sur 577 ; 0 tour 1 différent sur 4 302 états sans étape gagnante ; tous les scénarios (a) et (b) gagnent.
À ne pas faire :
- Créditer au noeud gagné les tours restants (seconde voie de faisceau-1 et de execution-repli-budget-1, variante V3) : 415 refus sur 577 subsistent et 100 états sans victoire changent. La « continuation avec la valeur d'un état sans ennemi » vaut 0 et ne corrige rien, puisque (b) se produit à profondeur 1.
- Une valeur finie dans `objectiveOf` à tous les niveaux (V2), ou « gagne le plus tôt d'abord » entre tours 1 différents (V4) : 153 et 149 états sans victoire changent, 18 plus exposés (+50 de danger en moyenne), 65 avec moins de dégâts ; des mises à mort sans marge sont reportées pour une victoire seulement simulée.
Avec la correction : journaliser `won` dans les lignes beam et chosen, arrêter la recherche dès qu'une étape gagnante existe au niveau 1 (gain d'opérations), mettre à jour docs/strategies.md et docs/observation-et-faisceau.md. À faire avant de supprimer la sortie « ne fait rien : repli », qui a sauvé 55085314 T12.

## Tests de régression attendus

- **Constat 1.** Trois tests dans tests/combat-book-beam.test.mjs, qui échouent tous aujourd'hui :
1. Ennemi caché à 13 PV, soin simulé 31,5, puce spark seule à portée, profondeur 3 : `best.steps[0].outcome.won` vrai et `planWithBook` inflige 13 (aujourd'hui 46,9 contre 19,5, 0 dégât).
2. Kit avec puny_bulb, dernier ennemi à 5 PV à 4 cases, 8 PT, profondeur 1 : étape gagnante retenue, sans invocation (aujourd'hui 46,9 contre 7,5).
3. Poids selfHeal 2, blessé à 120/218, bandage, ennemi à 10 PV, danger nul : victoire au tour 1 (aujourd'hui 85,0 contre 57,5).
Un test de prudence qui passe avant et après : ennemi à 61 PV pour 61 de dégâts moyens (sans marge) : le plan reste le plan actuel.
Le test proposé par execution-repli-budget-1 (55085314 T11) est à écarter : cette mise à mort n'a que 51,6 % de chances.
Test existant à réécrire : tests/combat-book-beam.test.mjs lignes 136 à 141 attend « soin : cure d'abord » face à un dernier ennemi à 30 PV tuable. C'est le seul des 956 tests qui échoue avec la correction ; mettre l'ennemi à 1 000 PV garde son intention.

## Risques et points d'attention

- **Constat 1.** Faible. Le rang ne s'applique qu'aux étapes `won` (moyenne >= 1,1 x PV) : une mise à mort sans marge n'est pas promue, comportement identique vérifié. `won` annule déjà l'exposition et le caractère mortel aujourd'hui ; le rang n'ajoute donc aucune imprudence là où le faisceau gagnait déjà.
Sur les 527 victoires nouvellement retenues (mondes à un ennemi, breakdown.mjs), la probabilité exacte de tuer est de 100 % pour 491, entre 95 et 100 % pour 25, entre 80 et 95 % pour 11 ; aucune ne laisse sur une case mortelle si le jet échoue.
Limite connue : `won` est jugé sur la moyenne, pas sur le jet minimal (voir le premier défaut nouveau). Traiter aussi le départage de objectifs-en-combat-7 ramène ces 36 cas à 13.
Coût en opérations : nul.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- tests/combat-book-beam.test.mjs
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): une étape qui gagne le combat passe devant toutes les autres`

## Hors périmètre

- Créditer les tours restants au nœud gagnant ou donner une valeur finie à la victoire : essayé, ne corrige pas (voir le constat).
- Le départage entre étapes gagnantes : fiche 103. Le crédit du soin ennemi : fiche 113.

## Critères de fin

- Les trois tests décrits échouent avant et passent après.
- Le test existant qui fige le défaut est réécrit, pas supprimé.
- Le journal dit qu'une étape est gagnante (`won`).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Scripts : refactoring/sondes/victoire/.
Lecture : BookObjective.ts:110 (aucun terme `won`), BookBeam.ts:547 et 614 (`won` n'annule que l'exposition), 639 (pas d'invocation dans une étape gagnante), 1858 (noeud sans ennemi reporté tel quel), 1866 (les autres ajoutent 0,6 et 0,4), 764 et 1899 (aucun rang de victoire). Moteur : State.isFinished et State.endTurn arrêtent le combat dès qu'une seule équipe vit ; rien de ce qui suit une victoire n'a de valeur.
(a) Reproduit sur dist/ avec le kit réel de Kassbi lu dans l'API (magnum, broadsword, flame, flash, spark, protein, motivation ; force 160, 10 PT, 5 PM), repro_a2.mjs : soigneur caché à 13 PV, soin simulé 31,5 : 46,9 pour « avancer sans tirer, puis tuer » contre 19,5 pour gagner ; `planWithBook` rend 0 dégât et 0 PT. Même refus à profondeur 2, en fuite (25,8), à 40 PV (65,6 contre 60), à 47 et 48 PV. Sans soin ennemi, à profondeur 1 ou à 60 PV : victoire. Sans aucun soin, un ennemi à 5 PV est aussi épargné (progrès 5,0 + 0,6 x 7,5 = 9,5 contre 7,5 ; cause5.mjs).
Nuance absente des constats : pour (a), l'étape sans tir doit survivre à l'élagage du niveau 1 (5 étapes). Avec 5 groupes d'actions gagnants ou plus, le faisceau ne garde que des victoires (flash prêt et ennemi visible : 10 groupes, victoire). C'est ce qui rend (a) rare.
(b) Reproduit avec les kits réels. Invocation (repro_b2.mjs, summon_value.mjs) : le bulbe vaut 43 à 70 points ; 498 refus sur 1 656 états où une étape gagnante existe ; dernier ennemi à 5 PV à 4 cases, 8 PT : « invoquer sans tirer » 46,9 contre 7,5 à profondeur 1 ; jusqu'à 80 PV par « flash + invocation » sans marge (175,6 contre 120). L'écart « 15,03 contre 15,00 » de livre-preparation-2 venait d'une arme d'essai faible. Soin (repro_b3.mjs), Poireautecteur réel (pistol, shock, pebble, bandage, sagesse 70) : 139 refus sur 294 avec ses poids actuels (selfHeal 2), 23 sur 294 avec les poids par défaut ; exemple : blessé à 120/218, ennemi à 10 PV, danger nul : trois tours de bandage puis tir, 85,0 contre 57,5.
Sondes des auditeurs relancées telles quelles (win-now3.mjs, win-now2.mjs, probe_win.mjs, probe_objective.mjs) : mêmes sorties.

</details>
